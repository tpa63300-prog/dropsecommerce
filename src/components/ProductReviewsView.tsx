import React, { useMemo, useState } from 'react';
import {
  Star,
  CheckCircle2,
  XCircle,
  Clock,
  Trash2,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  ShieldCheck,
  LayoutTemplate,
  Send,
  X,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
} from 'lucide-react';
import type { BootstrapData, ProductReview } from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { apiFetch } from '../lib/api.ts';

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
}

const STATUS_META: Record<
  ProductReview['status'],
  { label: string; badgeClass: string }
> = {
  pending: {
    label: 'En attente',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  approved: {
    label: 'Approuvé',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  rejected: {
    label: 'Rejeté',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
};

export function ProductReviewsView({
  data,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
}: Props) {
  const reviews = data.productReviews || [];

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [ratingFilter, setRatingFilter] = useState<'all' | '5' | '4' | '3' | '2' | '1'>('all');
  const [productFilter, setProductFilter] = useState<string>('all');
  const [footerOnly, setFooterOnly] = useState(false);
  const [sortField, setSortField] = useState<'date' | 'rating' | 'author' | 'status'>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Inline merchant reply editor
  const [replyingId, setReplyingId] = useState<number | null>(null);
  const [replyDraft, setReplyDraft] = useState('');

  // Manual admin review modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    productId: data.products[0]?.id ? String(data.products[0].id) : '',
    authorName: '',
    authorEmail: '',
    rating: 5,
    title: '',
    comment: '',
    verifiedPurchase: true,
    status: 'approved' as ProductReview['status'],
    showInFooter: false,
    adminReply: '',
  });

  const stats = useMemo(() => {
    const total = reviews.length;
    const pending = reviews.filter((r) => r.status === 'pending').length;
    const approved = reviews.filter((r) => r.status === 'approved').length;
    const footerCount = reviews.filter((r) => r.status === 'approved' && r.showInFooter).length;
    const avg =
      approved > 0
        ? Math.round(
            (reviews.filter((r) => r.status === 'approved').reduce((acc, r) => acc + r.rating, 0) /
              approved) *
              10
          ) / 10
        : 0;
    return { total, pending, approved, footerCount, avg };
  }, [reviews]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reviews.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (ratingFilter !== 'all' && r.rating !== Number(ratingFilter)) return false;
      if (productFilter !== 'all' && String(r.productId) !== productFilter) return false;
      if (footerOnly && !r.showInFooter) return false;
      if (q) {
        const hay = `${r.productName || ''} ${r.productSku || ''} ${r.authorName} ${r.authorEmail} ${r.title} ${r.comment}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => {
      const f = sortDir === 'asc' ? 1 : -1;
      if (sortField === 'rating') return (a.rating - b.rating) * f;
      if (sortField === 'author') return a.authorName.localeCompare(b.authorName, 'fr') * f;
      if (sortField === 'status') return a.status.localeCompare(b.status, 'fr') * f;
      return (new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()) * f;
    });
  }, [reviews, search, statusFilter, ratingFilter, productFilter, footerOnly, sortField, sortDir]);

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((r) => selectedIds.includes(r.id));

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filtered.map((r) => r.id));
    }
  };

  const updateReview = async (
    id: number,
    patch: Partial<{
      status: ProductReview['status'];
      showInFooter: boolean;
      adminReply: string;
      verifiedPurchase: boolean;
    }>,
    successMsg: string
  ) => {
    setBusyId(id);
    try {
      await apiFetch(`/api/reviews/${id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      await onRefresh();
      onToast(successMsg, 'success');
    } catch (err: any) {
      onToast(err.message || 'Impossible de modifier cette évaluation.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const runBulkAction = async (
    action: 'approve' | 'reject' | 'pending' | 'show_footer' | 'hide_footer' | 'delete'
  ) => {
    if (selectedIds.length === 0) return;

    if (action === 'delete') {
      requestDelete({
        title: `Supprimer ${selectedIds.length} évaluation(s) ?`,
        itemName: `${selectedIds.length} évaluation(s) sélectionnée(s)`,
        description:
          'Les évaluations sélectionnées seront définitivement supprimées de la base de données et de la boutique.',
        canDelete,
        onConfirm: async () => {
          await apiFetch('/api/reviews/bulk', {
            method: 'POST',
            body: JSON.stringify({ ids: selectedIds, action: 'delete' }),
          });
          setSelectedIds([]);
          await onRefresh();
          onToast(`${selectedIds.length} évaluation(s) supprimée(s).`, 'success');
        },
      });
      return;
    }

    setBulkBusy(true);
    try {
      await apiFetch('/api/reviews/bulk', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedIds, action }),
      });
      setSelectedIds([]);
      await onRefresh();
      const labels: Record<string, string> = {
        approve: 'Évaluations approuvées.',
        reject: 'Évaluations rejetées.',
        pending: 'Évaluations remises en attente.',
        show_footer: 'Évaluations approuvées et affichées en pied de page.',
        hide_footer: 'Évaluations retirées du pied de page.',
      };
      onToast(labels[action] || 'Action groupée effectuée.', 'success');
    } catch (err: any) {
      onToast(err.message || 'Erreur lors de l’action groupée.', 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleCreateReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.productId || !form.authorName.trim() || form.comment.trim().length < 5) {
      onToast('Veuillez choisir un produit, indiquer un auteur et saisir un commentaire (5 car. min.).', 'error');
      return;
    }
    setCreating(true);
    try {
      await apiFetch('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({
          productId: Number(form.productId),
          authorName: form.authorName.trim(),
          authorEmail: form.authorEmail.trim(),
          rating: form.rating,
          title: form.title.trim(),
          comment: form.comment.trim(),
          verifiedPurchase: form.verifiedPurchase,
          status: form.status,
          showInFooter: form.showInFooter,
          adminReply: form.adminReply.trim(),
        }),
      });
      setShowCreateModal(false);
      setForm({
        productId: data.products[0]?.id ? String(data.products[0].id) : '',
        authorName: '',
        authorEmail: '',
        rating: 5,
        title: '',
        comment: '',
        verifiedPurchase: true,
        status: 'approved',
        showInFooter: false,
        adminReply: '',
      });
      await onRefresh();
      onToast('Évaluation produit ajoutée avec succès.', 'success');
    } catch (err: any) {
      onToast(err.message || 'Erreur création évaluation.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const renderStars = (rating: number) => (
    <div className="inline-flex items-center gap-0.5" aria-label={`${rating} sur 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`w-3.5 h-3.5 ${
            n <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
          }`}
        />
      ))}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Header + Add button */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
            Évaluations & Notes de Satisfaction Produits
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Modérez les avis clients (unitaire ou en masse), répondez aux acheteurs et choisissez les meilleurs avis à
            mettre en avant dans le pied de page de la boutique.
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="px-3.5 py-2 rounded-md bg-[#1D4ED8] hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Ajouter un avis manuel
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3">
          <div className="text-[11px] text-slate-500 font-medium">Total évaluations</div>
          <div className="text-xl font-bold font-mono text-slate-900 mt-0.5">{stats.total}</div>
        </div>
        <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3">
          <div className="text-[11px] text-amber-800 font-medium">En attente modération</div>
          <div className="text-xl font-bold font-mono text-amber-900 mt-0.5">{stats.pending}</div>
        </div>
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-3">
          <div className="text-[11px] text-emerald-800 font-medium">Publiés (approuvés)</div>
          <div className="text-xl font-bold font-mono text-emerald-900 mt-0.5">{stats.approved}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3">
          <div className="text-[11px] text-slate-500 font-medium">Note moyenne globale</div>
          <div className="text-xl font-bold font-mono text-slate-900 mt-0.5 flex items-center gap-1.5">
            <span>{stats.avg > 0 ? stats.avg.toFixed(1) : '—'}</span>
            <span className="text-xs font-normal text-slate-400">/ 5</span>
            <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
          </div>
        </div>
        <div className="bg-indigo-50/70 border border-indigo-200 rounded-lg p-3">
          <div className="text-[11px] text-indigo-800 font-medium">Mis en avant (Footer)</div>
          <div className="text-xl font-bold font-mono text-indigo-900 mt-0.5">{stats.footerCount}</div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher produit, auteur, titre, texte..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
        >
          <option value="all">Tous les statuts</option>
          <option value="pending">En attente ({stats.pending})</option>
          <option value="approved">Approuvés ({stats.approved})</option>
          <option value="rejected">Rejetés</option>
        </select>

        <select
          value={ratingFilter}
          onChange={(e) => setRatingFilter(e.target.value as any)}
          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
        >
          <option value="all">Toutes les notes</option>
          <option value="5">5 étoiles</option>
          <option value="4">4 étoiles</option>
          <option value="3">3 étoiles</option>
          <option value="2">2 étoiles</option>
          <option value="1">1 étoile</option>
        </select>

        <select
          value={productFilter}
          onChange={(e) => setProductFilter(e.target.value)}
          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white max-w-[220px]"
        >
          <option value="all">Tous les produits</option>
          {data.products.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {p.name} ({p.sku})
            </option>
          ))}
        </select>

        <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 font-medium px-2 py-1 rounded border border-slate-200 bg-slate-50 cursor-pointer">
          <input
            type="checkbox"
            checked={footerOnly}
            onChange={(e) => setFooterOnly(e.target.checked)}
            className="rounded border-slate-300"
          />
          <span>Pied de page uniquement</span>
        </label>

        <div className="inline-flex items-center gap-1 ml-auto">
          {([
            { key: 'date', label: 'Date' },
            { key: 'rating', label: 'Note' },
            { key: 'author', label: 'Auteur' },
            { key: 'status', label: 'Statut' },
          ] as const).map((opt) => {
            const active = sortField === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  if (active) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                  else {
                    setSortField(opt.key);
                    setSortDir(opt.key === 'date' || opt.key === 'rating' ? 'desc' : 'asc');
                  }
                }}
                className={`px-2 py-1 text-[11px] font-semibold rounded border inline-flex items-center gap-1 cursor-pointer ${
                  active
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span>{opt.label}</span>
                {active ? (
                  sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                ) : (
                  <ArrowUpDown className="w-3 h-3 opacity-50" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bulk Action Bar */}
      {canWrite && filtered.length > 0 && (
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={allFilteredSelected}
              onChange={toggleSelectAll}
              className="rounded border-slate-300"
            />
            <span>
              Tout sélectionner ({selectedIds.length} / {filtered.length})
            </span>
          </label>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => runBulkAction('approve')}
                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3 h-3" /> Approuver
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => runBulkAction('reject')}
                className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <XCircle className="w-3 h-3" /> Rejeter
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => runBulkAction('show_footer')}
                className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <LayoutTemplate className="w-3 h-3" /> Afficher en pied de page
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => runBulkAction('hide_footer')}
                className="px-2.5 py-1 rounded bg-slate-600 hover:bg-slate-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
              >
                Retirer du pied de page
              </button>
              {canDelete && (
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => runBulkAction('delete')}
                  className="px-2.5 py-1 rounded bg-red-700 hover:bg-red-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3 h-3" /> Supprimer
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Reviews List */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-xs text-slate-500">
          Aucune évaluation client ne correspond aux filtres sélectionnés.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((rev) => {
            const st = STATUS_META[rev.status] || STATUS_META.pending;
            const isSelected = selectedIds.includes(rev.id);
            const isBusy = busyId === rev.id;

            return (
              <div
                key={rev.id}
                className={`bg-white border rounded-lg p-4 transition ${
                  isSelected ? 'border-[#1D4ED8] ring-1 ring-blue-200' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3 flex-1 min-w-[260px]">
                    {canWrite && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(rev.id)}
                        className="mt-1 rounded border-slate-300 cursor-pointer"
                      />
                    )}
                    <div className="space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {renderStars(rev.rating)}
                        <span className="text-xs font-bold font-mono text-slate-800">
                          {rev.rating}/5
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${st.badgeClass}`}
                        >
                          {st.label}
                        </span>
                        {rev.verifiedPurchase && (
                          <span className="px-2 py-0.5 rounded border border-teal-200 bg-teal-50 text-teal-800 text-[10px] font-semibold inline-flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3" /> Achat vérifié
                          </span>
                        )}
                        {rev.showInFooter && (
                          <span className="px-2 py-0.5 rounded border border-indigo-200 bg-indigo-50 text-indigo-800 text-[10px] font-semibold inline-flex items-center gap-1">
                            <Sparkles className="w-3 h-3" /> Affiché en pied de page
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-semibold text-slate-900">
                          {rev.productName || `Produit #${rev.productId}`}
                        </span>
                        {rev.productSku && (
                          <span className="font-mono text-[10px] text-slate-400">
                            ({rev.productSku})
                          </span>
                        )}
                        <span>•</span>
                        <span>
                          Par <strong className="text-slate-800">{rev.authorName}</strong>
                          {rev.authorEmail ? ` (${rev.authorEmail})` : ''}
                        </span>
                        <span>•</span>
                        <span className="text-[11px] text-slate-400">
                          {new Date(rev.createdAt).toLocaleDateString('fr-FR', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                      </div>

                      {rev.title && (
                        <div className="text-sm font-bold text-slate-900">{rev.title}</div>
                      )}
                      <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                        {rev.comment}
                      </p>

                      {rev.adminReply && replyingId !== rev.id && (
                        <div className="mt-2 p-2.5 rounded-md bg-blue-50/70 border border-blue-200 text-xs text-slate-800">
                          <div className="text-[10px] font-bold uppercase tracking-wide text-blue-800 mb-0.5">
                            Réponse de la boutique
                          </div>
                          <p className="whitespace-pre-line">{rev.adminReply}</p>
                        </div>
                      )}

                      {replyingId === rev.id && (
                        <div className="mt-2 p-3 rounded-md bg-slate-50 border border-slate-200 space-y-2">
                          <label className="block text-[11px] font-semibold text-slate-700">
                            Réponse publique de votre équipe (visible sur la fiche produit)
                          </label>
                          <textarea
                            rows={2}
                            value={replyDraft}
                            onChange={(e) => setReplyDraft(e.target.value)}
                            placeholder="Merci pour votre retour ! Nous sommes ravis que ce produit vous donne satisfaction..."
                            className="w-full p-2 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#1D4ED8]"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                await updateReview(
                                  rev.id,
                                  { adminReply: replyDraft },
                                  'Réponse marchande enregistrée.'
                                );
                                setReplyingId(null);
                              }}
                              className="px-3 py-1.5 rounded bg-[#1D4ED8] hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Send className="w-3 h-3" /> Enregistrer la réponse
                            </button>
                            <button
                              type="button"
                              onClick={() => setReplyingId(null)}
                              className="px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs text-slate-600 cursor-pointer"
                            >
                              Annuler
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Per-item moderation actions */}
                  {canWrite && (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {rev.status !== 'approved' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            updateReview(rev.id, { status: 'approved' }, 'Évaluation approuvée et publiée.')
                          }
                          className="px-2.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3 h-3" /> Approuver
                        </button>
                      )}
                      {rev.status !== 'rejected' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            updateReview(
                              rev.id,
                              { status: 'rejected', showInFooter: false },
                              'Évaluation rejetée.'
                            )
                          }
                          className="px-2.5 py-1.5 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-3 h-3" /> Rejeter
                        </button>
                      )}
                      {rev.status !== 'pending' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            updateReview(
                              rev.id,
                              { status: 'pending', showInFooter: false },
                              'Évaluation remise en attente.'
                            )
                          }
                          className="px-2 py-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="Remettre en attente"
                        >
                          <Clock className="w-3 h-3" />
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          updateReview(
                            rev.id,
                            {
                              showInFooter: !rev.showInFooter,
                              status: !rev.showInFooter ? 'approved' : rev.status,
                            },
                            !rev.showInFooter
                              ? 'Évaluation activée dans le pied de page boutique.'
                              : 'Évaluation retirée du pied de page.'
                          )
                        }
                        className={`px-2.5 py-1.5 rounded border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                          rev.showInFooter
                            ? 'bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700'
                            : 'bg-white border-indigo-200 text-indigo-700 hover:bg-indigo-50'
                        }`}
                        title="Afficher ou retirer cet avis du pied de page boutique"
                      >
                        <LayoutTemplate className="w-3 h-3" />
                        <span>{rev.showInFooter ? 'En pied de page' : 'Pied de page'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setReplyingId(replyingId === rev.id ? null : rev.id);
                          setReplyDraft(rev.adminReply || '');
                        }}
                        className="px-2.5 py-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <MessageSquare className="w-3 h-3" /> Répondre
                      </button>

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() =>
                            requestDelete({
                              title: 'Supprimer cette évaluation client ?',
                              itemName: `Avis de ${rev.authorName} (${rev.rating}/5)`,
                              description: `L’avis de ${rev.authorName} (${rev.rating}/5) sur « ${rev.productName || ''} » sera définitivement supprimé.`,
                              canDelete,
                              onConfirm: async () => {
                                await apiFetch(`/api/reviews/${rev.id}`, { method: 'DELETE' });
                                await onRefresh();
                                onToast('Évaluation supprimée.', 'success');
                              },
                            })
                          }
                          className="p-1.5 rounded border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-500 hover:text-rose-700 cursor-pointer"
                          title="Supprimer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Manual Review Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
                Ajouter une évaluation produit (Admin)
              </h4>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateReview} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Produit concerné *</label>
                <select
                  required
                  value={form.productId}
                  onChange={(e) => setForm({ ...form, productId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  {data.products.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nom du client *</label>
                  <input
                    type="text"
                    required
                    value={form.authorName}
                    onChange={(e) => setForm({ ...form, authorName: e.target.value })}
                    placeholder="Ex: Camille D."
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email (optionnel)</label>
                  <input
                    type="email"
                    value={form.authorEmail}
                    onChange={(e) => setForm({ ...form, authorEmail: e.target.value })}
                    placeholder="camille@exemple.fr"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Note attribuée *</label>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setForm({ ...form, rating: n })}
                      className="p-1 cursor-pointer"
                    >
                      <Star
                        className={`w-6 h-6 ${
                          n <= form.rating
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-slate-300 hover:text-amber-300'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="ml-2 font-mono font-bold text-slate-700">{form.rating} / 5</span>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Titre de l’avis</label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Ex: Très bonne qualité et livraison rapide"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Commentaire *</label>
                <textarea
                  required
                  rows={3}
                  value={form.comment}
                  onChange={(e) => setForm({ ...form, comment: e.target.value })}
                  placeholder="Retour d’expérience du client..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Statut initial</label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value as ProductReview['status'] })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="approved">Approuvé (publié immédiatement)</option>
                    <option value="pending">En attente de modération</option>
                    <option value="rejected">Rejeté</option>
                  </select>
                </div>
                <div className="flex flex-col justify-end gap-1.5 pb-1">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.verifiedPurchase}
                      onChange={(e) => setForm({ ...form, verifiedPurchase: e.target.checked })}
                    />
                    <span>Badge « Achat vérifié »</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.showInFooter}
                      onChange={(e) => setForm({ ...form, showInFooter: e.target.checked })}
                    />
                    <span>Mettre en avant en pied de page</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Réponse marchande (optionnel)
                </label>
                <textarea
                  rows={2}
                  value={form.adminReply}
                  onChange={(e) => setForm({ ...form, adminReply: e.target.value })}
                  placeholder="Réponse visible sous l’avis client..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-3.5 py-2 rounded-md border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-md bg-[#1D4ED8] hover:bg-blue-800 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {creating ? 'Enregistrement...' : 'Enregistrer l’évaluation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
