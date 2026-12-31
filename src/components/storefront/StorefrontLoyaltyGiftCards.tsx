import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Gift,
  HeartHandshake,
  Sparkles,
  Ticket,
  Users,
} from 'lucide-react';
import { formatDateFr } from '../../lib/dateFormat.ts';

export interface LoyaltyAccountData {
  email: string;
  pointsBalance: number;
  euroValue: number;
  referralCode: string;
  referralsCount: number;
  config: {
    enabled: boolean;
    pointsPerEuro: number;
    pointValueEur: number;
    minRedeemPoints: number;
    referralEnabled: boolean;
    referrerBonusPoints: number;
    refereeDiscountEur: number;
    giftCardsEnabled: boolean;
    giftCardPresets: number[];
    giftCardValidityMonths: number;
  };
  ledger: Array<{
    id: number;
    type: string;
    pointsDelta: number;
    euroValue: number;
    orderReference: string;
    note: string;
    createdAt: string;
  }>;
  giftCards: Array<{
    id: number;
    code: string;
    initialAmountEur: number;
    remainingBalanceEur: number;
    recipientName: string;
    recipientEmail: string;
    status: string;
    expiresAt: string | null;
    createdAt: string;
  }>;
}

interface AccountPanelProps {
  email: string;
  accentColor?: string;
  onOpenGiftCardsShop?: () => void;
}

