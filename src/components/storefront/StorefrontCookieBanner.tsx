import React, { useEffect, useState } from 'react';
import { Check, Cookie, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';

export interface CookieConsentChoice {
  visitorId: string;
  essential: true;
  analytics: boolean;
  marketing: boolean;
  preferences: boolean;
  consentVersion: string;
  updatedAt: string;
}

export interface CmpBannerConfig {
  enabled?: boolean;
  bannerTitle?: string;
  bannerMessage?: string;
  position?: 'bottom_bar' | 'bottom_left' | 'center_modal';
  consentVersion?: string;
  policyLinkLabel?: string;
  policyCmsSlug?: string;
  accentColor?: string;
  ga4MeasurementId?: string;
  googleAdsId?: string;
  metaPixelId?: string;
}

const STORAGE_KEY = 'nc_cookie_consent_v1';

function getOrCreateVisitorId(): string {
  try {
    const existing = localStorage.getItem('nc_cmp_visitor_id');
    if (existing && existing.length >= 8) return existing;
    const id = `vis_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem('nc_cmp_visitor_id', id);
    return id;
  } catch {
    return `vis_${Date.now().toString(36)}`;
  }
}

export function getStoredCookieConsent(): CookieConsentChoice | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.essential === true) {
      return parsed as CookieConsentChoice;
    }
    return null;
  } catch {
    return null;
  }
}

export function hasCookieConsent(category: 'analytics' | 'marketing' | 'preferences'): boolean {
  const c = getStoredCookieConsent();
  if (!c) return false;
  return Boolean(c[category]);
}

interface Props {
  config?: CmpBannerConfig | null;
  forceOpen?: boolean;
  onCloseForceOpen?: () => void;
  onOpenPolicyPage?: (slug: string) => void;
  onConsentChange?: (choice: CookieConsentChoice) => void;
}

export const StorefrontCookieBanner: React.FC<Props> = ({
  config,
  forceOpen = false,
  onCloseForceOpen,
  onOpenPolicyPage,
  onConsentChange,
}) => {
  const enabled = config?.enabled !== false;
  const version = config?.consentVersion || 'v1.0';
  const accent = config?.accentColor || '#2563EB';

  const [savedChoice, setSavedChoice] = useState<CookieConsentChoice | null>(() => getStoredCookieConsent());
  const [showCustomize, setShowCustomize] = useState(false);
  const [analytics, setAnalytics] = useState<boolean>(savedChoice?.analytics ?? false);
  const [marketing, setMarketing] = useState<boolean>(savedChoice?.marketing ?? false);
  const [preferences, setPreferences] = useState<boolean>(savedChoice?.preferences ?? true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (forceOpen) {
      const current = getStoredCookieConsent();
      setAnalytics(current?.analytics ?? false);
      setMarketing(current?.marketing ?? false);
      setPreferences(current?.preferences ?? true);
      setShowCustomize(true);
    }
  }, [forceOpen]);

  // Inject optional GA4 / Google Ads / Meta scripts ONLY when explicitly accepted
  useEffect(() => {
    if (!savedChoice) return;
    if (savedChoice.analytics && config?.ga4MeasurementId && /^G-[A-Z0-9]+$/i.test(config.ga4MeasurementId.trim())) {
      const id = config.ga4MeasurementId.trim();
      if (!document.getElementById(`cmp-ga4-${id}`)) {
        const s = document.createElement('script');
        s.id = `cmp-ga4-${id}`;
        s.async = true;
        s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
        document.head.appendChild(s);
      }
    }
  }, [savedChoice, config?.ga4MeasurementId]);

  const needsPrompt = enabled && (!savedChoice || savedChoice.consentVersion !== version);
  const visible = forceOpen || needsPrompt;

  if (!visible) return null;

  const persistChoice = async (next: { analytics: boolean; marketing: boolean; preferences: boolean }) => {
    setSaving(true);
    const visitorId = savedChoice?.visitorId || getOrCreateVisitorId();
    const record: CookieConsentChoice = {
      visitorId,
      essential: true,
      analytics: next.analytics,
      marketing: next.marketing,
      preferences: next.preferences,
      consentVersion: version,
      updatedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
    } catch {
      // ignore storage quota errors
    }
    setSavedChoice(record);
    setShowCustomize(false);
    onCloseForceOpen?.();
    onConsentChange?.(record);

    // Enregistrement de la preuve horodatée RGPD en base PostgreSQL
    fetch('/api/storefront/cookie-consent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        visitorId: record.visitorId,
        analytics: record.analytics,
        marketing: record.marketing,
        preferences: record.preferences,
        consentVersion: record.consentVersion,
      }),
    }).catch(() => undefined);
    setSaving(false);
  };

  if (showCustomize || config?.position === 'center_modal') {
    return (
      <div className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full overflow-hidden">
          <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Cookie className="w-5 h-5 text-amber-400" />
              <div>
                <h3 className="text-sm font-bold">{config?.bannerTitle || 'Gestion de vos cookies & confidentialité'}</h3>
                <p className="text-[11px] text-slate-300">Conformité RGPD / CNIL — Choix granulaire par finalité</p>
              </div>
            </div>
            {savedChoice && (
              <button
                type="button"
                onClick={() => {
                  setShowCustomize(false);
                  onCloseForceOpen?.();
                }}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 cursor-pointer"
                aria-label="Fermer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="p-5 space-y-3.5 max-h-[65vh] overflow-y-auto text-xs">
            <p className="text-slate-600 leading-relaxed">
              {config?.bannerMessage ||
                'Choisissez librement les catégories de traceurs que vous autorisez. Aucun traceur publicitaire ou statistique n’est déposé avant votre accord.'}
            </p>

            {/* 1. Essentiels */}
            <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/60 flex items-start justify-between gap-3">
              <div>
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  Cookies strictement nécessaires
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Indispensables au panier, à la connexion compte client, à la sécurité anti-fraude et au paiement. Toujours actifs.
                </p>
              </div>
              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px] shrink-0">
                Toujours actif
              </span>
            </div>

            {/* 2. Statistiques */}
            <label className="p-3.5 rounded-xl border border-slate-200 hover:border-slate-300 flex items-start justify-between gap-3 cursor-pointer">
              <div>
                <div className="font-bold text-slate-900">Mesure d’audience & Statistiques</div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Nous aide à comprendre quelles pages et produits sont les plus consultés afin d’améliorer la rapidité et l’ergonomie.
                </p>
              </div>
              <input
                type="checkbox"
                checked={analytics}
                onChange={(e) => setAnalytics(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 shrink-0"
              />
            </label>

            {/* 3. Marketing */}
            <label className="p-3.5 rounded-xl border border-slate-200 hover:border-slate-300 flex items-start justify-between gap-3 cursor-pointer">
              <div>
                <div className="font-bold text-slate-900">Marketing & Publicité (Google Ads, Meta)</div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Permet de mesurer l’efficacité de nos campagnes et de vous proposer des offres pertinentes.
                </p>
              </div>
              <input
                type="checkbox"
                checked={marketing}
                onChange={(e) => setMarketing(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 shrink-0"
              />
            </label>

            {/* 4. Préférences */}
            <label className="p-3.5 rounded-xl border border-slate-200 hover:border-slate-300 flex items-start justify-between gap-3 cursor-pointer">
              <div>
                <div className="font-bold text-slate-900">Préférences & Confort de navigation</div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Mémorise votre devise, votre langue, vos favoris et votre comparateur produit d’une visite à l’autre.
                </p>
              </div>
              <input
                type="checkbox"
                checked={preferences}
                onChange={(e) => setPreferences(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 shrink-0"
              />
            </label>

            {config?.policyCmsSlug && onOpenPolicyPage && (
              <button
                type="button"
                onClick={() => {
                  setShowCustomize(false);
                  onCloseForceOpen?.();
                  onOpenPolicyPage(config.policyCmsSlug!);
                }}
                className="text-[11px] text-blue-600 hover:underline font-medium cursor-pointer"
              >
                Consulter notre {config.policyLinkLabel || 'Politique de confidentialité'} →
              </button>
            )}
          </div>

          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => persistChoice({ analytics: false, marketing: false, preferences: false })}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Tout refuser
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => persistChoice({ analytics, marketing, preferences })}
                className="px-3.5 py-2 rounded-lg border border-slate-900 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                Enregistrer mes choix
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => persistChoice({ analytics: true, marketing: true, preferences: true })}
                style={{ backgroundColor: accent }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-xs font-bold hover:opacity-95 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Tout accepter
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Bottom compact GDPR bar (CNIL compliant: equal prominence for Accept & Refuse)
  return (
    <div
      className={`fixed z-[65] ${
        config?.position === 'bottom_left'
          ? 'bottom-4 left-4 max-w-md'
          : 'bottom-0 inset-x-0'
      }`}
    >
      <div
        className={`bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-2xl ${
          config?.position === 'bottom_left' ? 'rounded-2xl border p-4' : 'px-4 sm:px-6 py-4'
        }`}
      >
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 mt-0.5">
              <Cookie className="w-5 h-5" />
            </div>
            <div className="text-xs">
              <div className="font-bold text-slate-900 text-sm">
                {config?.bannerTitle || 'Nous respectons votre vie privée'}
              </div>
              <p className="text-slate-600 mt-0.5 leading-relaxed max-w-3xl">
                {config?.bannerMessage ||
                  'Nous utilisons des cookies essentiels au fonctionnement du site ainsi que des cookies optionnels de statistiques et marketing. Vous pouvez accepter, refuser ou personnaliser vos choix à tout moment.'}
                {config?.policyCmsSlug && onOpenPolicyPage && (
                  <>
                    {' '}
                    <button
                      type="button"
                      onClick={() => onOpenPolicyPage(config.policyCmsSlug!)}
                      className="text-blue-600 hover:underline font-semibold cursor-pointer"
                    >
                      {config.policyLinkLabel || 'En savoir plus'}
                    </button>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowCustomize(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Personnaliser
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => persistChoice({ analytics: false, marketing: false, preferences: false })}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 cursor-pointer"
            >
              Continuer sans accepter
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => persistChoice({ analytics: true, marketing: true, preferences: true })}
              style={{ backgroundColor: accent }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-xs font-bold shadow-sm hover:opacity-95 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Tout accepter
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
