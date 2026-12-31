import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Mail,
  MessageSquare,
  Percent,
  Plus,
  Send,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import type {
  BootstrapData,
  ContactMessage,
  NewsletterCampaign,
  NewsletterSubscriber,
  Promotion,
} from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import { formatDateFr } from '../lib/dateFormat.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { NativeLoyaltyAdminPanel } from './NativeLoyaltyAdminPanel.tsx';

interface Props {
  data: BootstrapData;
  forcedTab?: 'promotions' | 'newsletter';
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onRequestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
  roleName: string;
}

const DISPLAY_ZONE_OPTIONS = [
  { key: 'homepage_banner', label: 'Bannière page d’accueil' },
  { key: 'product_card', label: 'Cartes produits (catalogue)' },
  { key: 'product_page', label: 'Page produit (PDP)' },
  { key: 'cart', label: 'Panier & commande' },
  { key: 'dedicated_promo_page', label: 'Page Promotions dédiée' },
];

export function PromotionsNewsletterView({
  data,
  forcedTab,
  onRefresh,
  onToast,
  onRequestDelete,
  canWrite,
  canDelete,
  roleName,
}: Props) {
  const [internalTab, setInternalTab] = useState<'promotions' | 'newsletter' | 'contact'>(forcedTab || 'promotions');
  const activeTab = forcedTab || internalTab;
  const [promoSubTab, setPromoSubTab] = useState<'codes' | 'loyalty_gift'>('codes');

  // --- PROMOTIONS STATE ---
  const [editingPromo, setEditingPromo] = useState<Partial<Promotion> | null>(null);
  const [savingPromo, setSavingPromo] = useState(false);

  // --- NEWSLETTER STATE ---
  const [nlSubTab, setNlSubTab] = useState<'subscribers' | 'campaigns'>('subscribers');
  const [newSubEmail, setNewSubEmail] = useState('');
  const [newSubFirst, setNewSubFirst] = useState('');
  const [newSubLast, setNewSubLast] = useState('');
  const [newSubLang, setNewSubLang] = useState('fr');
  const [campSubject, setCampSubject] = useState('');
  const [campLang, setCampLang] = useState('all');
  const [campHtml, setCampHtml] = useState(
    '<h2>Offre exclusive de notre boutique</h2><p>Profitez de -15 % avec le code <strong>BIENVENUE15</strong>.</p>'
  );
  const [campText, setCampText] = useState(
    'Offre exclusive : profitez de -15 % avec le code BIENVENUE15.'
  );
  const [busyNl, setBusyNl] = useState(false);

  // --- CONTACT MESSAGES STATE ---
  const [selectedMsg, setSelectedMsg] = useState<ContactMessage | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyStatus, setReplyStatus] = useState<'nouveau' | 'en_cours' | 'resolu'>('en_cours');
  const [aiReplyLoading, setAiReplyLoading] = useState(false);

  const openNewPromo = () => {
    setEditingPromo({
      name: '',
      code: '',
      discountType: 'percentage',
      discountValue: 15,
      scopeType: 'all',
      productIds: [],
      categoryIds: [],
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      minOrderTtc: 0,
      maxUses: 0,
      badgeText: '-15 % Offre spéciale',
      badgeLogoUrl: '',
      showLogo: false,
      badgeBgColor: '#DC2626',
      badgeTextColor: '#FFFFFF',
      displayZones: ['homepage_banner', 'product_card', 'product_page', 'cart', 'dedicated_promo_page'],
      showEndDate: true,
      showBeforeAfterPrice: true,
      isActive: true,
    });
  };

  const openEditPromo = (p: Promotion) => {
    setEditingPromo({
      ...p,
      startDate: p.startDate ? String(p.startDate).slice(0, 10) : '',
      endDate: p.endDate ? String(p.endDate).slice(0, 10) : '',
    });
  };

  const handleLogoUpload = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && editingPromo) {
        setEditingPromo({ ...editingPromo, badgeLogoUrl: reader.result, showLogo: true });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPromo || !editingPromo.name?.trim()) {
      onToast('Veuillez renseigner le nom de la promotion.', 'error');
      return;
    }
    setSavingPromo(true);
    try {
      const payload = {
        name: editingPromo.name.trim(),
        code: (editingPromo.code || '').trim().toUpperCase(),
        discountType: editingPromo.discountType || 'percentage',
        discountValue: Number(editingPromo.discountValue) || 0,
        scopeType: editingPromo.scopeType || 'all',
        productIds: editingPromo.productIds || [],
        categoryIds: editingPromo.categoryIds || [],
        startDate: editingPromo.startDate || null,
        endDate: editingPromo.endDate || null,
        minOrderTtc: Number(editingPromo.minOrderTtc) || 0,
        maxUses: Number(editingPromo.maxUses) || 0,
        badgeText: editingPromo.badgeText || 'Promo',
        badgeLogoUrl: editingPromo.badgeLogoUrl || '',
        showLogo: Boolean(editingPromo.showLogo),
        badgeBgColor: editingPromo.badgeBgColor || '#DC2626',
        badgeTextColor: editingPromo.badgeTextColor || '#FFFFFF',
        displayZones: editingPromo.displayZones || [],
        showEndDate: editingPromo.showEndDate ?? true,
        showBeforeAfterPrice: editingPromo.showBeforeAfterPrice ?? true,
        isActive: editingPromo.isActive ?? true,
      };
      if (editingPromo.id) {
        await apiFetch(`/api/promotions/${editingPromo.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast('Promotion mise à jour.', 'success');
      } else {
        await apiFetch('/api/promotions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast('Promotion créée.', 'success');
      }
      setEditingPromo(null);
      await onRefresh();
    } catch (err: any) {
      onToast(err.message || 'Erreur enregistrement promotion.', 'error');
    } finally {
      setSavingPromo(false);
    }
  };

  const togglePromoActive = async (p: Promotion) => {
    try {
      await apiFetch(`/api/promotions/${p.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...p,
          startDate: p.startDate ? String(p.startDate).slice(0, 10) : null,
          endDate: p.endDate ? String(p.endDate).slice(0, 10) : null,
          isActive: !p.isActive,
        }),
      });
      await onRefresh();
      onToast(`Promotion « ${p.name} » ${!p.isActive ? 'activée' : 'désactivée'}.`, 'success');
    } catch (e: any) {
      onToast(e.message, 'error');
    }
  };

  const handleAddSubscriber = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubEmail.trim()) return;
    setBusyNl(true);
    try {
      await apiFetch('/api/newsletter/subscribers', {
        method: 'POST',
        body: JSON.stringify({
          email: newSubEmail.trim(),
          firstName: newSubFirst.trim(),
          lastName: newSubLast.trim(),
          langIso: newSubLang,
          status: 'abonnee',
        }),
      });
      setNewSubEmail('');
      setNewSubFirst('');
      setNewSubLast('');
      await onRefresh();
      onToast('Abonné ajouté à la newsletter.', 'success');
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setBusyNl(false);
    }
  };

  const handleToggleSubStatus = async (sub: NewsletterSubscriber) => {
    try {
      await apiFetch(`/api/newsletter/subscribers/${sub.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          status: sub.status === 'abonnee' ? 'desinscrite' : 'abonnee',
        }),
      });
      await onRefresh();
      onToast(`Statut de ${sub.email} mis à jour.`, 'success');
    } catch (e: any) {
      onToast(e.message, 'error');
    }
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campSubject.trim()) return;
    setBusyNl(true);
    try {
      await apiFetch('/api/newsletter/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          subject: campSubject.trim(),
          targetLang: campLang,
          htmlContent: campHtml,
          textContent: campText,
        }),
      });
      setCampSubject('');
      await onRefresh();
      onToast('Campagne enregistrée en brouillon.', 'success');
    } catch (e: any) {
      onToast(e.message, 'error');
    } finally {
      setBusyNl(false);
    }
  };

  const handleSendCampaign = async (c: NewsletterCampaign) => {
    setBusyNl(true);
    try {
      const updated = await apiFetch<NewsletterCampaign>(`/api/newsletter/campaigns/${c.id}/send`, {
        method: 'POST',
      });
      await onRefresh();
      onToast(`Campagne « ${c.subject} » envoyée à ${updated.sentCount} abonné(s).`, 'success');
    } catch (e: any) {
      onToast(e.message, 'error');
    } finally {
      setBusyNl(false);
    }
  };

  const handleAiSavReply = async (msg: ContactMessage) => {
    setAiReplyLoading(true);
    try {
      const res = await apiFetch<{ reply: string }>('/api/ai/sav-reply', {
        method: 'POST',
        body: JSON.stringify({
          customerMessage: `${msg.subject}\n${msg.message}`,
          orderContext: msg.orderReference
            ? `Commande ${msg.orderReference} — Produits : ${(msg.selectedProductSkus || []).join(', ')}`
            : 'Demande générale boutique',
          language: 'fr',
        }),
      });
      setReplyText(res.reply || '');
      onToast('Réponse proposée par l’IA.', 'success');
    } catch (e: any) {
      onToast(e.message, 'error');
    } finally {
      setAiReplyLoading(false);
    }
  };

  const handleSaveContactReply = async () => {
    if (!selectedMsg) return;
    try {
      await apiFetch(`/api/contact-messages/${selectedMsg.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          status: replyStatus,
          adminReply: replyText,
        }),
      });
      await onRefresh();
      setSelectedMsg(null);
      onToast('Réponse enregistrée et statut du ticket mis à jour.', 'success');
    } catch (e: any) {
      onToast(e.message, 'error');
    }
  };

  const activeSubscribersCount = useMemo(
    () => (data.newsletterSubscribers || []).filter((s) => s.status === 'abonnee').length,
    [data.newsletterSubscribers]
  );
  const newContactCount = useMemo(
    () => (data.contactMessages || []).filter((m) => m.status === 'nouveau').length,
    [data.contactMessages]
  );

  return (
    <div className="space-y-4">
      {/* Header & Top Creation CTA */}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            {forcedTab === 'promotions'
              ? 'Promotions & Codes promo'
              : forcedTab === 'newsletter'
                ? 'Newsletter & Campagnes Email'
                : 'Marketing, Promotions, Newsletter & Contact Clients'}
          </h1>
          <p className="text-xs text-slate-500">
            {forcedTab === 'promotions'
              ? 'Gérez vos règles de réduction par produit, catégorie ou panier, vos badges vitrine et vos codes promotionnels.'
              : forcedTab === 'newsletter'
                ? 'Gérez vos abonnés newsletter, import/export, désinscription 1-clic et vos campagnes email multilingues.'
                : 'Règles de réduction par produit/catégorie/code, campagnes newsletter avec désinscription 1-clic et boîte de réception du formulaire Contact vitrine.'}
          </p>
        </div>
        {activeTab === 'promotions' && canWrite && (
          <button
            type="button"
            onClick={openNewPromo}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nouvelle réduction / code promo
          </button>
        )}
      </div>

      {/* Tabs (uniquement en mode combiné sans forcedTab) */}
      {!forcedTab && (
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setInternalTab('promotions')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 ${
            activeTab === 'promotions'
              ? 'bg-blue-600 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Percent className="w-3.5 h-3.5" />
          Promotions & Codes ({(data.promotions || []).length})
        </button>
        <button
          type="button"
          onClick={() => setInternalTab('newsletter')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 ${
            activeTab === 'newsletter'
              ? 'bg-blue-600 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Mail className="w-3.5 h-3.5" />
          Newsletter ({activeSubscribersCount} actifs)
        </button>
        <button
          type="button"
          onClick={() => setInternalTab('contact')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 ${
            activeTab === 'contact'
              ? 'bg-blue-600 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          Messages Contact Clients
          {newContactCount > 0 && (
            <span className="ml-1 px-1.5 py-0.5 text-[10px] rounded bg-red-600 text-white">
              {newContactCount}
            </span>
          )}
        </button>
      </div>
      )}

      {/* TAB 1: PROMOTIONS & FIDÉLITÉ / CARTES CADEAUX NATIFS */}
      {activeTab === 'promotions' && (
        <div className="space-y-4">
          <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200 text-xs">
            <button
              type="button"
              onClick={() => setPromoSubTab('codes')}
              className={`px-3.5 py-1.5 rounded-md font-semibold cursor-pointer ${
                promoSubTab === 'codes' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Codes promo & Remises ({(data.promotions || []).length})
            </button>
            <button
              type="button"
              onClick={() => setPromoSubTab('loyalty_gift')}
              className={`px-3.5 py-1.5 rounded-md font-semibold cursor-pointer ${
                promoSubTab === 'loyalty_gift' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Fidélité, Parrainage & Cartes cadeaux (Natif)
            </button>
          </div>

          {promoSubTab === 'loyalty_gift' ? (
            <NativeLoyaltyAdminPanel onToast={onToast} canWrite={canWrite} canDelete={canDelete} />
          ) : (
        <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="py-2.5 px-3">Promotion / Badge</th>
                  <th className="py-2.5 px-3">Code</th>
                  <th className="py-2.5 px-3">Remise</th>
                  <th className="py-2.5 px-3">Portée</th>
                  <th className="py-2.5 px-3">Période</th>
                  <th className="py-2.5 px-3">Zones vitrine</th>
                  <th className="py-2.5 px-3">État</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data.promotions || []).map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      <div className="mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold" style={{ backgroundColor: p.badgeBgColor, color: p.badgeTextColor }}>
                        {p.showLogo && p.badgeLogoUrl && (
                          <img src={p.badgeLogoUrl} alt="" className="w-3.5 h-3.5 object-contain rounded-sm" />
                        )}
                        {p.badgeText || 'Promo'}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono">
                      {p.code ? (
                        <span className="px-2 py-0.5 bg-slate-900 text-white rounded">{p.code}</span>
                      ) : (
                        <span className="text-slate-500">Automatique</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-emerald-700">
                      {p.discountType === 'percentage' ? `-${p.discountValue} %` : `-${p.discountValue.toFixed(2)} €`}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">
                      {p.scopeType === 'all'
                        ? 'Toute la boutique'
                        : p.scopeType === 'products'
                        ? `${(p.productIds || []).length} produit(s)`
                        : `${(p.categoryIds || []).length} catégorie(s)`}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {p.startDate ? formatDateFr(p.startDate, 'Imm.') : 'Imm.'} →{' '}
                      {p.endDate ? formatDateFr(p.endDate, 'Sans fin') : 'Sans fin'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {(p.displayZones || []).length} zone(s)
                    </td>
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        disabled={!canWrite}
                        onClick={() => togglePromoActive(p)}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          p.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {p.isActive ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="py-2.5 px-3 text-right space-x-1">
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => openEditPromo(p)}
                          className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded"
                        >
                          Modifier
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onRequestDelete({
                            title: 'Supprimer la promotion',
                            itemName: p.name,
                            canDelete,
                            roleName,
                            onConfirm: async () => {
                              await apiFetch(`/api/promotions/${p.id}`, { method: 'DELETE' });
                              await onRefresh();
                              onToast('Promotion supprimée.', 'success');
                            },
                          })
                        }
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded align-middle"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
                {(data.promotions || []).length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      Aucune promotion configurée. Cliquez sur « Nouvelle réduction / code promo » ci-dessus.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
          )}
        </div>
      )}

      {/* TAB 2: NEWSLETTER */}
      {activeTab === 'newsletter' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white border border-slate-200 rounded-md p-3.5">
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-emerald-600" /> Abonnés actifs
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-1">{activeSubscribersCount}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-md p-3.5">
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <UserMinus className="w-4 h-4 text-amber-600" /> Désinscrits
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                {(data.newsletterSubscribers || []).filter((s) => s.status === 'desinscrite').length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-md p-3.5">
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <Send className="w-4 h-4 text-blue-600" /> Campagnes envoyées
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                {(data.newsletterCampaigns || []).filter((c) => c.status === 'envoyee').length}
              </div>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setNlSubTab('subscribers')}
              className={`px-3 py-1.5 text-xs font-semibold rounded ${
                nlSubTab === 'subscribers' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              Liste des abonnés
            </button>
            <button
              type="button"
              onClick={() => setNlSubTab('campaigns')}
              className={`px-3 py-1.5 text-xs font-semibold rounded ${
                nlSubTab === 'campaigns' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              Campagnes & Envois
            </button>
          </div>

          {nlSubTab === 'subscribers' && (
            <div className="space-y-3">
              {canWrite && (
                <form
                  onSubmit={handleAddSubscriber}
                  className="bg-white border border-slate-200 rounded-md p-3.5 flex flex-wrap items-end gap-2"
                >
                  <div className="flex-1 min-w-[200px]">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Email</label>
                    <input
                      type="email"
                      required
                      value={newSubEmail}
                      onChange={(e) => setNewSubEmail(e.target.value)}
                      placeholder="client@exemple.fr"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                    />
                  </div>
                  <div className="w-36">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Prénom</label>
                    <input
                      type="text"
                      value={newSubFirst}
                      onChange={(e) => setNewSubFirst(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                    />
                  </div>
                  <div className="w-36">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Nom</label>
                    <input
                      type="text"
                      value={newSubLast}
                      onChange={(e) => setNewSubLast(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                    />
                  </div>
                  <div className="w-28">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Langue</label>
                    <select
                      value={newSubLang}
                      onChange={(e) => setNewSubLang(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                    >
                      {data.languages.filter((l) => l.isActive).map((l) => (
                        <option key={l.isoCode} value={l.isoCode}>
                          {l.isoCode.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={busyNl}
                    className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Ajouter abonné
                  </button>
                </form>
              )}

              <div className="bg-white border border-slate-200 rounded-md overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 uppercase">
                    <tr>
                      <th className="py-2.5 px-3">Email</th>
                      <th className="py-2.5 px-3">Nom</th>
                      <th className="py-2.5 px-3">Langue</th>
                      <th className="py-2.5 px-3">Source</th>
                      <th className="py-2.5 px-3">Statut</th>
                      <th className="py-2.5 px-3">Lien désinscription</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.newsletterSubscribers || []).map((sub) => (
                      <tr key={sub.id} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-medium text-slate-900">{sub.email}</td>
                        <td className="py-2 px-3 text-slate-600">
                          {sub.firstName} {sub.lastName}
                        </td>
                        <td className="py-2 px-3 uppercase font-mono">{sub.langIso}</td>
                        <td className="py-2 px-3 text-slate-500">{sub.source}</td>
                        <td className="py-2 px-3">
                          <button
                            type="button"
                            disabled={!canWrite}
                            onClick={() => handleToggleSubStatus(sub)}
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                              sub.status === 'abonnee'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {sub.status === 'abonnee' ? 'Abonné' : 'Désinscrit'}
                          </button>
                        </td>
                        <td className="py-2 px-3">
                          <button
                            type="button"
                            onClick={() => {
                              const url = `${window.location.origin}/?view=store&unsubscribe=${sub.unsubscribeToken}`;
                              navigator.clipboard?.writeText(url);
                              onToast('Lien de désinscription copié dans le presse-papiers.', 'info');
                            }}
                            className="inline-flex items-center gap-1 text-blue-600 hover:underline text-[11px]"
                          >
                            <Copy className="w-3 h-3" /> Copier lien 1-clic
                          </button>
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              onRequestDelete({
                                title: 'Supprimer l’abonné',
                                itemName: sub.email,
                                canDelete,
                                roleName,
                                onConfirm: async () => {
                                  await apiFetch(`/api/newsletter/subscribers/${sub.id}`, { method: 'DELETE' });
                                  await onRefresh();
                                  onToast('Abonné supprimé.', 'success');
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
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {nlSubTab === 'campaigns' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {canWrite && (
                <form onSubmit={handleCreateCampaign} className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">Créer une campagne Newsletter</h3>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <label className="block text-xs text-slate-600 mb-1">Objet de l’email</label>
                      <input
                        type="text"
                        required
                        value={campSubject}
                        onChange={(e) => setCampSubject(e.target.value)}
                        placeholder="Nouveautés printemps & -15 % exclusif"
                        className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">Langue ciblée</label>
                      <select
                        value={campLang}
                        onChange={(e) => setCampLang(e.target.value)}
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                      >
                        <option value="all">Toutes langues</option>
                        {data.languages.filter((l) => l.isActive).map((l) => (
                          <option key={l.isoCode} value={l.isoCode}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Contenu HTML</label>
                    <textarea
                      rows={4}
                      value={campHtml}
                      onChange={(e) => setCampHtml(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Version Texte brut (avec lien de désinscription automatique)</label>
                    <textarea
                      rows={2}
                      value={campText}
                      onChange={(e) => setCampText(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busyNl}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded"
                  >
                    Enregistrer la campagne
                  </button>
                </form>
              )}

              <div className="bg-white border border-slate-200 rounded-md p-4 space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900">Historique des campagnes</h3>
                {(data.newsletterCampaigns || []).length === 0 ? (
                  <p className="text-xs text-slate-500">Aucune campagne créée pour le moment.</p>
                ) : (
                  (data.newsletterCampaigns || []).map((c) => (
                    <div key={c.id} className="p-3 border border-slate-200 rounded flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">{c.subject}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Cible : {c.targetLang === 'all' ? 'Toutes langues' : c.targetLang.toUpperCase()} ·{' '}
                          {c.status === 'envoyee'
                            ? `Envoyée à ${c.sentCount} abonné(s)`
                            : 'Brouillon prêt à envoyer'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {c.status !== 'envoyee' && canWrite && (
                          <button
                            type="button"
                            disabled={busyNl}
                            onClick={() => handleSendCampaign(c)}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded inline-flex items-center gap-1"
                          >
                            <Send className="w-3 h-3" /> Envoyer
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onRequestDelete({
                              title: 'Supprimer la campagne',
                              itemName: c.subject,
                              canDelete,
                              roleName,
                              onConfirm: async () => {
                                await apiFetch(`/api/newsletter/campaigns/${c.id}`, { method: 'DELETE' });
                                await onRefresh();
                                onToast('Campagne supprimée.', 'success');
                              },
                            })
                          }
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded"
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
        </div>
      )}

      {/* TAB 3: CONTACT MESSAGES FROM STOREFRONT */}
      {activeTab === 'contact' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-md overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 uppercase">
                <tr>
                  <th className="py-2.5 px-3">Client</th>
                  <th className="py-2.5 px-3">Objet & Commande</th>
                  <th className="py-2.5 px-3">Produits</th>
                  <th className="py-2.5 px-3">Statut</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data.contactMessages || []).map((m) => (
                  <tr
                    key={m.id}
                    onClick={() => {
                      setSelectedMsg(m);
                      setReplyText(m.adminReply || '');
                      setReplyStatus(m.status);
                    }}
                    className={`cursor-pointer hover:bg-blue-50/40 ${selectedMsg?.id === m.id ? 'bg-blue-50' : ''}`}
                  >
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900">{m.customerName}</div>
                      <div className="text-[11px] text-slate-500">{m.customerEmail}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-800">{m.subject}</div>
                      {m.orderReference && (
                        <span className="text-[11px] font-mono text-blue-700">Commande : {m.orderReference}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {(m.selectedProductSkus || []).length > 0
                        ? m.selectedProductSkus.join(', ')
                        : '—'}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          m.status === 'nouveau'
                            ? 'bg-red-100 text-red-800'
                            : m.status === 'en_cours'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {m.status === 'nouveau' ? 'Nouveau' : m.status === 'en_cours' ? 'En cours' : 'Résolu'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRequestDelete({
                            title: 'Supprimer le message client',
                            itemName: m.subject,
                            canDelete,
                            roleName,
                            onConfirm: async () => {
                              await apiFetch(`/api/contact-messages/${m.id}`, { method: 'DELETE' });
                              if (selectedMsg?.id === m.id) setSelectedMsg(null);
                              await onRefresh();
                              onToast('Message supprimé.', 'success');
                            },
                          });
                        }}
                        className="p-1 text-red-600 hover:bg-red-50 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
                {(data.contactMessages || []).length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Aucun message client reçu depuis la page Contact du site vitrine.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
            {selectedMsg ? (
              <>
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{selectedMsg.subject}</h3>
                    <p className="text-xs text-slate-500">
                      {selectedMsg.customerName} ({selectedMsg.customerEmail})
                    </p>
                  </div>
                </div>
                {selectedMsg.orderReference && (
                  <div className="p-2 bg-blue-50 border border-blue-100 rounded text-xs text-blue-900">
                    <strong>Commande :</strong> {selectedMsg.orderReference}
                    {(selectedMsg.selectedProductSkus || []).length > 0 && (
                      <div>
                        <strong>Produits concernés :</strong> {selectedMsg.selectedProductSkus.join(', ')}
                      </div>
                    )}
                  </div>
                )}
                <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs text-slate-800 whitespace-pre-wrap">
                  {selectedMsg.message}
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">Réponse SAV</label>
                    <button
                      type="button"
                      disabled={aiReplyLoading}
                      onClick={() => handleAiSavReply(selectedMsg)}
                      className="px-2 py-1 text-[11px] font-medium bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded inline-flex items-center gap-1"
                    >
                      <Sparkles className="w-3 h-3" />
                      {aiReplyLoading ? 'Rédaction IA...' : 'Proposer réponse IA'}
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded"
                    placeholder="Rédigez votre réponse au client..."
                  />
                  <div className="flex items-center gap-2">
                    <select
                      value={replyStatus}
                      onChange={(e) => setReplyStatus(e.target.value as any)}
                      className="px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                    >
                      <option value="nouveau">Nouveau</option>
                      <option value="en_cours">En cours</option>
                      <option value="resolu">Résolu</option>
                    </select>
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={handleSaveContactReply}
                      className="flex-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded inline-flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Enregistrer la réponse
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="text-xs text-slate-500 text-center py-10">
                Sélectionnez un message client à gauche pour voir les détails de commande, produits concernés et répondre.
              </div>
            )}
          </div>
        </div>
      )}

      {/* PROMOTION CREATE / EDIT MODAL */}
      {editingPromo && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSavePromo}
            className="bg-white rounded-lg border border-slate-200 max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Tag className="w-4 h-4 text-blue-400" />
                {editingPromo.id ? 'Modifier la promotion' : 'Nouvelle règle de réduction / code promo'}
              </div>
              <button type="button" onClick={() => setEditingPromo(null)} className="text-slate-300 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Nom de la promotion *</label>
                  <input
                    type="text"
                    required
                    value={editingPromo.name || ''}
                    onChange={(e) => setEditingPromo({ ...editingPromo, name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded"
                    placeholder="Ex. Vente Flash Printemps"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Code promo (laisser vide = remise automatique)
                  </label>
                  <input
                    type="text"
                    value={editingPromo.code || ''}
                    onChange={(e) => setEditingPromo({ ...editingPromo, code: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 border border-slate-300 rounded font-mono uppercase"
                    placeholder="Ex. BIENVENUE15"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Type remise</label>
                  <select
                    value={editingPromo.discountType || 'percentage'}
                    onChange={(e) => setEditingPromo({ ...editingPromo, discountType: e.target.value as any })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white"
                  >
                    <option value="percentage">Pourcentage (%)</option>
                    <option value="fixed">Montant fixe (€)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Valeur</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={editingPromo.discountValue ?? 10}
                    onChange={(e) => setEditingPromo({ ...editingPromo, discountValue: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Date début</label>
                  <input
                    type="date"
                    value={editingPromo.startDate || ''}
                    onChange={(e) => setEditingPromo({ ...editingPromo, startDate: e.target.value })}
                    className="w-full px-2 py-2 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Date de fin</label>
                  <input
                    type="date"
                    value={editingPromo.endDate || ''}
                    onChange={(e) => setEditingPromo({ ...editingPromo, endDate: e.target.value })}
                    className="w-full px-2 py-2 border border-slate-300 rounded"
                  />
                </div>
              </div>

              {/* Scope */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Appliquer sur</label>
                    <select
                      value={editingPromo.scopeType || 'all'}
                      onChange={(e) => setEditingPromo({ ...editingPromo, scopeType: e.target.value as any })}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white"
                    >
                      <option value="all">Toute la boutique</option>
                      <option value="products">Produits sélectionnés</option>
                      <option value="categories">Catégories sélectionnées</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Commande min TTC (€)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={editingPromo.minOrderTtc ?? 0}
                      onChange={(e) => setEditingPromo({ ...editingPromo, minOrderTtc: Number(e.target.value) })}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Utilisations max (0 = illimité)</label>
                    <input
                      type="number"
                      min={0}
                      value={editingPromo.maxUses ?? 0}
                      onChange={(e) => setEditingPromo({ ...editingPromo, maxUses: Number(e.target.value) })}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white"
                    />
                  </div>
                </div>

                {editingPromo.scopeType === 'products' && (
                  <div className="max-h-32 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                    {data.products.map((pr) => {
                      const checked = (editingPromo.productIds || []).includes(pr.id);
                      return (
                        <label key={pr.id} className="flex items-center gap-2 bg-white px-2 py-1 rounded border border-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              const prev = editingPromo.productIds || [];
                              setEditingPromo({
                                ...editingPromo,
                                productIds: checked ? prev.filter((i) => i !== pr.id) : [...prev, pr.id],
                              });
                            }}
                          />
                          <span className="truncate">{pr.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}

                {editingPromo.scopeType === 'categories' && (
                  <div className="max-h-32 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1">
                    {data.categories.map((cat) => {
                      const checked = (editingPromo.categoryIds || []).includes(cat.id);
                      return (
                        <label key={cat.id} className="flex items-center gap-2 bg-white px-2 py-1 rounded border border-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              const prev = editingPromo.categoryIds || [];
                              setEditingPromo({
                                ...editingPromo,
                                categoryIds: checked ? prev.filter((i) => i !== cat.id) : [...prev, cat.id],
                              });
                            }}
                          />
                          <span className="truncate">{cat.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Visual Badge, Logo & Storefront Display Zones */}
              <div className="p-3 border border-slate-200 rounded space-y-3">
                <div className="font-semibold text-slate-800">Affichage vitrine, texte, logo et couleurs</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-slate-600 mb-1">Texte du badge promo</label>
                    <input
                      type="text"
                      value={editingPromo.badgeText || ''}
                      onChange={(e) => setEditingPromo({ ...editingPromo, badgeText: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                    />
                  </div>
                  <div className="flex items-end gap-2">
                    <div>
                      <label className="block text-slate-600 mb-1">Fond</label>
                      <input
                        type="color"
                        value={editingPromo.badgeBgColor || '#DC2626'}
                        onChange={(e) => setEditingPromo({ ...editingPromo, badgeBgColor: e.target.value })}
                        className="h-8 w-12 border border-slate-300 rounded cursor-pointer"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-600 mb-1">Texte</label>
                      <input
                        type="color"
                        value={editingPromo.badgeTextColor || '#FFFFFF'}
                        onChange={(e) => setEditingPromo({ ...editingPromo, badgeTextColor: e.target.value })}
                        className="h-8 w-12 border border-slate-300 rounded cursor-pointer"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Logo promo (optionnel)</label>
                    <label className="px-2.5 py-1.5 border border-slate-300 rounded bg-slate-50 hover:bg-slate-100 cursor-pointer inline-flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      Charger un logo
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleLogoUpload(e.target.files?.[0] || null)}
                      />
                    </label>
                  </div>
                </div>

                <div className="flex flex-wrap gap-4">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editingPromo.showLogo)}
                      onChange={(e) => setEditingPromo({ ...editingPromo, showLogo: e.target.checked })}
                    />
                    Afficher le logo promo
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingPromo.showBeforeAfterPrice ?? true}
                      onChange={(e) => setEditingPromo({ ...editingPromo, showBeforeAfterPrice: e.target.checked })}
                    />
                    Afficher prix avant / après (site & facture PDF)
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingPromo.showEndDate ?? true}
                      onChange={(e) => setEditingPromo({ ...editingPromo, showEndDate: e.target.checked })}
                    />
                    Afficher la date de fin
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingPromo.isActive ?? true}
                      onChange={(e) => setEditingPromo({ ...editingPromo, isActive: e.target.checked })}
                    />
                    Promotion active
                  </label>
                </div>

                <div>
                  <label className="block text-slate-600 mb-1.5">Zones d’affichage côté site vitrine :</label>
                  <div className="flex flex-wrap gap-2">
                    {DISPLAY_ZONE_OPTIONS.map((z) => {
                      const active = (editingPromo.displayZones || []).includes(z.key);
                      return (
                        <button
                          key={z.key}
                          type="button"
                          onClick={() => {
                            const prev = editingPromo.displayZones || [];
                            setEditingPromo({
                              ...editingPromo,
                              displayZones: active ? prev.filter((k) => k !== z.key) : [...prev, z.key],
                            });
                          }}
                          className={`px-2.5 py-1 rounded border text-xs font-medium ${
                            active
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white text-slate-700 border-slate-300'
                          }`}
                        >
                          {z.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingPromo(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={savingPromo}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded disabled:opacity-50"
              >
                {savingPromo ? 'Enregistrement...' : 'Enregistrer la promotion'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