export const StorefrontLoyaltyAccountPanel: React.FC<AccountPanelProps> = ({
  email,
  accentColor = '#2563EB',
  onOpenGiftCardsShop,
}) => {
  const [data, setData] = useState<LoyaltyAccountData | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!email || !email.includes('@')) return;
    setLoading(true);
    fetch(`/api/storefront/loyalty/account?email=${encodeURIComponent(email)}`)
      .then((r) => r.json())
      .then((j) => {
        if (!j.error) setData(j);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [email]);

  const referralUrl =
    data?.referralCode && typeof window !== 'undefined'
      ? `${window.location.origin}/?view=store&ref=${encodeURIComponent(data.referralCode)}`
      : '';

  const copyCode = (text: string) => {
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (loading) {
    return <div className="p-6 text-center text-xs text-slate-500">Chargement de votre cagnotte fidélité...</div>;
  }

  if (!data) {
    return (
      <div className="p-6 text-center text-xs text-slate-500">
        Connectez-vous ou renseignez votre email pour consulter vos points fidélité, votre code de parrainage et vos cartes cadeaux.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 text-white space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>Cagnotte Fidélité</span>
            <Sparkles className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-extrabold">{data.pointsBalance} pts</div>
          <div className="text-xs text-emerald-300 font-semibold">
            Soit {data.euroValue.toFixed(2)} € utilisables au panier
          </div>
          <div className="text-[11px] text-slate-400 pt-1">
            {data.config.pointsPerEuro} pts gagnés par euro dépensé · Seuil d’utilisation : {data.config.minRedeemPoints} pts
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-blue-50 border border-blue-200 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-blue-900">
            <span>Mon Programme Parrainage</span>
            <HeartHandshake className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-[11px] text-blue-800">
            Offrez <strong>{data.config.refereeDiscountEur} €</strong> à vos proches sur leur commande et recevez{' '}
            <strong>{data.config.referrerBonusPoints} pts</strong> ({(data.config.referrerBonusPoints * data.config.pointValueEur).toFixed(2)} €) par filleul !
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 px-2.5 py-1.5 bg-white border border-blue-300 rounded-lg font-mono text-xs font-bold text-blue-900 text-center">
              {data.referralCode}
            </code>
            <button
              type="button"
              onClick={() => copyCode(referralUrl || data.referralCode)}
              style={{ backgroundColor: accentColor }}
              className="px-3 py-1.5 rounded-lg text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copié' : 'Lien'}
            </button>
          </div>
          <div className="text-[11px] text-blue-700 flex items-center gap-1">
            <Users className="w-3.5 h-3.5" />
            {data.referralsCount} filleul{data.referralsCount > 1 ? 's' : ''} validé{data.referralsCount > 1 ? 's' : ''}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-amber-50 border border-amber-200 space-y-2 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs font-bold text-amber-950">
              <span>Mes Cartes Cadeaux</span>
              <Gift className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-extrabold text-amber-900 mt-1">
              {data.giftCards.filter((g) => g.status === 'active' && g.remainingBalanceEur > 0).length} active(s)
            </div>
            <p className="text-[11px] text-amber-800 mt-0.5">
              Utilisables en une ou plusieurs fois lors du paiement de votre panier.
            </p>
          </div>
          {onOpenGiftCardsShop && data.config.giftCardsEnabled && (
            <button
              type="button"
              onClick={onOpenGiftCardsShop}
              className="w-full py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
            >
              Offrir une e-Carte Cadeau →
            </button>
          )}
        </div>
      </div>

      {/* Active Gift Cards list */}
      {data.giftCards.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
          <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <Ticket className="w-4 h-4 text-amber-600" />
            Cartes cadeaux associées à {data.email}
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {data.giftCards.map((gc) => (
              <div key={gc.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                <div>
                  <div className="font-mono font-bold text-xs text-slate-900">{gc.code}</div>
                  <div className="text-[11px] text-slate-500">
                    Solde : <strong className="text-emerald-700">{gc.remainingBalanceEur.toFixed(2)} €</strong> / {gc.initialAmountEur.toFixed(2)} €
                  </div>
                  {gc.expiresAt && (
                    <div className="text-[10px] text-slate-400">
                      Expire le {formatDateFr(gc.expiresAt)}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => copyCode(gc.code)}
                  className="px-2.5 py-1 rounded bg-white border border-slate-300 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer"
                >
                  Copier
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Loyalty Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
        <h4 className="text-xs font-bold text-slate-800">Historique des points fidélité</h4>
        {data.ledger.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">
            Passez votre première commande ou partagez votre code parrainage pour cumuler vos premiers points.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {data.ledger.map((row) => (
              <div key={row.id} className="py-2 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-800">{row.note || row.type}</div>
                  <div className="text-[11px] text-slate-400">
                    {formatDateFr(row.createdAt)} {row.orderReference ? `· ${row.orderReference}` : ''}
                  </div>
                </div>
                <div className={`font-bold font-mono shrink-0 ${row.pointsDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {row.pointsDelta >= 0 ? `+${row.pointsDelta}` : row.pointsDelta} pts
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

interface GiftCardPageProps {
  shopName: string;
  accentColor?: string;
  presets?: number[];
  validityMonths?: number;
  defaultPurchaserEmail?: string;
  defaultPurchaserName?: string;
  onBackHome: () => void;
}

export const StorefrontGiftCardsPage: React.FC<GiftCardPageProps> = ({
  shopName,
  accentColor = '#2563EB',
  presets = [25, 50, 100, 150],
  validityMonths = 12,
  defaultPurchaserEmail = '',
  defaultPurchaserName = '',
  onBackHome,
}) => {
  const [amount, setAmount] = useState<number>(presets[1] || 50);
  const [purchaserName, setPurchaserName] = useState(defaultPurchaserName);
  const [purchaserEmail, setPurchaserEmail] = useState(defaultPurchaserEmail);
  const [recipientName, setRecipientName] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdCard, setCreatedCard] = useState<{ code: string; initialAmountEur: number; expiresAt: string } | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/storefront/gift-cards/purchase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountEur: Number(amount),
          purchaserName,
          purchaserEmail,
          recipientName,
          recipientEmail,
          personalMessage: message,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Erreur lors de la création de la carte cadeau.');
      } else {
        setCreatedCard(json.giftCard);
      }
    } catch {
      setError('Impossible de contacter le serveur.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <button
        type="button"
        onClick={onBackHome}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Retour à la boutique
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Visual Live Preview of the e-Gift Card */}
        <div className="lg:col-span-5 space-y-4">
          <div
            className="rounded-3xl p-6 text-white shadow-xl relative overflow-hidden"
            style={{ background: `linear-gradient(135deg, #0f172a 0%, ${accentColor} 100%)` }}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-widest opacity-85">e-Carte Cadeau</span>
              <Gift className="w-6 h-6 text-amber-300" />
            </div>
            <div className="mt-6 text-4xl font-extrabold tracking-tight">{Number(amount || 0).toFixed(2)} €</div>
            <div className="mt-2 text-sm font-bold opacity-95">{shopName}</div>
            {recipientName && (
              <div className="mt-4 text-xs opacity-90">
                Pour : <strong>{recipientName}</strong>
              </div>
            )}
            {message && (
              <p className="mt-2 text-xs italic opacity-85 line-clamp-3">« {message} »</p>
            )}
            <div className="mt-6 pt-4 border-t border-white/20 flex items-center justify-between text-[11px] opacity-80">
              <span>Valable {validityMonths} mois</span>
              <span>Envoi instantané par email</span>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 space-y-1.5">
            <div className="font-bold text-slate-900">Comment ça fonctionne ?</div>
            <p>• Choisissez le montant et personnalisez votre message.</p>
            <p>• Un code unique sécurisé (GIFT-XXXX-XXXX) est généré immédiatement et envoyé au bénéficiaire.</p>
            <p>• Utilisable sur tout le catalogue en une ou plusieurs commandes.</p>
          </div>
        </div>

        {/* Purchase Form */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
          {createdCard ? (
            <div className="text-center py-6 space-y-4">
              <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <Check className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-extrabold text-slate-900">Votre e-Carte Cadeau est prête !</h2>
              <p className="text-xs text-slate-600">
                Montant : <strong>{createdCard.initialAmountEur.toFixed(2)} €</strong> · Destinataire : <strong>{recipientEmail}</strong>
              </p>
              <div className="inline-block px-6 py-3 bg-blue-50 border-2 border-dashed border-blue-500 rounded-xl font-mono text-xl font-extrabold text-blue-900">
                {createdCard.code}
              </div>
              <p className="text-[11px] text-slate-500">
                Ce code est utilisable immédiatement au moment du paiement dans le panier.
              </p>
              <button
                type="button"
                onClick={() => setCreatedCard(null)}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                Créer une autre carte cadeau
              </button>
            </div>
          ) : (
            <form onSubmit={handleCreate} className="space-y-4 text-xs">
              <h1 className="text-lg font-extrabold text-slate-900">Offrir une e-Carte Cadeau</h1>
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Montant de la carte (€)</label>
                <div className="flex flex-wrap gap-2 mb-2">
                  {presets.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setAmount(val)}
                      className={`px-3.5 py-2 rounded-lg border font-bold cursor-pointer ${
                        amount === val
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {val} €
                    </button>
                  ))}
                  <input
                    type="number"
                    min={10}
                    max={1000}
                    value={amount}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    className="w-24 px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold"
                    placeholder="Autre"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nom du destinataire *</label>
                  <input
                    required
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Camille Martin"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email du destinataire *</label>
                  <input
                    required
                    type="email"
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                    placeholder="camille@exemple.fr"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Votre nom (offert par) *</label>
                  <input
                    required
                    type="text"
                    value={purchaserName}
                    onChange={(e) => setPurchaserName(e.target.value)}
                    placeholder="Votre prénom & nom"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Votre email *</label>
                  <input
                    required
                    type="email"
                    value={purchaserEmail}
                    onChange={(e) => setPurchaserEmail(e.target.value)}
                    placeholder="vous@exemple.fr"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Message personnel (optionnel)</label>
                <textarea
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Joyeux anniversaire ! Fais-toi plaisir sur la boutique..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                style={{ backgroundColor: accentColor }}
                className="w-full py-3 rounded-xl text-white text-sm font-extrabold hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Génération en cours...' : `Générer & envoyer la e-Carte Cadeau (${Number(amount || 0).toFixed(2)} €)`}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
