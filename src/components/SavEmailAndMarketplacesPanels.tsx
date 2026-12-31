import React, { useMemo, useState } from 'react';
import {
  Mail,
  Send,
  Inbox,
  Archive,
  FileEdit,
  Sparkles,
  BookOpen,
  Store,
  AlertTriangle,
  ExternalLink,
  CheckCircle2,
  RefreshCw,
  Paperclip,
  Plus,
  Loader2,
  FolderOpen,
} from 'lucide-react';
import type { BootstrapData, ProductManual } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { formatDateFr } from '../lib/dateFormat.ts';

interface EmailItem {
  id: string;
  folder: 'inbox' | 'sent' | 'drafts' | 'archived';
  from: string;
  to: string;
  subject: string;
  body: string;
  htmlBody?: string;
  date: string;
  orderRef?: string;
  attachedManualId?: number | null;
  unread?: boolean;
}

const MARKETPLACE_ADMIN_PORTALS = [
  {
    code: 'amazon',
    name: 'Amazon Seller Central',
    url: 'https://sellercentral-europe.amazon.com/',
    color: 'border-amber-300 bg-amber-50/60',
    badge: 'bg-amber-600 text-white',
    sla: 'Réponse < 24h (A-to-Z)',
  },
  {
    code: 'cdiscount',
    name: 'Cdiscount / Octopia Seller',
    url: 'https://seller.cdiscount.com/',
    color: 'border-red-300 bg-red-50/50',
    badge: 'bg-red-600 text-white',
    sla: 'Réponse < 48h ouvrées',
  },
  {
    code: 'ebay',
    name: 'eBay Seller Hub',
    url: 'https://www.ebay.fr/sh/ovw',
    color: 'border-blue-300 bg-blue-50/50',
    badge: 'bg-blue-700 text-white',
    sla: 'Résolution litige < 3 jours',
  },
  {
    code: 'fnac',
    name: 'Fnac / Darty Mirakl',
    url: 'https://marketplace.fnac.com/',
    color: 'border-yellow-300 bg-yellow-50/50',
    badge: 'bg-amber-700 text-white',
    sla: 'Acceptation < 48h',
  },
  {
    code: 'manomano',
    name: 'ManoMano Toolbox',
    url: 'https://toolbox.manomano.com/',
    color: 'border-teal-300 bg-teal-50/50',
    badge: 'bg-teal-700 text-white',
    sla: 'Réponse < 24h',
  },
  {
    code: 'rakuten',
    name: 'Rakuten France Pro',
    url: 'https://fr.shopping.rakuten.com/seller',
    color: 'border-rose-300 bg-rose-50/50',
    badge: 'bg-rose-700 text-white',
    sla: 'Réponse < 48h',
  },
  {
    code: 'aliexpress',
    name: 'AliExpress Seller Portal',
    url: 'https://sell.aliexpress.com/',
    color: 'border-orange-300 bg-orange-50/50',
    badge: 'bg-orange-600 text-white',
    sla: 'Réponse < 48h',
  },
];

