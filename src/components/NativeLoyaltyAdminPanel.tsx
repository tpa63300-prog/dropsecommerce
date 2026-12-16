import React, { useEffect, useState } from 'react';
import {
  Cookie,
  Gift,
  HeartHandshake,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';

interface Props {
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  canWrite: boolean;
  canDelete: boolean;
}

export const NativeLoyaltyAdminPanel: React.FC<Props> = ({ onToast, canWrite, canDelete }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState({
    enabled: true,
    pointsPerEuro: 10,
    pointValueEur: 0.01,
    minRedeemPoints: 100,
    maxRedeemPercentOfCart: 50,
    referralEnabled: true,
    referrerBonusPoints: 500,
    refereeDiscountEur: 5,
    giftCardsEnabled: true,
    giftCardPresets: [25, 50, 100, 150],
    giftCardValidityMonths: 12,
  });
  const [giftCards, setGiftCards] = useState<any[]>([]);
  const [ledger, setLedger] = useState<any[]>([]);
  const [stats, setStats] = useState<any>({});

  // Quick create gift card form
  const [gcAmount, setGcAmount] = useState(50);
  const [gcEmail, setGcEmail] = useState('');
  const [gcName, setGcName] = useState('');

  // Quick adjust points form
  const [adjEmail, setAdjEmail] = useState('');
  const [adjDelta, setAdjDelta] = useState(100);
  const [adjNote, setAdjNote] = useState('Geste commercial fidélité');

  const loadOverview = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/native-loyalty/overview');
      if (res.config) setConfig(res.config);
      setGiftCards(res.giftCards || []);
      setLedger(res.ledger || []);
      setStats(res.stats || {});
    } catch (e: any) {
      onToast(e.message || 'Erreur chargement fidélité.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleSaveConfig = async () => {
    if (!canWrite) return;
    setSaving(true);
    try {
      await apiFetch('/api/native-loyalty/config', {
        method: 'PUT',
        body: JSON.stringify(config),
      });
      onToast('Programme Fidélité, Parrainage & Cartes cadeaux enregistré.', 'success');
      await loadOverview();
    } catch (e: any) {
      onToast(e.message || 'Erreur enregistrement.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateGiftCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    try {
      const card = await apiFetch('/api/native-loyalty/gift-cards', {
        method: 'POST',
        body: JSON.stringify({
          amountEur: Number(gcAmount),
          recipientEmail: gcEmail.trim(),
          recipientName: gcName.trim(),
          validityMonths: config.giftCardValidityMonths,
        }),
      });
      onToast(`Carte cadeau ${card.code} (${card.initialAmountEur} €) créée.`, 'success');
      setGcEmail('');
      setGcName('');
      await loadOverview();
    } catch (e: any) {
      onToast(e.message || 'Erreur création carte cadeau.', 'error');
    }
  };

  const handleDeleteGiftCard = async (id: number) => {
    if (!canDelete) return;
    try {
      await apiFetch(`/api/native-loyalty/gift-cards/${id}`, { method: 'DELETE' });
      onToast('Carte cadeau supprimée.', 'success');
      await loadOverview();
    } catch (e: any) {
      onToast(e.message || 'Erreur suppression.', 'error');
    }
  };

  const handleAdjustPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite || !adjEmail.trim()) return;
    try {
      await apiFetch('/api/native-loyalty/adjust', {
        method: 'POST',
        body: JSON.stringify({ email: adjEmail.trim(), pointsDelta: Number(adjDelta), note: adjNote }),
      });
      onToast(`Points mis à jour pour ${adjEmail}.`, 'success');
      setAdjEmail('');
      await loadOverview();
    } catch (e: any) {
      onToast(e.message || 'Erreur ajustement points.', 'error');
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-xs text-slate-500">Chargement du programme natif Fidélité & Cartes cadeaux...</div>;
  }

  return (
    <div className="space-y-5 text-xs">
      {/* KPI Banner */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-slate-500">Points en circulation</div>
          <div className="text-xl font-extrabold text-slate-900 mt-1">{stats.totalPointsInCirculation || 0} pts</div>
          <div className="text-[11px] text-emerald-700">Valeur : {(stats.pointsLiabilityEur || 0).toFixed(2)} €</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-slate-500">Cartes cadeaux actives</div>
          <div className="text-xl font-extrabold text-slate-900 mt-1">{stats.activeGiftCardsCount || 0}</div>
          <div className="text-[11px] text-amber-700">Solde restant : {(stats.totalGiftCardLiabilityEur || 0).toFixed(2)} €</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-slate-500">Parrainages validés</div>
          <div className="text-xl font-extrabold text-blue-700 mt-1">{stats.referralsValidated || 0}</div>
          <div className="text-[11px] text-slate-500">Filleuls convertis</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
          <div className="text-slate-500 font-semibold flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-blue-600" />
            Moteur 100 % Natif
          </div>
          <button
            type="button"
            onClick={loadOverview}
            className="inline-flex items-center gap-1.5 text-blue-600 font-bold hover:underline cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Actualiser les données
          </button>
        </div>
      </div>

      {/* Config Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <HeartHandshake className="w-4 h-4 text-blue-600" />
              Paramètres Fidélité, Parrainage & e-Cartes Cadeaux (Natif)
            </h3>
            <p className="text-[11px] text-slate-500">
              Intégré directement dans le compte client/invité et au tunnel de commande (remplace le module fidélité externe désactivé).
            </p>
          </div>
          <button
            type="button"
            disabled={saving || !canWrite}
            onClick={handleSaveConfig}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Enregistrement...' : 'Enregistrer les règles'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
          {/* Points */}
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
            <label className="inline-flex items-center gap-2 font-bold text-slate-900 cursor-pointer">
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
                className="rounded border-slate-300 text-blue-600"
              />
              Activer les points fidélité
            </label>
            <div>
              <label className="block text-slate-600 mb-0.5">Points gagnés par euro dépensé</label>
              <input
                type="number"
                min={0}
                value={config.pointsPerEuro}
                onChange={(e) => setConfig({ ...config, pointsPerEuro: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-0.5">Valeur d’un point (€)</label>
              <input
                type="number"
                step="0.001"
                min={0.001}
                value={config.pointValueEur}
                onChange={(e) => setConfig({ ...config, pointValueEur: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-0.5">Seuil minimum d’utilisation (pts)</label>
              <input
                type="number"
                min={0}
                value={config.minRedeemPoints}
                onChange={(e) => setConfig({ ...config, minRedeemPoints: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded"
              />
            </div>
          </div>

          {/* Parrainage */}
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
            <label className="inline-flex items-center gap-2 font-bold text-slate-900 cursor-pointer">
              <input
                type="checkbox"
                checked={config.referralEnabled}
                onChange={(e) => setConfig({ ...config, referralEnabled: e.target.checked })}
                className="rounded border-slate-300 text-blue-600"
              />
              Activer le parrainage client
            </label>
            <div>
              <label className="block text-slate-600 mb-0.5">Remise immédiate filleul (€ TTC)</label>
              <input
                type="number"
                min={0}
                value={config.refereeDiscountEur}
                onChange={(e) => setConfig({ ...config, refereeDiscountEur: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-0.5">Récompense parrain (points crédités)</label>
              <input
                type="number"
                min={0}
                value={config.referrerBonusPoints}
                onChange={(e) => setConfig({ ...config, referrerBonusPoints: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded"
              />
            </div>
            <div className="text-[11px] text-blue-700 pt-1">
              Soit {(config.referrerBonusPoints * config.pointValueEur).toFixed(2)} € offerts au parrain.
            </div>
          </div>

          {/* e-Gift Cards */}
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
            <label className="inline-flex items-center gap-2 font-bold text-slate-900 cursor-pointer">
              <input
                type="checkbox"
                checked={config.giftCardsEnabled}
                onChange={(e) => setConfig({ ...config, giftCardsEnabled: e.target.checked })}
                className="rounded border-slate-300 text-blue-600"
              />
              Activer les e-Cartes Cadeaux
            </label>
            <div>
              <label className="block text-slate-600 mb-0.5">Durée de validité (mois)</label>
              <input
                type="number"
                min={1}
                max={60}
                value={config.giftCardValidityMonths}
                onChange={(e) => setConfig({ ...config, giftCardValidityMonths: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-0.5">Montants pré-remplis (€, séparés par virgule)</label>
              <input
                type="text"
                value={config.giftCardPresets.join(', ')}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    giftCardPresets: e.target.value
                      .split(',')
                      .map((x) => Number(x.trim()))
                      .filter((n) => Number.isFinite(n) && n >= 5),
                  })
                }
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded font-mono"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Gift Cards & Manual Points grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Gift Cards Manager */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Gift className="w-4 h-4 text-amber-600" />
            e-Cartes Cadeaux émises ({giftCards.length})
          </h4>
          {canWrite && (
            <form onSubmit={handleCreateGiftCard} className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-3 bg-slate-50 rounded-lg border border-slate-200">
              <input
                type="number"
                min={5}
                value={gcAmount}
                onChange={(e) => setGcAmount(Number(e.target.value))}
                placeholder="Montant €"
                className="px-2.5 py-1.5 bg-white border border-slate-300 rounded"
              />
              <input
                type="text"
                value={gcName}
                onChange={(e) => setGcName(e.target.value)}
                placeholder="Nom bénéficiaire"
                className="px-2.5 py-1.5 bg-white border border-slate-300 rounded"
              />
              <input
                type="email"
                value={gcEmail}
                onChange={(e) => setGcEmail(e.target.value)}
                placeholder="Email (opt.)"
                className="px-2.5 py-1.5 bg-white border border-slate-300 rounded"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Émettre
              </button>
            </form>
          )}
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
            {giftCards.length === 0 ? (
              <p className="text-slate-500 py-4 text-center">Aucune carte cadeau émise pour le moment.</p>
            ) : (
              giftCards.map((gc) => (
                <div key={gc.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-slate-900">{gc.code}</div>
                    <div className="text-[11px] text-slate-500">
                      {gc.recipientName || gc.recipientEmail || 'Porteur libre'} · Solde{' '}
                      <strong className="text-emerald-700">{Number(gc.remainingBalanceEur).toFixed(2)} €</strong> /{' '}
                      {Number(gc.initialAmountEur).toFixed(2)} €
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        gc.status === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {gc.status}
                    </span>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteGiftCard(gc.id)}
                        className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Manual Loyalty Adjustment & Ledger */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h4 className="text-sm font-bold text-slate-900">Créditer / Débiter des points & Journal</h4>
          {canWrite && (
            <form onSubmit={handleAdjustPoints} className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 bg-slate-50 rounded-lg border border-slate-200">
              <input
                required
                type="email"
                value={adjEmail}
                onChange={(e) => setAdjEmail(e.target.value)}
                placeholder="Email client..."
                className="sm:col-span-5 px-2.5 py-1.5 bg-white border border-slate-300 rounded"
              />
              <input
                required
                type="number"
                value={adjDelta}
                onChange={(e) => setAdjDelta(Number(e.target.value))}
                placeholder="+100 / -50"
                className="sm:col-span-2 px-2.5 py-1.5 bg-white border border-slate-300 rounded font-mono"
              />
              <input
                type="text"
                value={adjNote}
                onChange={(e) => setAdjNote(e.target.value)}
                placeholder="Motif"
                className="sm:col-span-3 px-2.5 py-1.5 bg-white border border-slate-300 rounded"
              />
              <button
                type="submit"
                className="sm:col-span-2 px-2 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
              >
                Appliquer
              </button>
            </form>
          )}
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
            {ledger.length === 0 ? (
              <p className="text-slate-500 py-4 text-center">Aucun mouvement de points enregistré.</p>
            ) : (
              ledger.map((row) => (
                <div key={row.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-800">{row.customerEmail}</div>
                    <div className="text-[11px] text-slate-500">{row.note || row.type}</div>
                  </div>
                  <div className={`font-mono font-bold ${row.pointsDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {row.pointsDelta >= 0 ? `+${row.pointsDelta}` : row.pointsDelta} pts
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const NativeCmpAdminSection: React.FC<{
  onToast: (msg: string, type?: 'success' | 'error') => void;
  canWrite: boolean;
}> = ({ onToast, canWrite }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [cmp, setCmp] = useState({
    enabled: true,
    bannerTitle: 'Gestion de vos cookies & confidentialité',
    bannerMessage:
      'Nous utilisons des cookies essentiels au fonctionnement du panier et de votre commande, ainsi que des cookies optionnels de mesure d’audience et de personnalisation marketing.',
    position: 'bottom_bar' as 'bottom_bar' | 'bottom_left' | 'center_modal',
    consentVersion: 'v1.0',
    policyLinkLabel: 'Politique de confidentialité',
    policyCmsSlug: 'politique-de-confidentialite',
    accentColor: '#2563EB',
    ga4MeasurementId: '',
    googleAdsId: '',
    metaPixelId: '',
  });
  const [stats, setStats] = useState({ total: 0, analyticsRatePct: 0, marketingRatePct: 0, preferencesRatePct: 0 });
  const [consents, setConsents] = useState<any[]>([]);

  const loadCmp = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/rgpd/cookie-consents');
      if (res.cmpConfig) setCmp(res.cmpConfig);
      if (res.stats) setStats(res.stats);
      setConsents(res.consents || []);
    } catch {
      // silent fallback
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCmp();
  }, []);

  const handleSave = async () => {
    if (!canWrite) return;
    setSaving(true);
    try {
      await apiFetch('/api/rgpd/cmp-config', {
        method: 'PUT',
        body: JSON.stringify(cmp),
      });
      onToast('Configuration du bandeau cookies RGPD (CMP) enregistrée.', 'success');
      await loadCmp();
    } catch (e: any) {
      onToast(e.message || 'Erreur enregistrement CMP.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Cookie className="w-4 h-4 text-amber-600" />
            Bandeau Cookies RGPD Granulaire (CMP Natif) & Preuves de Consentement
          </h3>
          <p className="text-[11px] text-slate-500">
            Bloque réellement les traceurs statistiques et publicitaires jusqu’à l’accord explicite du visiteur et journalise les preuves horodatées en base.
          </p>
        </div>
        <button
          type="button"
          disabled={saving || !canWrite}
          onClick={handleSave}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold disabled:opacity-50 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Enregistrement...' : 'Enregistrer CMP'}
        </button>
      </div>

      {/* Acceptance stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
          <div className="text-slate-500">Preuves enregistrées</div>
          <div className="text-lg font-extrabold text-slate-900">{stats.total}</div>
        </div>
        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
          <div className="text-slate-500">Acceptation Statistiques</div>
          <div className="text-lg font-extrabold text-emerald-700">{stats.analyticsRatePct} %</div>
        </div>
        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
          <div className="text-slate-500">Acceptation Marketing</div>
          <div className="text-lg font-extrabold text-blue-700">{stats.marketingRatePct} %</div>
        </div>
        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
          <div className="text-slate-500">Acceptation Préférences</div>
          <div className="text-lg font-extrabold text-violet-700">{stats.preferencesRatePct} %</div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <label className="inline-flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={cmp.enabled}
            onChange={(e) => setCmp({ ...cmp, enabled: e.target.checked })}
            className="rounded border-slate-300 text-blue-600"
          />
          Afficher le bandeau RGPD en boutique
        </label>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Position du bandeau</label>
          <select
            value={cmp.position}
            onChange={(e) => setCmp({ ...cmp, position: e.target.value as any })}
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
          >
            <option value="bottom_bar">Barre inférieure pleine largeur</option>
            <option value="bottom_left">Carte flottante bas gauche</option>
            <option value="center_modal">Fenêtre modale centrée</option>
          </select>
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Version du consentement</label>
          <input
            type="text"
            value={cmp.consentVersion}
            onChange={(e) => setCmp({ ...cmp, consentVersion: e.target.value })}
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
            placeholder="v1.0"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Titre du bandeau</label>
          <input
            type="text"
            value={cmp.bannerTitle}
            onChange={(e) => setCmp({ ...cmp, bannerTitle: e.target.value })}
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">ID Google Analytics 4 (conditionné au consentement)</label>
          <input
            type="text"
            value={cmp.ga4MeasurementId}
            onChange={(e) => setCmp({ ...cmp, ga4MeasurementId: e.target.value })}
            placeholder="G-XXXXXXXXXX"
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono"
          />
        </div>
      </div>

      <div>
        <label className="block font-semibold text-slate-700 mb-1">Texte d’information RGPD</label>
        <textarea
          rows={2}
          value={cmp.bannerMessage}
          onChange={(e) => setCmp({ ...cmp, bannerMessage: e.target.value })}
          className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
        />
      </div>

      {consents.length > 0 && (
        <div className="pt-2 border-t border-slate-100">
          <div className="font-bold text-slate-700 mb-2">Dernières preuves de consentement (horodatées)</div>
          <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 text-[11px]">
            {consents.slice(0, 15).map((c) => (
              <div key={c.id} className="py-1.5 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-slate-600">{c.visitorId}</span>
                <div className="flex items-center gap-2">
                  <span className={c.analytics ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                    Stats: {c.analytics ? 'Oui' : 'Non'}
                  </span>
                  <span className={c.marketing ? 'text-blue-700 font-semibold' : 'text-slate-400'}>
                    Pub: {c.marketing ? 'Oui' : 'Non'}
                  </span>
                  <span className="text-slate-400">{new Date(c.updatedAt).toLocaleString('fr-FR')}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
