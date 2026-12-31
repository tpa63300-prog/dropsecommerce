import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LifeBuoy,
  Inbox,
  RotateCcw,
  MessageSquareText,
  ShieldCheck,
  Star,
  Plus,
  Send,
  Search,
  Trash2,
  Edit3,
  Settings,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Sliders,
  X,
  Save,
  Blocks,
  Mail,
  Store,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatDateFr, formatDateTimeFr } from '../lib/dateFormat.ts';
import type {
  BootstrapData,
  ErpModule,
  SavCsatSurvey,
  SavQuickReply,
  SavRmaReturn,
  SavTicket,
  SavWarranty,
} from '../types/erp.ts';
import { formatEur, MARKETPLACE_LABELS } from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { AttachedSubTabsHost } from './AttachedSubTabsHost.tsx';
import { CustomTabContentPanel } from './CustomTabContentPanel.tsx';
import { buildUnifiedMenuTabs, getTabButtonPresentation } from '../lib/adminMenus.ts';
import { getAttachedTabModules } from '../lib/modulePlacement.ts';
import { SavEmailGmailPanel, SavMarketplacesCockpitPanel } from './SavEmailAndMarketplacesPanels.tsx';

interface SavCenterViewProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
  externalTabId?: string | null;
  onOpenSettingsModules: (moduleCode?: string) => void;
  onOpenModulesStore: () => void;
}

type SavTab =
  | 'inbox'
  | 'emails_gmail'
  | 'marketplaces_sav'
  | 'rma'
  | 'templates'
  | 'warranties'
  | 'csat'
  | 'sav_modules';

interface SavOverviewPayload {
  tickets: SavTicket[];
  rmaReturns: SavRmaReturn[];
  quickReplies: SavQuickReply[];
  warranties: SavWarranty[];
  csatSurveys: SavCsatSurvey[];
  stats: {
    totalTickets: number;
    openTickets: number;
    pendingRma: number;
    totalTemplates: number;
    activeWarranties: number;
    avgCsat: number;
    avgResolutionHours: number;
    csatCount: number;
  };
}

