import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Package,
  Search,
  Truck,
} from 'lucide-react';
import { formatDateFr, formatDateTimeFr } from '../../lib/dateFormat.ts';

interface TrackingResult {
  reference: string;
  createdAt: string;
  updatedAt: string;
  statusName: string;
  statusColor: string;
  statusTextColor: string;
  carrierName: string;
  carrierDelayText: string;
  trackingNumber: string;
  trackingUrl: string;
  destinationCity: string;
  recipientInitials: string;
  itemCount: number;
  items: Array<{ productName: string; variantLabel: string; quantity: number }>;
  currentStepIndex: number;
  steps: Array<{ key: string; label: string; completed: boolean }>;
  timeline: Array<{ statusName: string; comment: string; createdAt: string }>;
}

interface Props {
  initialQuery?: string;
  initialEmail?: string;
  accentColor?: string;
  onBackHome: () => void;
  onOpenContact?: () => void;
}

export const StorefrontTrackingPage: React.FC<Props> = ({
  initialQuery = '',
  initialEmail = '',
  accentColor = '#2563EB',
  onBackHome,
  onOpenContact,
}) => {
  const [mode, setMode] = useState<'order' | 'tracking'>(
    initialQuery && !initialEmail ? 'tracking' : 'order'
  );
  const [orderRef, setOrderRef] = useState(initialQuery && initialEmail ? initialQuery : '');
  const [email, setEmail] = useState(initialEmail);
  const [trackingNumber, setTrackingNumber] = useState(initialQuery && !initialEmail ? initialQuery : '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<TrackingResult | null>(null);

  const performLookup = async (params: URLSearchParams) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/storefront/tracking?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setResult(null);
        setError(json.error || 'Suivi introuvable.');
      } else {
        setResult(json);
      }
    } catch {
      setError('Impossible de contacter le service de suivi pour le moment.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery) {
      const params = new URLSearchParams();
      if (initialEmail) {
        params.set('ref', initialQuery);
        params.set('email', initialEmail);
      } else {
        params.set('trackingNumber', initialQuery);
      }
      performLookup(params);
    }
  }, [initialQuery, initialEmail]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (mode === 'tracking') {
      if (!trackingNumber.trim()) {
        setError('Veuillez saisir votre numéro de suivi transporteur.');
        return;
      }
      params.set('trackingNumber', trackingNumber.trim());
    } else {
      if (!orderRef.trim() || !email.trim()) {
        setError('Veuillez renseigner votre numéro de commande et votre email.');
        return;
      }
      params.set('ref', orderRef.trim());
      params.set('email', email.trim());
    }
    performLookup(params);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <button
        type="button"
        onClick={onBackHome}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Retour à la boutique
      </button>

      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex items-start gap-3">
          <div
            className="w-11 h-11 rounded-xl flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: accentColor }}
          >
            <Truck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
              Suivi de colis en temps réel
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Suivez l’avancement de votre commande et l’acheminement de votre colis à tout moment, même sans compte client.
            </p>
          </div>
        </div>

        {/* Toggle search mode */}
        <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200 text-xs">
          <button
            type="button"
            onClick={() => setMode('order')}
            className={`px-3.5 py-1.5 rounded-md font-semibold cursor-pointer ${
              mode === 'order' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Par n° de commande + email
          </button>
          <button
            type="button"
            onClick={() => setMode('tracking')}
            className={`px-3.5 py-1.5 rounded-md font-semibold cursor-pointer ${
              mode === 'tracking' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Par numéro de suivi colis
          </button>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          {mode === 'order' ? (
            <>
              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Référence de commande
                </label>
                <input
                  type="text"
                  value={orderRef}
                  onChange={(e) => setOrderRef(e.target.value)}
                  placeholder="Ex : CDE-2026-0001"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email utilisé lors de la commande
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="vous@exemple.fr"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </>
          ) : (
            <div className="sm:col-span-10">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Numéro de suivi transporteur
              </label>
              <input
                type="text"
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                placeholder="Ex : 6A12345678901, 1Z999AA10123456784..."
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          )}
          <div className="sm:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={loading}
              style={{ backgroundColor: accentColor }}
              className="w-full py-2.5 px-4 rounded-lg text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              <Search className="w-4 h-4" />
              {loading ? '...' : 'Suivre'}
            </button>
          </div>
        </form>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {result && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
          {/* Summary header */}
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <div className="text-xs text-slate-500">Commande</div>
              <div className="text-lg font-extrabold text-slate-900 font-mono">{result.reference}</div>
              <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  Commandée le {formatDateFr(result.createdAt)}
                </span>
                {result.destinationCity && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    Destination : {result.destinationCity}
                  </span>
                )}
              </div>
            </div>
            <div className="flex flex-col items-end gap-2">
              <span
                className="px-3 py-1 rounded-full text-xs font-bold"
                style={{ backgroundColor: result.statusColor, color: result.statusTextColor }}
              >
                {result.statusName}
              </span>
              {result.trackingNumber && result.trackingUrl && (
                <a
                  href={result.trackingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                >
                  Suivre sur {result.carrierName}
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>

          {/* 5-step visual progress bar */}
          <div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {result.steps.map((st, idx) => {
                const isCurrent = idx === result.currentStepIndex;
                return (
                  <div
                    key={st.key}
                    className={`p-3 rounded-xl border text-center transition ${
                      st.completed
                        ? 'border-emerald-200 bg-emerald-50/70'
                        : 'border-slate-200 bg-slate-50 opacity-65'
                    } ${isCurrent ? 'ring-2 ring-blue-500/40' : ''}`}
                  >
                    <div
                      className={`w-7 h-7 mx-auto rounded-full flex items-center justify-center text-xs font-bold mb-1.5 ${
                        st.completed ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      {st.completed ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                    </div>
                    <div className="text-[11px] font-bold text-slate-800 leading-tight">{st.label}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Carrier & Items */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-blue-600" />
                Informations transporteur
              </div>
              <div className="text-slate-600">
                Transporteur : <strong className="text-slate-900">{result.carrierName}</strong>
              </div>
              <div className="text-slate-600">
                Délai indicatif : <strong className="text-slate-900">{result.carrierDelayText}</strong>
              </div>
              <div className="text-slate-600">
                N° de suivi :{' '}
                <strong className="font-mono text-slate-900">
                  {result.trackingNumber || 'En cours d’attribution lors de l’expédition'}
                </strong>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <Package className="w-4 h-4 text-blue-600" />
                Contenu du colis ({result.itemCount} article{result.itemCount > 1 ? 's' : ''})
              </div>
              <ul className="space-y-1 text-slate-700">
                {result.items.map((it, idx) => (
                  <li key={idx} className="flex justify-between gap-2">
                    <span className="truncate">
                      {it.productName} {it.variantLabel ? `(${it.variantLabel})` : ''}
                    </span>
                    <span className="font-bold shrink-0">×{it.quantity}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Timeline history */}
          {result.timeline.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Historique des événements
              </h3>
              <div className="border-l-2 border-slate-200 pl-4 space-y-3">
                {result.timeline.map((ev, i) => (
                  <div key={i} className="relative text-xs">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-600 absolute -left-[21px] top-1" />
                    <div className="font-bold text-slate-900">{ev.statusName}</div>
                    {ev.comment && <div className="text-slate-600 mt-0.5">{ev.comment}</div>}
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {formatDateTimeFr(ev.createdAt, '—', true)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {onOpenContact && (
            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>Un souci avec la livraison de votre colis ? Notre service client vous répond rapidement.</span>
              <button
                type="button"
                onClick={onOpenContact}
                className="font-bold text-blue-600 hover:underline cursor-pointer"
              >
                Contacter le SAV / Demander un retour →
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