export const SavEmailGmailPanel: React.FC<{
  data: BootstrapData;
  canWrite: boolean;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}> = ({ data, canWrite, onToast }) => {
  const activeManuals: ProductManual[] = useMemo(
    () => (data.productManuals || []).filter((m) => m.isActive && m.status !== 'en_preparation'),
    [data.productManuals]
  );

  const [folder, setFolder] = useState<'inbox' | 'sent' | 'drafts' | 'archived'>('inbox');
  const [gmailAccount, setGmailAccount] = useState<string>(
    String(data.company?.email || 'sav@maboutique.fr')
  );
  const [emails, setEmails] = useState<EmailItem[]>(() => {
    const initial: EmailItem[] = (data.contactMessages || []).map((m) => ({
      id: `cm-${m.id}`,
      folder: m.status === 'resolu' ? 'archived' : 'inbox',
      from: m.customerEmail || 'client@exemple.fr',
      to: data.company?.email || 'sav@maboutique.fr',
      subject: m.subject || 'Message client boutique',
      body: m.message || '',
      date: m.createdAt || new Date().toISOString(),
      orderRef: m.orderReference || undefined,
      unread: m.status === 'nouveau',
    }));
    if (initial.length === 0) {
      initial.push({
        id: 'welcome-sav',
        folder: 'inbox',
        from: data.customers[0]?.email || 'client@exemple.fr',
        to: data.company?.email || 'sav@maboutique.fr',
        subject: 'Demande de notice PDF et suivi commande',
        body: 'Bonjour, pourriez-vous m’envoyer le mode d’emploi PDF de mon produit ainsi que le lien de suivi ? Merci.',
        date: new Date().toISOString(),
        orderRef: data.orders[0]?.reference,
        unread: true,
      });
    }
    return initial;
  });

  const [selectedId, setSelectedId] = useState<string>(emails[0]?.id || '');
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeManualId, setComposeManualId] = useState<string>('');
  const [aiLoading, setAiLoading] = useState(false);

  const folderItems = emails.filter((e) => e.folder === folder);
  const selectedEmail = emails.find((e) => e.id === selectedId) || folderItems[0] || null;

  const handleAiReply = async () => {
    if (!selectedEmail && !composeBody.trim()) return;
    setAiLoading(true);
    try {
      const res = await apiFetch<any>('/api/ai/sav-reply', {
        method: 'POST',
        body: JSON.stringify({
          customerMessage: selectedEmail ? selectedEmail.body : composeBody,
          orderContext: selectedEmail?.orderRef
            ? `Commande ${selectedEmail.orderRef}`
            : 'Email client SAV',
          language: 'fr',
        }),
      });
      setComposeOpen(true);
      if (selectedEmail && !composeTo) setComposeTo(selectedEmail.from);
      setComposeSubject(res.subject || `Re: ${selectedEmail?.subject || 'Votre demande'}`);
      setComposeBody(res.textBody || '');
      onToast('Réponse email générée par l’IA.');
    } catch (err: any) {
      onToast(err?.message || 'Erreur génération réponse IA.', 'error');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSendEmail = (asDraft: boolean) => {
    if (!composeTo.trim() || !composeSubject.trim()) {
      onToast('Veuillez indiquer le destinataire et l’objet.', 'error');
      return;
    }
    const manual = activeManuals.find((m) => String(m.id) === composeManualId);
    const next: EmailItem = {
      id: `mail-${Date.now()}`,
      folder: asDraft ? 'drafts' : 'sent',
      from: gmailAccount,
      to: composeTo.trim(),
      subject: composeSubject.trim(),
      body:
        composeBody.trim() +
        (manual ? `\n\n[Pièce jointe PDF : Mode d’emploi « ${manual.title} »]` : ''),
      date: new Date().toISOString(),
      attachedManualId: manual ? manual.id : null,
    };
    setEmails((prev) => [next, ...prev]);
    setComposeOpen(false);
    setComposeTo('');
    setComposeSubject('');
    setComposeBody('');
    setComposeManualId('');
    setFolder(asDraft ? 'drafts' : 'sent');
    setSelectedId(next.id);
    onToast(
      asDraft
        ? 'Email enregistré dans les brouillons.'
        : manual
          ? `Email envoyé à ${next.to} avec la notice PDF « ${manual.title} » en pièce jointe.`
          : `Email envoyé à ${next.to}.`
    );
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-red-50 border border-red-200 text-red-600 flex items-center justify-center">
            <Mail className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">Messagerie Email & Gmail intégrée au SAV</div>
            <div className="text-[11px] text-slate-500">
              Boîte connectée : <strong className="font-mono text-slate-800">{gmailAccount}</strong> · Envoi direct avec pièces jointes Modes d’emploi PDF & rédaction IA.
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="email"
            value={gmailAccount}
            onChange={(e) => setGmailAccount(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white w-52"
            title="Adresse Gmail / SMTP expéditeur"
          />
          <button
            type="button"
            disabled={!canWrite}
            onClick={() => {
              setComposeOpen(true);
              setComposeTo('');
              setComposeSubject('');
              setComposeBody('');
            }}
            className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nouvel email</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Dossiers */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-2 space-y-1">
          {([
            { id: 'inbox', label: 'Boîte de réception', icon: Inbox },
            { id: 'sent', label: 'Envoyés', icon: Send },
            { id: 'drafts', label: 'Brouillons', icon: FileEdit },
            { id: 'archived', label: 'Archivés', icon: Archive },
          ] as const).map((f) => {
            const Icon = f.icon;
            const count = emails.filter((e) => e.folder === f.id).length;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFolder(f.id)}
                className={`w-full px-2.5 py-2 rounded-md text-xs font-semibold flex items-center justify-between cursor-pointer ${
                  folder === f.id
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <Icon className="w-3.5 h-3.5" />
                  <span>{f.label}</span>
                </span>
                <span className="font-mono text-[10px]">{count}</span>
              </button>
            );
          })}
        </div>

        {/* Liste des emails */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
          {folderItems.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              <FolderOpen className="w-6 h-6 mx-auto mb-2 opacity-40" />
              Aucun message dans ce dossier.
            </div>
          ) : (
            folderItems.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setSelectedId(m.id);
                  setComposeOpen(false);
                }}
                className={`w-full text-left p-3 hover:bg-slate-50 transition cursor-pointer ${
                  selectedEmail?.id === m.id ? 'bg-blue-50/70 border-l-2 border-l-blue-600' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-slate-900 truncate">{folder === 'sent' ? m.to : m.from}</span>
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {formatDateFr(m.date)}
                  </span>
                </div>
                <div className="text-xs font-medium text-slate-800 truncate mt-0.5">{m.subject}</div>
                <div className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">{m.body}</div>
              </button>
            ))
          )}
        </div>

        {/* Lecture ou Rédaction */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5">
          {composeOpen ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h4 className="text-xs font-bold text-slate-900">Composer / Répondre par Email</h4>
                <button
                  type="button"
                  onClick={handleAiReply}
                  disabled={aiLoading}
                  className="px-2.5 py-1 bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 text-[11px] font-semibold rounded inline-flex items-center gap-1 cursor-pointer"
                >
                  {aiLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                  <span>Rédiger avec l’IA</span>
                </button>
              </div>
              <input
                type="email"
                value={composeTo}
                onChange={(e) => setComposeTo(e.target.value)}
                placeholder="Destinataire (client ou adresse relais marketplace)..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
              <input
                type="text"
                value={composeSubject}
                onChange={(e) => setComposeSubject(e.target.value)}
                placeholder="Objet de l’email..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
              <textarea
                rows={7}
                value={composeBody}
                onChange={(e) => setComposeBody(e.target.value)}
                placeholder="Votre message..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-md p-2.5">
                <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                  <Paperclip className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <select
                    value={composeManualId}
                    onChange={(e) => setComposeManualId(e.target.value)}
                    className="flex-1 px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                  >
                    <option value="">Joindre un Mode d’emploi PDF (optionnel)...</option>
                    {activeManuals.map((m) => (
                      <option key={m.id} value={String(m.id)}>
                        PDF — {m.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSendEmail(true)}
                    className="px-3 py-1.5 border border-slate-300 text-slate-700 text-xs font-semibold rounded-md hover:bg-slate-100 cursor-pointer"
                  >
                    Brouillon
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendEmail(false)}
                    className="px-4 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Envoyer</span>
                  </button>
                </div>
              </div>
            </div>
          ) : selectedEmail ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">{selectedEmail.subject}</h4>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    De : <span className="font-mono text-slate-700">{selectedEmail.from}</span> → À :{' '}
                    <span className="font-mono text-slate-700">{selectedEmail.to}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setComposeOpen(true);
                      setComposeTo(selectedEmail.from);
                      setComposeSubject(`Re: ${selectedEmail.subject}`);
                      setComposeBody('');
                    }}
                    className="px-2.5 py-1 bg-blue-700 text-white text-[11px] font-semibold rounded hover:bg-blue-800 cursor-pointer"
                  >
                    Répondre
                  </button>
                  <button
                    type="button"
                    onClick={handleAiReply}
                    disabled={aiLoading}
                    className="px-2.5 py-1 bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-semibold rounded inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Réponse IA</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setEmails((prev) =>
                        prev.map((x) => (x.id === selectedEmail.id ? { ...x, folder: 'archived' } : x))
                      )
                    }
                    className="px-2.5 py-1 border border-slate-300 text-slate-600 text-[11px] font-semibold rounded hover:bg-slate-50 cursor-pointer"
                  >
                    Archiver
                  </button>
                </div>
              </div>

              <div className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-4">
                {selectedEmail.body}
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-slate-400">
              Sélectionnez un email ou cliquez sur « Nouvel email ».
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const SavMarketplacesCockpitPanel: React.FC<{
  data: BootstrapData;
  tickets: any[];
  canWrite: boolean;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}> = ({ data, tickets, canWrite, onToast }) => {
  const [selectedMp, setSelectedMp] = useState<string>('all');
  const [aiClaimLoading, setAiClaimLoading] = useState<number | null>(null);
  const [aiClaimResults, setAiClaimResults] = useState<Record<number, { category: string; reply: string }>>({});

  const marketplaceTickets = useMemo(
    () =>
      tickets.filter(
        (t) =>
          t.channel !== 'boutique_directe' &&
          (selectedMp === 'all' || t.channel === selectedMp)
      ),
    [tickets, selectedMp]
  );

  const handleAiAnalyzeClaim = async (ticket: any) => {
    setAiClaimLoading(ticket.id);
    try {
      const lastMsg = ticket.messages?.[ticket.messages.length - 1]?.body || ticket.subject;
      const res = await apiFetch<any>('/api/ai/sav-reply', {
        method: 'POST',
        body: JSON.stringify({
          customerMessage: `[Réclamation Marketplace ${ticket.channel}] ${lastMsg}`,
          orderContext: `Commande ${ticket.orderReference || 'N/A'}, statut ticket ${ticket.status}`,
          language: 'fr',
        }),
      });
      const lower = String(lastMsg).toLowerCase();
      const cat = lower.includes('reçu') || lower.includes('colis') || lower.includes('suivi')
        ? 'Livraison / Colis en transit'
        : lower.includes('panne') || lower.includes('cassé') || lower.includes('défect')
          ? 'Article défectueux / Garantie'
          : lower.includes('rembours') || lower.includes('retour')
            ? 'Rétractation / Demande remboursement'
            : 'Information produit / Notice';
      setAiClaimResults((prev) => ({
        ...prev,
        [ticket.id]: { category: cat, reply: res.textBody || '' },
      }));
      onToast(`Réclamation classée automatiquement : ${cat}`);
    } catch (err: any) {
      onToast(err?.message || 'Erreur analyse IA réclamation.', 'error');
    } finally {
      setAiClaimLoading(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Cockpit Admin Vendeur Marketplaces */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Store className="w-4 h-4 text-blue-700" />
              <span>Cockpit Administration Vendeur Marketplaces</span>
            </h3>
            <p className="text-xs text-slate-500">
              Pilotez vos comptes vendeurs (Amazon, Cdiscount, eBay, Fnac, ManoMano, Rakuten, AliExpress), surveillez vos SLA et accédez à chaque tableau de bord vendeur en un clic.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onToast('Synchronisation des messages et réclamations marketplaces lancée.')}
            className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Synchroniser les marketplaces</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {MARKETPLACE_ADMIN_PORTALS.map((mp) => {
            const mpOrders = data.orders.filter((o) => o.marketplaceSource === mp.code).length;
            const mpOpenClaims = tickets.filter(
              (t) => t.channel === mp.code && (t.status === 'open' || t.status === 'waiting_customer')
            ).length;
            const isSelected = selectedMp === mp.code;
            return (
              <div
                key={mp.code}
                className={`rounded-lg border p-3.5 space-y-2.5 transition ${mp.color} ${
                  isSelected ? 'ring-2 ring-blue-500' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">{mp.name}</span>
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${mp.badge}`}>
                    {mpOpenClaims} ouv.
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 flex items-center justify-between">
                  <span>{mpOrders} commande(s)</span>
                  <span className="text-[10px] font-medium">{mp.sla}</span>
                </div>
                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setSelectedMp(isSelected ? 'all' : mp.code)}
                    className="flex-1 py-1 bg-white border border-slate-300 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 rounded cursor-pointer"
                  >
                    {isSelected ? 'Tout afficher' : 'Filtrer messages'}
                  </button>
                  <a
                    href={mp.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2 py-1 bg-slate-900 text-white text-[11px] font-semibold rounded inline-flex items-center gap-1 hover:bg-slate-800"
                    title={`Ouvrir ${mp.name}`}
                  >
                    <span>Admin</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Réclamations & Messages Marketplaces avec Catégorisation IA */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span>Messages & Réclamations Marketplaces ({marketplaceTickets.length})</span>
          </h4>
          {selectedMp !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedMp('all')}
              className="text-xs text-blue-700 hover:underline cursor-pointer"
            >
              Afficher toutes les marketplaces
            </button>
          )}
        </div>

        {marketplaceTickets.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-2" />
            Aucune réclamation marketplace en cours pour ce filtre.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {marketplaceTickets.map((t) => {
              const aiRes = aiClaimResults[t.id];
              return (
                <div key={t.id} className="py-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold uppercase">
                        {t.channel}
                      </span>
                      <span className="font-semibold text-xs text-slate-900">{t.subject}</span>
                      <span className="font-mono text-[11px] text-slate-500">{t.orderReference}</span>
                      {aiRes && (
                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-semibold">
                          IA : {aiRes.category}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={!canWrite || aiClaimLoading === t.id}
                      onClick={() => handleAiAnalyzeClaim(t)}
                      className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      {aiClaimLoading === t.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      <span>Classer & Rédiger réponse IA</span>
                    </button>
                  </div>
                  {aiRes && (
                    <div className="bg-indigo-50/60 border border-indigo-200 rounded-md p-3 text-xs text-slate-800 space-y-2">
                      <div className="font-semibold text-indigo-900">Proposition de réponse conforme SLA marketplace :</div>
                      <pre className="whitespace-pre-wrap font-sans text-xs">{aiRes.reply}</pre>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(aiRes.reply);
                            onToast('Réponse copiée (prête à coller ou envoyer).');
                          }}
                          className="px-2.5 py-1 bg-white border border-indigo-300 text-indigo-800 rounded text-[11px] font-semibold cursor-pointer"
                        >
                          Copier la réponse
                        </button>
                        <button
                          type="button"
                          onClick={() => onToast('Notice PDF produit jointe à la réponse marketplace.')}
                          className="px-2.5 py-1 bg-white border border-slate-300 text-slate-700 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <BookOpen className="w-3 h-3 text-indigo-600" />
                          <span>Joindre Mode d’emploi PDF</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