const TICKET_STATUS_LABELS: Record<SavTicket['status'], { label: string; cls: string }> = {
  open: { label: 'Ouvert', cls: 'bg-red-50 text-red-700 border-red-200' },
  waiting_customer: { label: 'Attente client', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  waiting_supplier: { label: 'Attente fournisseur', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  resolved: { label: 'Résolu', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  closed: { label: 'Clôturé', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};

const RMA_STATUS_LABELS: Record<SavRmaReturn['status'], { label: string; cls: string }> = {
  requested: { label: 'Demandé', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  approved: { label: 'Validé', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  label_sent: { label: 'Étiquette envoyée', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  in_transit: { label: 'En transit retour', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  received: { label: 'Colis reçu', cls: 'bg-teal-50 text-teal-700 border-teal-200' },
  refunded: { label: 'Remboursé', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  exchanged: { label: 'Échangé', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: 'Refusé', cls: 'bg-red-50 text-red-700 border-red-200' },
};

const RMA_REASON_LABELS: Record<string, string> = {
  retractation: 'Droit de rétractation',
  defectueux: 'Article défectueux / panne',
  erreur_reference: 'Erreur de référence / taille',
  colis_endommage: 'Colis endommagé transport',
  non_conforme: 'Produit non conforme',
};

const RMA_RESOLUTION_LABELS: Record<SavRmaReturn['resolutionType'], string> = {
  refund: 'Remboursement',
  exchange: 'Échange standard',
  credit_slip: 'Avoir boutique bonifié',
  repair: 'Réparation / Pièce',
};

const WARRANTY_TYPE_LABELS: Record<SavWarranty['warrantyType'], string> = {
  legal_24m: 'Garantie légale UE (24 mois)',
  extension_12m: 'Extension +1 an (+12 mois)',
  extension_24m: 'Extension +2 ans (+24 mois)',
  extension_36m: 'Extension +3 ans (+36 mois)',
  manufacturer: 'Garantie constructeur',
};

const WARRANTY_STATUS_LABELS: Record<SavWarranty['status'], { label: string; cls: string }> = {
  active: { label: 'Active', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  claim_open: { label: 'Sinistre en cours', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  replaced: { label: 'Remplacé / Clôturé', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  expired: { label: 'Expirée', cls: 'bg-slate-100 text-slate-500 border-slate-200' },
};

const SAV_CHANNELS = [
  { key: 'boutique_directe', label: 'Boutique directe' },
  { key: 'amazon', label: 'Amazon' },
  { key: 'cdiscount', label: 'Cdiscount' },
  { key: 'manomano', label: 'ManoMano' },
  { key: 'ebay', label: 'eBay' },
  { key: 'fnac', label: 'Fnac / Darty' },
  { key: 'email', label: 'E-mail direct' },
];

export const SavCenterView: React.FC<SavCenterViewProps> = ({
  data,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
  externalTabId,
  onOpenSettingsModules,
  onOpenModulesStore,
}) => {
  const [activeTab, setActiveTab] = useState<SavTab>('inbox');
  const [inlineExtraTabId, setInlineExtraTabId] = useState<string | null>(null);
  const [overview, setOverview] = useState<SavOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!externalTabId) return;
    const nativeIds: SavTab[] = ['inbox', 'emails_gmail', 'marketplaces_sav', 'rma', 'templates', 'warranties', 'csat', 'sav_modules'];
    if (nativeIds.includes(externalTabId as SavTab)) {
      setInlineExtraTabId(null);
      setActiveTab(externalTabId as SavTab);
    } else {
      setInlineExtraTabId(externalTabId);
    }
  }, [externalTabId]);

  // Selection & filters
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);
  const [ticketSearch, setTicketSearch] = useState('');
  const [ticketChannelFilter, setTicketChannelFilter] = useState('all');
  const [ticketStatusFilter, setTicketStatusFilter] = useState('all');
  const [replyDraft, setReplyDraft] = useState('');
  const [selectedTemplateForReply, setSelectedTemplateForReply] = useState<number | null>(null);
  const [sendingReply, setSendingReply] = useState(false);

  // Modals
  const [newTicketOpen, setNewTicketOpen] = useState(false);
  const [ticketForm, setTicketForm] = useState({
    orderId: '' as string,
    customerName: '',
    customerEmail: '',
    channel: 'boutique_directe',
    subject: '',
    category: 'question',
    priority: 'normal' as SavTicket['priority'],
    initialMessage: '',
  });

  const [rmaModalOpen, setRmaModalOpen] = useState(false);
  const [rmaForm, setRmaForm] = useState({
    orderId: '' as string,
    customerName: '',
    customerEmail: '',
    productSummary: '',
    quantity: 1,
    reason: 'retractation',
    resolutionType: 'refund' as SavRmaReturn['resolutionType'],
    returnCarrier: 'Colissimo Retour',
    returnTrackingNumber: '',
    refundAmountEur: 0,
    customerNotes: '',
  });

  const [tplModal, setTplModal] = useState<{
    open: boolean;
    editingId: number | null;
    title: string;
    category: string;
    langIso: string;
    subject: string;
    body: string;
    shortcut: string;
  }>({
    open: false,
    editingId: null,
    title: '',
    category: 'suivi',
    langIso: 'fr',
    subject: '',
    body: '',
    shortcut: '',
  });
  const [tplLangFilter, setTplLangFilter] = useState('all');

  const [warrantyModalOpen, setWarrantyModalOpen] = useState(false);
  const [warrantyForm, setWarrantyForm] = useState({
    orderId: '' as string,
    customerName: '',
    productId: '' as string,
    productName: '',
    serialNumber: '',
    warrantyType: 'legal_24m' as SavWarranty['warrantyType'],
    durationMonths: 24,
    startDate: new Date().toISOString().slice(0, 10),
    extensionPriceEur: 0,
    claimNotes: '',
  });

  const [csatModalOpen, setCsatModalOpen] = useState(false);
  const [csatForm, setCsatForm] = useState({
    ticketId: '' as string,
    orderReference: '',
    customerName: '',
    channel: 'boutique_directe',
    rating: 5,
    npsScore: 9,
    resolvedInHours: 4,
    comment: '',
  });

  const loadSav = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<SavOverviewPayload>('/api/sav/overview');
      setOverview(res);
      if (res.tickets.length > 0 && !selectedTicketId) {
        setSelectedTicketId(res.tickets[0].id);
      }
    } catch (err: any) {
      onToast(err?.message || 'Erreur chargement espace SAV.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast, selectedTicketId]);

  useEffect(() => {
    void loadSav();
  }, [loadSav]);

  const savModules = useMemo(
    () => data.modules.filter((m) => m.category === 'sav_returns'),
    [data.modules]
  );
  const activeSavModules = useMemo(
    () => savModules.filter((m) => m.isInstalled || m.isEnabled),
    [savModules]
  );

  const isModActive = (code: string) =>
    data.modules.some((m) => m.code === code && (m.isEnabled || m.isInstalled));

  const filteredTickets = useMemo(() => {
    const q = ticketSearch.trim().toLowerCase();
    return (overview?.tickets || []).filter((t) => {
      if (ticketChannelFilter !== 'all' && t.channel !== ticketChannelFilter) return false;
      if (ticketStatusFilter !== 'all' && t.status !== ticketStatusFilter) return false;
      if (
        q &&
        !`${t.ticketNumber} ${t.subject} ${t.customerName} ${t.customerEmail} ${t.orderReference}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [overview?.tickets, ticketSearch, ticketChannelFilter, ticketStatusFilter]);

  const activeTicket = useMemo(() => {
    if (!overview?.tickets.length) return null;
    return overview.tickets.find((t) => t.id === selectedTicketId) || filteredTickets[0] || null;
  }, [overview?.tickets, selectedTicketId, filteredTickets]);

  const applyTemplateToReply = (tpl: SavQuickReply) => {
    if (!activeTicket) return;
    const linkedOrder = activeTicket.orderId
      ? data.orders.find((o) => o.id === activeTicket.orderId)
      : undefined;
    const filled = tpl.body
      .replace(/\{client_nom\}/gi, activeTicket.customerName || 'Client')
      .replace(/\{order_ref\}/gi, activeTicket.orderReference || linkedOrder?.reference || 'votre commande')
      .replace(/\{tracking_number\}/gi, linkedOrder?.trackingNumber || 'en cours de génération');
    setReplyDraft(filled);
    setSelectedTemplateForReply(tpl.id);
    onToast(`Modèle « ${tpl.title} » inséré avec les variables de la commande.`);
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    try {
      const ord = ticketForm.orderId ? data.orders.find((o) => o.id === Number(ticketForm.orderId)) : undefined;
      const created = await apiFetch<SavTicket>('/api/sav/tickets', {
        method: 'POST',
        body: JSON.stringify({
          orderId: ord ? ord.id : null,
          orderReference: ord ? ord.reference : '',
          customerId: ord?.customerId ?? null,
          customerName:
            ticketForm.customerName.trim() ||
            (ord?.customer ? `${ord.customer.firstName} ${ord.customer.lastName}` : 'Client'),
          customerEmail: ticketForm.customerEmail.trim() || ord?.customer?.email || '',
          channel: ticketForm.channel,
          subject: ticketForm.subject.trim(),
          category: ticketForm.category,
          priority: ticketForm.priority,
          initialMessage: ticketForm.initialMessage.trim(),
        }),
      });
      setNewTicketOpen(false);
      setTicketForm({
        orderId: '',
        customerName: '',
        customerEmail: '',
        channel: 'boutique_directe',
        subject: '',
        category: 'question',
        priority: 'normal',
        initialMessage: '',
      });
      await loadSav();
      setSelectedTicketId(created.id);
      onToast(`Ticket ${created.ticketNumber} créé dans la boîte SAV unifiée.`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur création ticket.', 'error');
    }
  };

  const handleSendReply = async (nextStatus?: SavTicket['status']) => {
    if (!activeTicket || !replyDraft.trim()) return;
    setSendingReply(true);
    try {
      await apiFetch(`/api/sav/tickets/${activeTicket.id}/reply`, {
        method: 'POST',
        body: JSON.stringify({
          body: replyDraft.trim(),
          senderType: 'agent',
          nextStatus,
          templateId: selectedTemplateForReply || undefined,
        }),
      });
      setReplyDraft('');
      setSelectedTemplateForReply(null);
      await loadSav();
      onToast('Réponse envoyée au client et archivée dans le ticket.');
    } catch (err: any) {
      onToast(err?.message || 'Erreur envoi réponse.', 'error');
    } finally {
      setSendingReply(false);
    }
  };

  const handleUpdateTicketField = async (ticketId: number, patch: Partial<SavTicket>) => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    try {
      await apiFetch(`/api/sav/tickets/${ticketId}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      await loadSav();
      onToast('Ticket SAV mis à jour.');
    } catch (err: any) {
      onToast(err?.message || 'Erreur mise à jour ticket.', 'error');
    }
  };

  const handleCreateRma = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    try {
      const ord = rmaForm.orderId ? data.orders.find((o) => o.id === Number(rmaForm.orderId)) : undefined;
      await apiFetch('/api/sav/rma', {
        method: 'POST',
        body: JSON.stringify({
          orderId: ord ? ord.id : null,
          orderReference: ord ? ord.reference : '',
          customerId: ord?.customerId ?? null,
          customerName:
            rmaForm.customerName.trim() ||
            (ord?.customer ? `${ord.customer.firstName} ${ord.customer.lastName}` : 'Client'),
          customerEmail: rmaForm.customerEmail.trim() || ord?.customer?.email || '',
          productSummary: rmaForm.productSummary.trim(),
          quantity: Number(rmaForm.quantity) || 1,
          reason: rmaForm.reason,
          resolutionType: rmaForm.resolutionType,
          returnCarrier: rmaForm.returnCarrier.trim(),
          returnTrackingNumber: rmaForm.returnTrackingNumber.trim(),
          refundAmountEur: Number(rmaForm.refundAmountEur) || 0,
          customerNotes: rmaForm.customerNotes.trim(),
        }),
      });
      setRmaModalOpen(false);
      await loadSav();
      onToast('Dossier retour RMA enregistré.');
    } catch (err: any) {
      onToast(err?.message || 'Erreur création RMA.', 'error');
    }
  };

  const handleUpdateRmaStatus = async (id: number, status: SavRmaReturn['status']) => {
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    try {
      await apiFetch(`/api/sav/rma/${id}`, { method: 'PUT', body: JSON.stringify({ status }) });
      await loadSav();
      onToast('Statut RMA mis à jour.');
    } catch (err: any) {
      onToast(err?.message || 'Erreur mise à jour RMA.', 'error');
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    try {
      const payload = {
        title: tplModal.title.trim(),
        category: tplModal.category,
        langIso: tplModal.langIso,
        subject: tplModal.subject.trim(),
        body: tplModal.body.trim(),
        shortcut: tplModal.shortcut.trim(),
      };
      if (tplModal.editingId) {
        await apiFetch(`/api/sav/templates/${tplModal.editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast('Modèle de réponse SAV mis à jour.');
      } else {
        await apiFetch('/api/sav/templates', { method: 'POST', body: JSON.stringify(payload) });
        onToast('Nouveau modèle de réponse SAV créé.');
      }
      setTplModal({ open: false, editingId: null, title: '', category: 'suivi', langIso: 'fr', subject: '', body: '', shortcut: '' });
      await loadSav();
    } catch (err: any) {
      onToast(err?.message || 'Erreur enregistrement modèle.', 'error');
    }
  };

  const handleCreateWarranty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    try {
      const ord = warrantyForm.orderId ? data.orders.find((o) => o.id === Number(warrantyForm.orderId)) : undefined;
      const prod = warrantyForm.productId ? data.products.find((p) => p.id === Number(warrantyForm.productId)) : undefined;
      await apiFetch('/api/sav/warranties', {
        method: 'POST',
        body: JSON.stringify({
          orderId: ord ? ord.id : null,
          orderReference: ord ? ord.reference : '',
          customerId: ord?.customerId ?? null,
          customerName:
            warrantyForm.customerName.trim() ||
            (ord?.customer ? `${ord.customer.firstName} ${ord.customer.lastName}` : 'Client'),
          productId: prod ? prod.id : null,
          productName: warrantyForm.productName.trim() || prod?.name || 'Produit',
          serialNumber: warrantyForm.serialNumber.trim(),
          warrantyType: warrantyForm.warrantyType,
          durationMonths: Number(warrantyForm.durationMonths) || 24,
          startDate: warrantyForm.startDate,
          extensionPriceEur: Number(warrantyForm.extensionPriceEur) || 0,
          claimNotes: warrantyForm.claimNotes.trim(),
        }),
      });
      setWarrantyModalOpen(false);
      await loadSav();
      onToast('Garantie / Extension enregistrée.');
    } catch (err: any) {
      onToast(err?.message || 'Erreur enregistrement garantie.', 'error');
    }
  };

  const handleCreateCsat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return onToast('Droits insuffisants.', 'error');
    try {
      const tk = csatForm.ticketId ? overview?.tickets.find((t) => t.id === Number(csatForm.ticketId)) : undefined;
      await apiFetch('/api/sav/csat', {
        method: 'POST',
        body: JSON.stringify({
          ticketId: tk ? tk.id : null,
          ticketNumber: tk ? tk.ticketNumber : '',
          orderReference: csatForm.orderReference.trim() || tk?.orderReference || '',
          customerName: csatForm.customerName.trim() || tk?.customerName || 'Client',
          channel: csatForm.channel || tk?.channel || 'boutique_directe',
          rating: Number(csatForm.rating),
          npsScore: Number(csatForm.npsScore),
          resolvedInHours: Number(csatForm.resolvedInHours) || 4,
          comment: csatForm.comment.trim(),
        }),
      });
      setCsatModalOpen(false);
      await loadSav();
      onToast('Évaluation satisfaction SAV (CSAT) enregistrée.');
    } catch (err: any) {
      onToast(err?.message || 'Erreur enregistrement CSAT.', 'error');
    }
  };

  const stats = overview?.stats || {
    totalTickets: 0,
    openTickets: 0,
    pendingRma: 0,
    totalTemplates: 0,
    activeWarranties: 0,
    avgCsat: 0,
    avgResolutionHours: 0,
    csatCount: 0,
  };

  return (
    <div className="space-y-5">
      {/* En-tête de l'espace SAV centralisé */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <LifeBuoy className="w-5 h-5 text-blue-700" />
            Centrale SAV, Retours RMA & Relation Client
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Pilotez au quotidien tous vos modules SAV activés : Boîte SAV unifiée (#33), Portail Retours RMA (#6), Réponses rapides multilingues (#34), Garanties & Extensions (#116), CSAT (#124) et futurs modules service client.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenSettingsModules()}
            className="px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            Paramétrage des modules SAV
          </button>
        </div>
      </div>

      {/* KPI opérationnels */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Tickets SAV ouverts</p>
          <p className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">{stats.openTickets}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">{stats.totalTickets} ticket(s) au total</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Retours RMA en cours</p>
          <p className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">{stats.pendingRma}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">{overview?.rmaReturns.length || 0} dossier(s) RMA</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Templates multilingues</p>
          <p className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">{stats.totalTemplates}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Prêts en 1 clic dans les tickets</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Garanties actives</p>
          <p className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">{stats.activeWarranties}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Légales 2 ans & extensions</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-[11px] font-medium text-slate-500">Score CSAT moyen</p>
          <p className="text-xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
            {stats.csatCount > 0 ? `${stats.avgCsat.toFixed(1)} / 5` : '—'}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {stats.csatCount} avis · délai moy. {stats.avgResolutionHours || 0}h
          </p>
        </div>
      </div>

      {/* Onglets de travail quotidien SAV — UNE SEULE LIGNE UNIFIÉE */}
      {(() => {
        const uiCfg = data.company?.adminUiConfig;
        const unifiedSavTabs = buildUnifiedMenuTabs(
          'sav',
          [
            { id: 'inbox' as SavTab, label: `Boîte SAV unifiée (${stats.totalTickets})`, icon: Inbox, modCode: 'unified_omnichannel_helpdesk' },
            { id: 'emails_gmail' as SavTab, label: 'Boîte Email / Gmail', icon: Mail, modCode: '' },
            { id: 'marketplaces_sav' as SavTab, label: 'Marketplaces & Admin', icon: Store, modCode: '' },
            { id: 'rma' as SavTab, label: `Retours & Échanges RMA (${overview?.rmaReturns.length || 0})`, icon: RotateCcw, modCode: 'self_service_rma_portal' },
            { id: 'templates' as SavTab, label: `Catégories & Modèles (${stats.totalTemplates})`, icon: MessageSquareText, modCode: 'multilingual_sav_templates' },
            { id: 'warranties' as SavTab, label: `Garanties & Extensions (${overview?.warranties.length || 0})`, icon: ShieldCheck, modCode: 'warranties_and_extensions' },
            { id: 'csat' as SavTab, label: `Satisfaction CSAT (${stats.csatCount})`, icon: Star, modCode: 'sav_csat_feedback' },
            { id: 'sav_modules' as SavTab, label: `Modules SAV installés (${activeSavModules.length})`, icon: Sliders, modCode: '' },
          ],
          uiCfg,
          getAttachedTabModules(data.modules || [], 'sav', uiCfg)
        );
        const activeExtra = inlineExtraTabId
          ? unifiedSavTabs.find((x) => x.kind !== 'native' && x.id === inlineExtraTabId) || null
          : null;

        const hideHorizontalTabs = uiCfg?.navigationMode === 'sidebar_submenus';

        return (
          <>
            {!hideHorizontalTabs && (
              <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100/90 rounded-lg border border-slate-200">
                {unifiedSavTabs.map((t) => {
                  const isAct =
                    t.kind === 'native'
                      ? !activeExtra && activeTab === t.id
                      : activeExtra?.id === t.id;
                  const pres = getTabButtonPresentation(isAct, {
                    bgColor: t.bgColor,
                    textColor: t.textColor,
                  });
                  const Icon = t.kind === 'native' ? t.icon : null;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        if (t.kind === 'native') {
                          setInlineExtraTabId(null);
                          setActiveTab(t.id);
                        } else {
                          setInlineExtraTabId(t.id);
                        }
                      }}
                      className={pres.className}
                      style={pres.style}
                    >
                      {isAct && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                      {Icon && <Icon className="w-3.5 h-3.5" />}
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {activeExtra && (
              <CustomTabContentPanel
                menuId="sav"
                customTab={activeExtra.kind === 'custom' ? activeExtra.customTab : null}
                pinnedModule={
                  activeExtra.kind === 'pinned_module'
                    ? { module: activeExtra.module, label: activeExtra.label }
                    : null
                }
                data={data}
                onRefresh={onRefresh}
                onToast={onToast}
                canWrite={canWrite}
              />
            )}
          </>
        );
      })()}

      {!inlineExtraTabId && (
      <AttachedSubTabsHost
        menuId="sav"
        parentTabKey={activeTab}
        data={data}
        onRefresh={onRefresh}
        onToast={onToast}
        canWrite={canWrite}
      >
      {loading && !overview ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-xs text-slate-500">
          Chargement de la centrale SAV…
        </div>
      ) : null}

      {/* ONGLET 1 : BOÎTE DE RÉCEPTION SAV UNIFIÉE (#33) */}
      {overview && activeTab === 'inbox' && (
        <div className="space-y-3">
          <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative min-w-[220px] flex-1 max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ticketSearch}
                  onChange={(e) => setTicketSearch(e.target.value)}
                  placeholder="Rechercher ticket, client, commande..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md"
                />
              </div>
              <select
                value={ticketChannelFilter}
                onChange={(e) => setTicketChannelFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="all">Tous les canaux</option>
                {SAV_CHANNELS.map((c) => (
                  <option key={c.key} value={c.key}>{c.label}</option>
                ))}
              </select>
              <select
                value={ticketStatusFilter}
                onChange={(e) => setTicketStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="all">Tous les statuts</option>
                {Object.entries(TICKET_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenSettingsModules('unified_omnichannel_helpdesk')}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Régler SLA / Canaux (#33)
              </button>
              <button
                type="button"
                disabled={!canWrite}
                onClick={() => setNewTicketOpen(true)}
                className="px-3 py-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Nouveau ticket SAV
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Liste des tickets à gauche */}
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                File de tickets ({filteredTickets.length})
              </div>
              <div className="divide-y divide-slate-100 max-h-[560px] overflow-y-auto">
                {filteredTickets.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400 space-y-2">
                    <p>Aucun ticket SAV pour le moment.</p>
                    <button
                      type="button"
                      onClick={() => setNewTicketOpen(true)}
                      className="text-blue-700 font-semibold hover:underline cursor-pointer"
                    >
                      Créer un premier ticket SAV
                    </button>
                  </div>
                ) : (
                  filteredTickets.map((t) => {
                    const st = TICKET_STATUS_LABELS[t.status] || TICKET_STATUS_LABELS.open;
                    const selected = activeTicket?.id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSelectedTicketId(t.id)}
                        className={`w-full text-left p-3 transition cursor-pointer ${
                          selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-bold text-blue-700">{t.ticketNumber}</span>
                          <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${st.cls}`}>
                            {st.label}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-slate-900 mt-1 truncate">{t.subject}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 truncate">
                          <span>{t.customerName}</span>
                          <span>·</span>
                          <span>{MARKETPLACE_LABELS[t.channel] || t.channel}</span>
                          {t.orderReference ? (
                            <>
                              <span>·</span>
                              <span className="font-mono">{t.orderReference}</span>
                            </>
                          ) : null}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Fil de discussion & réponses rapides à droite */}
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
              {!activeTicket ? (
                <div className="p-12 text-center text-xs text-slate-400">
                  Sélectionnez un ticket dans la colonne de gauche ou créez un nouveau ticket SAV.
                </div>
              ) : (
                <>
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-blue-700">{activeTicket.ticketNumber}</span>
                        <h3 className="text-sm font-bold text-slate-900">{activeTicket.subject}</h3>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {activeTicket.customerName} {activeTicket.customerEmail ? `(${activeTicket.customerEmail})` : ''} · Canal :{' '}
                        {MARKETPLACE_LABELS[activeTicket.channel] || activeTicket.channel}
                        {activeTicket.orderReference ? ` · Commande ${activeTicket.orderReference}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={activeTicket.status}
                        disabled={!canWrite}
                        onChange={(e) =>
                          handleUpdateTicketField(activeTicket.id, { status: e.target.value as SavTicket['status'] })
                        }
                        className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                      >
                        {Object.entries(TICKET_STATUS_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>{v.label}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          requestDelete({
                            title: 'Supprimer le ticket SAV',
                            itemName: `${activeTicket.ticketNumber} — ${activeTicket.subject}`,
                            canDelete,
                            onConfirm: async () => {
                              await apiFetch(`/api/sav/tickets/${activeTicket.id}`, { method: 'DELETE' });
                              setSelectedTicketId(null);
                              await loadSav();
                              onToast('Ticket SAV supprimé.');
                            },
                          })
                        }
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                        title="Supprimer le ticket"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Historique des messages */}
                  <div className="p-4 space-y-3 max-h-[300px] overflow-y-auto bg-slate-50/40">
                    {(activeTicket.messages || []).map((m) => (
                      <div
                        key={m.id}
                        className={`p-3 rounded-lg border text-xs ${
                          m.senderType === 'agent'
                            ? 'bg-blue-50/70 border-blue-200 ml-8'
                            : 'bg-white border-slate-200 mr-8'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                          <span className="font-semibold text-slate-800">{m.senderName}</span>
                          <span>{formatDateTimeFr(m.createdAt)}</span>
                        </div>
                        <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">{m.body}</p>
                      </div>
                    ))}
                  </div>

                  {/* Barre d'insertion rapide des Templates multilingues (#34) */}
                  <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-600">
                      Insérer une réponse rapide multilingue (#34) :
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(overview.quickReplies || []).slice(0, 8).map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => applyTemplateToReply(tpl)}
                          className="px-2 py-1 text-[11px] bg-white hover:bg-blue-50 border border-slate-300 hover:border-blue-300 rounded text-slate-700 cursor-pointer"
                        >
                          [{tpl.langIso.toUpperCase()}] {tpl.title}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Zone de réponse */}
                  <div className="p-4 border-t border-slate-200 space-y-2">
                    <textarea
                      rows={4}
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      placeholder="Rédigez votre réponse client ou cliquez sur un template multilingue ci-dessus..."
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCsatForm({
                            ticketId: String(activeTicket.id),
                            orderReference: activeTicket.orderReference,
                            customerName: activeTicket.customerName,
                            channel: activeTicket.channel,
                            rating: 5,
                            npsScore: 9,
                            resolvedInHours: 4,
                            comment: '',
                          });
                          setCsatModalOpen(true);
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Star className="w-3.5 h-3.5" />
                        Enregistrer une note CSAT (#124)
                      </button>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={sendingReply || !replyDraft.trim() || !canWrite}
                          onClick={() => handleSendReply('resolved')}
                          className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Envoyer & Résoudre
                        </button>
                        <button
                          type="button"
                          disabled={sendingReply || !replyDraft.trim() || !canWrite}
                          onClick={() => handleSendReply('waiting_customer')}
                          className="px-3 py-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Envoyer la réponse
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ONGLET 2 : PORTAIL RETOURS & ÉCHANGES RMA (#6) */}
      {overview && activeTab === 'rma' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Portail Retours & Échanges RMA (#6)</h3>
              <p className="text-xs text-slate-500">
                Suivez les demandes de retour, étiquettes prépayées, numéros de suivi retour et décisions (remboursement, échange, avoir bonifié).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenSettingsModules('self_service_rma_portal')}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Paramètres RMA (#6)
              </button>
              <button
                type="button"
                disabled={!canWrite}
                onClick={() => setRmaModalOpen(true)}
                className="px-3 py-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Nouveau dossier RMA
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">N° RMA</th>
                  <th className="py-2.5 px-4">Commande & Client</th>
                  <th className="py-2.5 px-4">Produit & Motif</th>
                  <th className="py-2.5 px-4">Résolution</th>
                  <th className="py-2.5 px-4">Retour colis</th>
                  <th className="py-2.5 px-4 text-right">Montant</th>
                  <th className="py-2.5 px-4">État RMA</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.rmaReturns.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      Aucun dossier retour RMA enregistré. Cliquez sur « Nouveau dossier RMA » pour enregistrer un retour ou échange.
                    </td>
                  </tr>
                ) : (
                  overview.rmaReturns.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-bold text-blue-700 whitespace-nowrap">{r.rmaNumber}</td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{r.customerName}</div>
                        <div className="text-[11px] font-mono text-slate-500">{r.orderReference || 'Sans réf.'}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-800">{r.productSummary} (×{r.quantity})</div>
                        <div className="text-[11px] text-slate-500">{RMA_REASON_LABELS[r.reason] || r.reason}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{RMA_RESOLUTION_LABELS[r.resolutionType]}</td>
                      <td className="py-3 px-4">
                        <div>{r.returnCarrier || '—'}</div>
                        {r.returnTrackingNumber ? (
                          <div className="font-mono text-[10px] text-blue-700">{r.returnTrackingNumber}</div>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                        {formatEur(r.refundAmountEur)}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={r.status}
                          disabled={!canWrite}
                          onChange={(e) => handleUpdateRmaStatus(r.id, e.target.value as SavRmaReturn['status'])}
                          className="px-2 py-1 text-[11px] font-semibold border border-slate-300 rounded bg-white"
                        >
                          {Object.entries(RMA_STATUS_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>{v.label}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            requestDelete({
                              title: 'Supprimer le dossier RMA',
                              itemName: r.rmaNumber,
                              canDelete,
                              onConfirm: async () => {
                                await apiFetch(`/api/sav/rma/${r.id}`, { method: 'DELETE' });
                                await loadSav();
                                onToast('Dossier RMA supprimé.');
                              },
                            })
                          }
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ONGLET 3 : RÉPONSES RAPIDES & TEMPLATES MULTILINGUES (#34) */}
      {overview && activeTab === 'templates' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Réponses rapides & Templates SAV multilingues (#34)</h3>
              <p className="text-xs text-slate-500">
                Variables disponibles : <code className="font-mono text-blue-700">{'{client_nom}'}</code>,{' '}
                <code className="font-mono text-blue-700">{'{order_ref}'}</code>,{' '}
                <code className="font-mono text-blue-700">{'{tracking_number}'}</code>. Utilisables en 1 clic dans la Boîte SAV.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={tplLangFilter}
                onChange={(e) => setTplLangFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="all">Toutes langues</option>
                <option value="fr">Français (FR)</option>
                <option value="en">Anglais (EN)</option>
                <option value="es">Espagnol (ES)</option>
                <option value="de">Allemand (DE)</option>
                <option value="it">Italien (IT)</option>
              </select>
              <button
                type="button"
                onClick={() => onOpenSettingsModules('multilingual_sav_templates')}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Paramètres (#34)
              </button>
              <button
                type="button"
                disabled={!canWrite}
                onClick={() =>
                  setTplModal({
                    open: true,
                    editingId: null,
                    title: '',
                    category: 'suivi',
                    langIso: 'fr',
                    subject: '',
                    body: 'Bonjour {client_nom},\n\nConcernant votre commande {order_ref}...',
                    shortcut: '',
                  })
                }
                className="px-3 py-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Nouveau template
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-4">
            {overview.quickReplies
              .filter((t) => tplLangFilter === 'all' || t.langIso === tplLangFilter)
              .map((tpl) => (
                <div key={tpl.id} className="border border-slate-200 rounded-lg p-3.5 space-y-2 bg-white">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-slate-900">{tpl.title}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Langue {tpl.langIso.toUpperCase()} · Catégorie {tpl.category}
                        {tpl.shortcut ? ` · Raccourci ${tpl.shortcut}` : ''} · Utilisé {tpl.usageCount}×
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setTplModal({
                            open: true,
                            editingId: tpl.id,
                            title: tpl.title,
                            category: tpl.category,
                            langIso: tpl.langIso,
                            subject: tpl.subject,
                            body: tpl.body,
                            shortcut: tpl.shortcut,
                          })
                        }
                        className="p-1 text-slate-500 hover:text-blue-700 rounded cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          requestDelete({
                            title: 'Supprimer le modèle SAV',
                            itemName: tpl.title,
                            canDelete,
                            onConfirm: async () => {
                              await apiFetch(`/api/sav/templates/${tpl.id}`, { method: 'DELETE' });
                              await loadSav();
                              onToast('Modèle supprimé.');
                            },
                          })
                        }
                        className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 whitespace-pre-wrap bg-slate-50 p-2.5 rounded border border-slate-100 line-clamp-4">
                    {tpl.body}
                  </p>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* ONGLET EMAIL / GMAIL */}
      {activeTab === 'emails_gmail' && (
        <SavEmailGmailPanel data={data} canWrite={canWrite} onToast={onToast} />
      )}

      {/* ONGLET MARKETPLACES SAV & COCKPIT ADMIN */}
      {activeTab === 'marketplaces_sav' && (
        <SavMarketplacesCockpitPanel
          data={data}
          tickets={overview?.tickets || []}
          canWrite={canWrite}
          onToast={onToast}
        />
      )}

      {/* ONGLET 4 : GARANTIES LÉGALES 2 ANS & EXTENSIONS (#116) */}
      {overview && activeTab === 'warranties' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Garanties légales (2 ans) & Extensions vendues (#116)</h3>
              <p className="text-xs text-slate-500">
                Suivez les dates d’expiration de garantie légale de conformité (24 mois UE), les extensions vendues (+1/+2/+3 ans) et les numéros de série.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenSettingsModules('warranties_and_extensions')}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Tarifs extensions (#116)
              </button>
              <button
                type="button"
                disabled={!canWrite}
                onClick={() => setWarrantyModalOpen(true)}
                className="px-3 py-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Enregistrer une garantie
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Produit & N° Série</th>
                  <th className="py-2.5 px-4">Client / Commande</th>
                  <th className="py-2.5 px-4">Type de garantie</th>
                  <th className="py-2.5 px-4">Validité</th>
                  <th className="py-2.5 px-4 text-right">Extension TTC</th>
                  <th className="py-2.5 px-4">Statut</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.warranties.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      Aucune garantie enregistrée. Cliquez sur « Enregistrer une garantie » pour suivre une garantie légale 2 ans ou une extension vendue.
                    </td>
                  </tr>
                ) : (
                  overview.warranties.map((w) => (
                    <tr key={w.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{w.productName}</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {w.serialNumber ? `S/N: ${w.serialNumber}` : 'Sans N° de série'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div>{w.customerName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{w.orderReference || '—'}</div>
                      </td>
                      <td className="py-3 px-4">{WARRANTY_TYPE_LABELS[w.warrantyType]}</td>
                      <td className="py-3 px-4 font-mono text-[11px] tabular-nums">
                        {formatDateFr(w.startDate)} → <strong>{formatDateFr(w.endDate)}</strong>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {w.extensionPriceEur > 0 ? formatEur(w.extensionPriceEur) : 'Incluse'}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={w.status}
                          disabled={!canWrite}
                          onChange={async (e) => {
                            await apiFetch(`/api/sav/warranties/${w.id}`, {
                              method: 'PUT',
                              body: JSON.stringify({ status: e.target.value }),
                            });
                            await loadSav();
                            onToast('Statut garantie mis à jour.');
                          }}
                          className="px-2 py-1 text-[11px] font-semibold border border-slate-300 rounded bg-white"
                        >
                          {Object.entries(WARRANTY_STATUS_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>{v.label}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            requestDelete({
                              title: 'Supprimer la garantie',
                              itemName: `${w.productName} (${w.customerName})`,
                              canDelete,
                              onConfirm: async () => {
                                await apiFetch(`/api/sav/warranties/${w.id}`, { method: 'DELETE' });
                                await loadSav();
                                onToast('Garantie supprimée.');
                              },
                            })
                          }
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ONGLET 5 : SATISFACTION SAV POST-TICKET CSAT (#124) */}
      {overview && activeTab === 'csat' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Mesure satisfaction SAV post-ticket (CSAT #124)</h3>
              <p className="text-xs text-slate-500">
                Suivez les notes attribuées par les clients après résolution de leurs tickets SAV et repérez immédiatement les dossiers à recontacter.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenSettingsModules('sav_csat_feedback')}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Paramètres enquête (#124)
              </button>
              <button
                type="button"
                disabled={!canWrite}
                onClick={() => setCsatModalOpen(true)}
                className="px-3 py-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Enregistrer un retour CSAT
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {overview.csatSurveys.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">
                Aucune évaluation CSAT enregistrée pour le moment.
              </div>
            ) : (
              overview.csatSurveys.map((s) => (
                <div key={s.id} className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-xs text-slate-900">{s.customerName}</span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {s.ticketNumber || s.orderReference || 'SAV'}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        · {MARKETPLACE_LABELS[s.channel] || s.channel} · Résolu en {s.resolvedInHours}h
                      </span>
                      {s.rating <= 2 && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700">
                          <AlertTriangle className="w-3 h-3" /> À recontacter
                        </span>
                      )}
                    </div>
                    {s.comment ? <p className="text-xs text-slate-600">{s.comment}</p> : null}
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <div className="text-sm font-bold font-mono text-amber-600 tabular-nums">
                        {'★'.repeat(s.rating)}{'☆'.repeat(Math.max(0, 5 - s.rating))} ({s.rating}/5)
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">NPS {s.npsScore}/10</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        requestDelete({
                          title: 'Supprimer cette évaluation CSAT',
                          itemName: `${s.customerName} (${s.rating}/5)`,
                          canDelete,
                          onConfirm: async () => {
                            await apiFetch(`/api/sav/csat/${s.id}`, { method: 'DELETE' });
                            await loadSav();
                            onToast('Évaluation supprimée.');
                          },
                        })
                      }
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ONGLET 6 : TOUS LES MODULES SAV INSTALLÉS & FUTURS */}
      {activeTab === 'sav_modules' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Modules rattachés à votre espace SAV ({activeSavModules.length} installé(s) sur {savModules.length})
              </h3>
              <p className="text-xs text-slate-500">
                Chaque module SAV installé (actuel ou futur) dispose ici de son accès direct à sa configuration dédiée dans Paramétrage.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenModulesStore}
              className="px-3 py-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-md cursor-pointer"
            >
              Parcourir tous les modules SAV
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {activeSavModules.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">
                Aucun module SAV installé pour l’instant. Activez par exemple #6, #33, #34, #116 ou #124 dans le menu Modules.
              </div>
            ) : (
              activeSavModules.map((mod: ErpModule) => (
                <div key={mod.code} className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50">
                  <div className="space-y-0.5 max-w-2xl">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">{mod.name}</span>
                      <span className="text-[11px] text-slate-500">
                        · {mod.isEnabled ? 'Actif' : 'Installé (en pause)'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">{mod.providerSummary || mod.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {mod.code === 'self_service_rma_portal' && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('rma')}
                        className="px-2.5 py-1.5 text-xs font-semibold bg-blue-50 text-blue-700 rounded-md hover:bg-blue-100 cursor-pointer"
                      >
                        Ouvrir Retours RMA
                      </button>
                    )}
                    {mod.code === 'unified_omnichannel_helpdesk' && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('inbox')}
                        className="px-2.5 py-1.5 text-xs font-semibold bg-blue-50 text-blue-700 rounded-md hover:bg-blue-100 cursor-pointer"
                      >
                        Ouvrir Boîte SAV
                      </button>
                    )}
                    {mod.code === 'multilingual_sav_templates' && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('templates')}
                        className="px-2.5 py-1.5 text-xs font-semibold bg-blue-50 text-blue-700 rounded-md hover:bg-blue-100 cursor-pointer"
                      >
                        Ouvrir Templates
                      </button>
                    )}
                    {mod.code === 'warranties_and_extensions' && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('warranties')}
                        className="px-2.5 py-1.5 text-xs font-semibold bg-blue-50 text-blue-700 rounded-md hover:bg-blue-100 cursor-pointer"
                      >
                        Ouvrir Garanties
                      </button>
                    )}
                    {mod.code === 'sav_csat_feedback' && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('csat')}
                        className="px-2.5 py-1.5 text-xs font-semibold bg-blue-50 text-blue-700 rounded-md hover:bg-blue-100 cursor-pointer"
                      >
                        Ouvrir CSAT
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenSettingsModules(mod.code)}
                      className="px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      Configurer
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* MODALE NOUVEAU TICKET SAV */}
      {newTicketOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateTicket} className="bg-white rounded-lg border border-slate-200 w-full max-w-lg overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Nouveau ticket SAV unifié</h3>
              <button type="button" onClick={() => setNewTicketOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Commande liée (optionnel)</label>
                  <select
                    value={ticketForm.orderId}
                    onChange={(e) => {
                      const ord = data.orders.find((o) => o.id === Number(e.target.value));
                      setTicketForm({
                        ...ticketForm,
                        orderId: e.target.value,
                        customerName: ord?.customer ? `${ord.customer.firstName} ${ord.customer.lastName}` : ticketForm.customerName,
                        customerEmail: ord?.customer?.email || ticketForm.customerEmail,
                        channel: ord?.marketplaceSource || ticketForm.channel,
                      });
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="">-- Sans commande --</option>
                    {data.orders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.reference} — {o.customer ? `${o.customer.firstName} ${o.customer.lastName}` : 'Client'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Canal d’origine</label>
                  <select
                    value={ticketForm.channel}
                    onChange={(e) => setTicketForm({ ...ticketForm, channel: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    {SAV_CHANNELS.map((c) => (
                      <option key={c.key} value={c.key}>{c.label}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nom client</label>
                  <input
                    type="text"
                    required
                    value={ticketForm.customerName}
                    onChange={(e) => setTicketForm({ ...ticketForm, customerName: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email client</label>
                  <input
                    type="email"
                    value={ticketForm.customerEmail}
                    onChange={(e) => setTicketForm({ ...ticketForm, customerEmail: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Objet du ticket *</label>
                <input
                  type="text"
                  required
                  value={ticketForm.subject}
                  onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })}
                  placeholder="ex: Colis non reçu ou demande d'échange"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Message initial du client *</label>
                <textarea
                  rows={4}
                  required
                  value={ticketForm.initialMessage}
                  onChange={(e) => setTicketForm({ ...ticketForm, initialMessage: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setNewTicketOpen(false)} className="px-3 py-1.5 text-xs border border-slate-300 rounded bg-white cursor-pointer">
                Annuler
              </button>
              <button type="submit" className="px-4 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded cursor-pointer">
                Créer le ticket
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALE NOUVEAU RMA */}
      {rmaModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateRma} className="bg-white rounded-lg border border-slate-200 w-full max-w-lg overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Nouveau dossier Retour / Échange RMA (#6)</h3>
              <button type="button" onClick={() => setRmaModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Commande concernée</label>
                  <select
                    value={rmaForm.orderId}
                    onChange={(e) => {
                      const ord = data.orders.find((o) => o.id === Number(e.target.value));
                      setRmaForm({
                        ...rmaForm,
                        orderId: e.target.value,
                        customerName: ord?.customer ? `${ord.customer.firstName} ${ord.customer.lastName}` : rmaForm.customerName,
                        customerEmail: ord?.customer?.email || rmaForm.customerEmail,
                        productSummary: ord?.items?.[0]?.productName || rmaForm.productSummary,
                        refundAmountEur: ord ? ord.totalTtc : rmaForm.refundAmountEur,
                      });
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="">-- Sélectionner --</option>
                    {data.orders.map((o) => (
                      <option key={o.id} value={o.id}>{o.reference} ({formatEur(o.totalTtc)})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Client *</label>
                  <input
                    type="text"
                    required
                    value={rmaForm.customerName}
                    onChange={(e) => setRmaForm({ ...rmaForm, customerName: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Article(s) retourné(s) *</label>
                <input
                  type="text"
                  required
                  value={rmaForm.productSummary}
                  onChange={(e) => setRmaForm({ ...rmaForm, productSummary: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Motif du retour</label>
                  <select
                    value={rmaForm.reason}
                    onChange={(e) => setRmaForm({ ...rmaForm, reason: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    {Object.entries(RMA_REASON_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Résolution souhaitée</label>
                  <select
                    value={rmaForm.resolutionType}
                    onChange={(e) => setRmaForm({ ...rmaForm, resolutionType: e.target.value as SavRmaReturn['resolutionType'] })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    {Object.entries(RMA_RESOLUTION_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Transporteur retour</label>
                  <input
                    type="text"
                    value={rmaForm.returnCarrier}
                    onChange={(e) => setRmaForm({ ...rmaForm, returnCarrier: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">N° de suivi retour</label>
                  <input
                    type="text"
                    value={rmaForm.returnTrackingNumber}
                    onChange={(e) => setRmaForm({ ...rmaForm, returnTrackingNumber: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Montant (€ TTC)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={rmaForm.refundAmountEur}
                    onChange={(e) => setRmaForm({ ...rmaForm, refundAmountEur: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setRmaModalOpen(false)} className="px-3 py-1.5 text-xs border border-slate-300 rounded bg-white cursor-pointer">
                Annuler
              </button>
              <button type="submit" className="px-4 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded cursor-pointer">
                Enregistrer le RMA
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALE TEMPLATE MULTILINGUE */}
      {tplModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveTemplate} className="bg-white rounded-lg border border-slate-200 w-full max-w-lg overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {tplModal.editingId ? 'Modifier le template SAV' : 'Nouveau template de réponse rapide (#34)'}
              </h3>
              <button type="button" onClick={() => setTplModal({ ...tplModal, open: false })} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Titre du modèle *</label>
                <input
                  type="text"
                  required
                  value={tplModal.title}
                  onChange={(e) => setTplModal({ ...tplModal, title: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Langue</label>
                  <select
                    value={tplModal.langIso}
                    onChange={(e) => setTplModal({ ...tplModal, langIso: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="fr">FR</option>
                    <option value="en">EN</option>
                    <option value="es">ES</option>
                    <option value="de">DE</option>
                    <option value="it">IT</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Catégorie (illimitée / personnalisable)</label>
                  <input
                    type="text"
                    list="sav-template-categories-list"
                    value={tplModal.category}
                    onChange={(e) => setTplModal({ ...tplModal, category: e.target.value })}
                    placeholder="Ex: suivi, retour, amazon_a_to_z, notice_pdf..."
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  />
                  <datalist id="sav-template-categories-list">
                    <option value="suivi">Suivi colis</option>
                    <option value="retard">Retard transporteur</option>
                    <option value="retour">Retour RMA</option>
                    <option value="remboursement">Remboursement</option>
                    <option value="garantie">Garantie</option>
                    <option value="litige">Litige Marketplace</option>
                    <option value="notice_pdf">Envoi Mode d’emploi PDF</option>
                    {Array.from(new Set((overview?.quickReplies || []).map((q) => q.category))).map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Raccourci</label>
                  <input
                    type="text"
                    value={tplModal.shortcut}
                    onChange={(e) => setTplModal({ ...tplModal, shortcut: e.target.value })}
                    placeholder="/suivi"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
              </div>
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label className="font-semibold text-slate-700">Corps du message (Texte ou HTML riche) *</label>
                  <div className="flex flex-wrap items-center gap-1">
                    {[
                      { label: 'Gras', snippet: '<strong>Texte</strong>' },
                      { label: 'Liste', snippet: '<ul><li>Point 1</li><li>Point 2</li></ul>' },
                      { label: 'Lien', snippet: '<a href="https://">Cliquez ici</a>' },
                    ].map((tool) => (
                      <button
                        key={tool.label}
                        type="button"
                        onClick={() =>
                          setTplModal((prev) => ({ ...prev, body: `${prev.body}\n${tool.snippet}` }))
                        }
                        className="px-1.5 py-0.5 text-[10px] font-semibold border border-slate-300 rounded bg-slate-50 hover:bg-slate-100 cursor-pointer"
                      >
                        + {tool.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await apiFetch<any>('/api/ai/sav-reply', {
                            method: 'POST',
                            body: JSON.stringify({
                              customerMessage: `Rédige un modèle de réponse SAV professionnel pour la catégorie "${tplModal.category}" intitulé "${tplModal.title || 'Réponse client'}" avec variables {client_nom}, {order_ref}, {tracking_number}.`,
                              language: tplModal.langIso || 'fr',
                            }),
                          });
                          setTplModal((prev) => ({
                            ...prev,
                            subject: prev.subject || res.subject || '',
                            body: res.textBody || prev.body,
                          }));
                          onToast('Modèle généré par l’IA.');
                        } catch (err: any) {
                          onToast(err?.message || 'Erreur génération IA.', 'error');
                        }
                      }}
                      className="px-2 py-0.5 text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 rounded hover:bg-indigo-100 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Générer par IA</span>
                    </button>
                  </div>
                </div>
                <textarea
                  rows={6}
                  required
                  value={tplModal.body}
                  onChange={(e) => setTplModal({ ...tplModal, body: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono text-xs"
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setTplModal({ ...tplModal, open: false })} className="px-3 py-1.5 text-xs border border-slate-300 rounded bg-white cursor-pointer">
                Annuler
              </button>
              <button type="submit" className="px-4 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded inline-flex items-center gap-1 cursor-pointer">
                <Save className="w-3.5 h-3.5" /> Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALE GARANTIE (#116) */}
      {warrantyModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateWarranty} className="bg-white rounded-lg border border-slate-200 w-full max-w-lg overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Enregistrer une Garantie / Extension (#116)</h3>
              <button type="button" onClick={() => setWarrantyModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Commande liée</label>
                  <select
                    value={warrantyForm.orderId}
                    onChange={(e) => {
                      const ord = data.orders.find((o) => o.id === Number(e.target.value));
                      setWarrantyForm({
                        ...warrantyForm,
                        orderId: e.target.value,
                        customerName: ord?.customer ? `${ord.customer.firstName} ${ord.customer.lastName}` : warrantyForm.customerName,
                        productName: ord?.items?.[0]?.productName || warrantyForm.productName,
                      });
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="">-- Sélectionner --</option>
                    {data.orders.map((o) => (
                      <option key={o.id} value={o.id}>{o.reference}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Client *</label>
                  <input
                    type="text"
                    required
                    value={warrantyForm.customerName}
                    onChange={(e) => setWarrantyForm({ ...warrantyForm, customerName: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Produit couvert *</label>
                  <input
                    type="text"
                    required
                    value={warrantyForm.productName}
                    onChange={(e) => setWarrantyForm({ ...warrantyForm, productName: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Numéro de série (S/N)</label>
                  <input
                    type="text"
                    value={warrantyForm.serialNumber}
                    onChange={(e) => setWarrantyForm({ ...warrantyForm, serialNumber: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Type</label>
                  <select
                    value={warrantyForm.warrantyType}
                    onChange={(e) => {
                      const val = e.target.value as SavWarranty['warrantyType'];
                      const dur = val === 'extension_12m' ? 36 : val === 'extension_24m' ? 48 : val === 'extension_36m' ? 60 : 24;
                      setWarrantyForm({ ...warrantyForm, warrantyType: val, durationMonths: dur });
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    {Object.entries(WARRANTY_TYPE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Début</label>
                  <input
                    type="date"
                    value={warrantyForm.startDate}
                    onChange={(e) => setWarrantyForm({ ...warrantyForm, startDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Prix ext. (€ TTC)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={warrantyForm.extensionPriceEur}
                    onChange={(e) => setWarrantyForm({ ...warrantyForm, extensionPriceEur: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setWarrantyModalOpen(false)} className="px-3 py-1.5 text-xs border border-slate-300 rounded bg-white cursor-pointer">
                Annuler
              </button>
              <button type="submit" className="px-4 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded cursor-pointer">
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODALE CSAT (#124) */}
      {csatModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateCsat} className="bg-white rounded-lg border border-slate-200 w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Enregistrer une évaluation CSAT (#124)</h3>
              <button type="button" onClick={() => setCsatModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nom du client *</label>
                <input
                  type="text"
                  required
                  value={csatForm.customerName}
                  onChange={(e) => setCsatForm({ ...csatForm, customerName: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Note (1–5 ★)</label>
                  <select
                    value={csatForm.rating}
                    onChange={(e) => setCsatForm({ ...csatForm, rating: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>{n} / 5</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">NPS (0–10)</label>
                  <input
                    type="number"
                    min="0"
                    max="10"
                    value={csatForm.npsScore}
                    onChange={(e) => setCsatForm({ ...csatForm, npsScore: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Résolu en (h)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={csatForm.resolvedInHours}
                    onChange={(e) => setCsatForm({ ...csatForm, resolvedInHours: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Commentaire client</label>
                <textarea
                  rows={3}
                  value={csatForm.comment}
                  onChange={(e) => setCsatForm({ ...csatForm, comment: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setCsatModalOpen(false)} className="px-3 py-1.5 text-xs border border-slate-300 rounded bg-white cursor-pointer">
                Annuler
              </button>
              <button type="submit" className="px-4 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded cursor-pointer">
                Enregistrer CSAT
              </button>
            </div>
          </form>
        </div>
      )}
      </AttachedSubTabsHost>
      )}
    </div>
  );
};
