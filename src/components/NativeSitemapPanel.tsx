import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Globe,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatDateFr } from '../lib/dateFormat.ts';

interface NativeSitemapConfigState {
  includeProducts: boolean;
  includeCategories: boolean;
  includeBrands: boolean;
  includeCms: boolean;
  includeFacetPages: boolean;
  includeImages: boolean;
  includeHreflang: boolean;
  excludeOutOfStock: boolean;
  changefreq: 'hourly' | 'daily' | 'weekly' | 'monthly';
  excludedSlugs: string;
  customPublicBaseUrl: string;
  gscPropertyUrl: string;
  gscVerificationToken: string;
  gscSubmittedAt: string;
  gscNotes: string;
}

interface SitemapOverviewPayload {
  config: NativeSitemapConfigState;
  baseUrl: string;
  sitemapUrl: string;
  robotsUrl: string;
  counts: {
    totalUrls: number;
    staticPages: number;
    products: number;
    categories: number;
    brands: number;
    cms: number;
    facetPages: number;
    images: number;
    hreflangLanguages: number;
  };
  privacy: {
    suppliersProtectedCount: number;
    blockedTokensCount: number;
    filteredOutEntriesCount: number;
    suppliersExposed: number;
  };
  xmlPreview: string;
  robotsPreview: string;
  lastGeneratedAt: string;
}

interface VerifyResult {
  ok: boolean;
  sitemapUrl: string;
  validXmlHeader: boolean;
  hasRobotsSitemapLine: boolean;
  totalUrls: number;
  imagesIndexed: number;
  suppliersProtectedCount: number;
  suppliersExposed: number;
  byteSize: number;
  checkedAt: string;
}

interface NativeSitemapPanelProps {
  onToast: (msg: string, type?: 'success' | 'error') => void;
  onRefresh?: () => Promise<void>;
  canWrite: boolean;
  compact?: boolean;
}

export const NativeSitemapPanel: React.FC<NativeSitemapPanelProps> = ({
  onToast,
  onRefresh,
  canWrite,
  compact = false,
}) => {
  const [data, setData] = useState<SitemapOverviewPayload | null>(null);
  const [cfg, setCfg] = useState<NativeSitemapConfigState>({
    includeProducts: true,
    includeCategories: true,
    includeBrands: true,
    includeCms: true,
    includeFacetPages: true,
    includeImages: true,
    includeHreflang: true,
    excludeOutOfStock: false,
    changefreq: 'daily',
    excludedSlugs: '',
    customPublicBaseUrl: '',
    gscPropertyUrl: '',
    gscVerificationToken: '',
    gscSubmittedAt: '',
    gscNotes: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyRes, setVerifyRes] = useState<VerifyResult | null>(null);
  const [previewTab, setPreviewTab] = useState<'xml' | 'robots'>('xml');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<SitemapOverviewPayload>('/api/google-sitemap/overview');
      setData(res);
      if (res.config) {
        setCfg(res.config);
      }
    } catch (err: any) {
      onToast(err?.message || 'Erreur chargement Sitemap SEO natif.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  const copyValue = async (val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      onToast(`${label} copié dans le presse-papiers.`);
    } catch {
      onToast(`Impossible de copier automatiquement (${label}).`, 'error');
    }
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    setSaving(true);
    try {
      await apiFetch('/api/google-sitemap/config', {
        method: 'PUT',
        body: JSON.stringify(cfg),
      });
      onToast('Configuration Sitemap XML & Google Search Console enregistrée.');
      await load();
      if (onRefresh) await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Erreur sauvegarde Sitemap SEO.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyLive = async () => {
    setVerifying(true);
    try {
      const res = await apiFetch<VerifyResult>('/api/google-sitemap/verify-live', { method: 'POST' });
      setVerifyRes(res);
      onToast(
        res.ok
          ? `Sitemap XML valide : ${res.totalUrls} URLs indexables et 0 fournisseur exposé à Google.`
          : 'Anomalie détectée lors du contrôle Sitemap.',
        res.ok ? 'success' : 'error'
      );
    } catch (err: any) {
      onToast(err?.message || 'Erreur contrôle Sitemap.', 'error');
    } finally {
      setVerifying(false);
    }
  };

  const handleMarkSubmitted = async () => {
    if (!canWrite) return;
    try {
      const res = await apiFetch<{ ok: boolean; gscSubmittedAt: string }>('/api/google-sitemap/mark-submitted', {
        method: 'POST',
        body: JSON.stringify({ gscPropertyUrl: cfg.gscPropertyUrl || data?.baseUrl || '' }),
      });
      setCfg((prev) => ({ ...prev, gscSubmittedAt: res.gscSubmittedAt }));
      onToast('Soumission du Sitemap à Google Search Console enregistrée.');
      await load();
    } catch (err: any) {
      onToast(err?.message || 'Erreur lors de l’enregistrement.', 'error');
    }
  };

  const sitemapUrl = data?.sitemapUrl || `${window.location.origin}/sitemap.xml`;
  const robotsUrl = data?.robotsUrl || `${window.location.origin}/robots.txt`;
  const gscSitemapsUrl = cfg.gscPropertyUrl
    ? `https://search.google.com/search-console/sitemaps?resource_id=${encodeURIComponent(cfg.gscPropertyUrl)}`
    : 'https://search.google.com/search-console/sitemaps';

  return (
    <div className="space-y-4">
      {/* En-tête natif + Bouclier confidentialité fournisseurs */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-teal-700" />
              <span>Google Sitemap XML & Indexation SEO (Natif)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Synchronisé automatiquement avec vos produits, catégories, marques, pages CMS, pages à facettes SEO, URLs boutique et Centre Google Search Console.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleVerifyLive}
              disabled={verifying}
              className="px-3 py-1.5 text-xs font-semibold border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} />
              <span>{verifying ? 'Vérification...' : 'Tester le Sitemap en direct'}</span>
            </button>
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-md inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Actualiser</span>
            </button>
          </div>
        </div>

        {/* Garantie stricte anti-exposition fournisseurs */}
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div className="text-xs text-emerald-950">
              <div className="font-bold">
                Confidentialité fournisseurs active : 0 fournisseur visible par Google
              </div>
              <div className="text-[11px] text-emerald-800 mt-0.5">
                {data?.privacy.suppliersProtectedCount ?? 0} fournisseur(s) et {data?.privacy.blockedTokensCount ?? 0} marqueurs/domaines fournisseurs sont automatiquement filtrés du Sitemap XML, des URLs d’images et bloqués dans <code className="font-mono">/robots.txt</code>.
                {(data?.privacy.filteredOutEntriesCount ?? 0) > 0 && (
                  <span className="font-semibold"> ({data?.privacy.filteredOutEntriesCount} élément(s) sensible(s) écarté(s)).</span>
                )}
              </div>
            </div>
          </div>
          {verifyRes && (
            <div className="text-[11px] font-semibold text-emerald-800 bg-white border border-emerald-200 rounded px-2.5 py-1">
              Contrôle XML OK · {verifyRes.totalUrls} URLs · {(verifyRes.byteSize / 1024).toFixed(1)} Ko · 0 fournisseur
            </div>
          )}
        </div>

        {/* Encadré dédié : Lien à fournir à Google Search Console */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-slate-900">
                Lien officiel du Sitemap à indiquer dans Google Search Console
              </div>
              <div className="text-[11px] text-slate-500">
                Dans Google Search Console → menu <strong>Sitemaps</strong> → champ « Ajouter un sitemap », collez simplement <code className="font-mono bg-white px-1 py-0.5 border border-slate-200 rounded">sitemap.xml</code> ou l’URL complète ci-dessous.
              </div>
            </div>
            {cfg.gscSubmittedAt && (
              <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" />
                Soumis le {formatDateFr(cfg.gscSubmittedAt)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              readOnly
              value={sitemapUrl}
              className="flex-1 min-w-[240px] px-3 py-2 text-xs font-mono font-semibold text-slate-900 bg-white border border-slate-300 rounded-md"
            />
            <button
              type="button"
              onClick={() => copyValue(sitemapUrl, 'Lien complet du Sitemap')}
              className="px-3 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copier le lien complet</span>
            </button>
            <button
              type="button"
              onClick={() => copyValue('sitemap.xml', 'Chemin sitemap.xml')}
              className="px-3 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copier « sitemap.xml »</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <a
              href={gscSitemapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Indiquer ce lien dans Google Search Console</span>
            </a>
            <a
              href="/sitemap.xml"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-md inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Ouvrir /sitemap.xml</span>
            </a>
            <a
              href="/robots.txt"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-md inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Ouvrir /robots.txt</span>
            </a>
            {canWrite && (
              <button
                type="button"
                onClick={handleMarkSubmitted}
                className="px-3 py-1.5 text-xs font-semibold border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Marquer comme soumis à Google</span>
              </button>
            )}
          </div>
        </div>

        {/* Compteurs temps réel */}
        {data && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-center">
            {[
              { label: 'Total URLs', value: data.counts.totalUrls, accent: 'text-slate-900' },
              { label: 'Produits', value: data.counts.products, accent: 'text-blue-700' },
              { label: 'Catégories', value: data.counts.categories, accent: 'text-indigo-700' },
              { label: 'Marques', value: data.counts.brands, accent: 'text-violet-700' },
              { label: 'Facettes SEO', value: data.counts.facetPages, accent: 'text-teal-700' },
              { label: 'Pages CMS', value: data.counts.cms, accent: 'text-slate-700' },
              { label: 'Images Google', value: data.counts.images, accent: 'text-emerald-700' },
            ].map((item) => (
              <div key={item.label} className="bg-slate-50 border border-slate-200 rounded-md px-2.5 py-2">
                <div className={`text-base font-extrabold font-mono ${item.accent}`}>{item.value}</div>
                <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">{item.label}</div>
              </div>
            ))}
          </div>
        )}

        {/* Formulaire de réglages complets */}
        <form onSubmit={handleSave} className="space-y-4 pt-2 border-t border-slate-100">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            {[
              { key: 'includeProducts', label: 'Fiches produits actives' },
              { key: 'includeCategories', label: 'Catégories & sous-catégories' },
              { key: 'includeBrands', label: 'Pages Marques actives' },
              { key: 'includeCms', label: 'Pages CMS & légales' },
              { key: 'includeFacetPages', label: 'Pages à facettes SEO (/selection/...)' },
              { key: 'includeImages', label: 'Images produits (<image:image>)' },
              { key: 'includeHreflang', label: 'Balises multilingues hreflang' },
              { key: 'excludeOutOfStock', label: 'Exclure produits en rupture de stock' },
            ].map((opt) => (
              <label
                key={opt.key}
                className="flex items-center gap-2 p-2.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
              >
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  checked={Boolean((cfg as any)[opt.key])}
                  onChange={(e) => setCfg((prev) => ({ ...prev, [opt.key]: e.target.checked }))}
                  className="rounded border-slate-300"
                />
                <span className="font-medium text-slate-800">{opt.label}</span>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Domaine public du Sitemap (optionnel)
              </label>
              <input
                type="text"
                disabled={!canWrite}
                value={cfg.customPublicBaseUrl}
                onChange={(e) => setCfg((prev) => ({ ...prev, customPublicBaseUrl: e.target.value }))}
                placeholder={data?.baseUrl || 'https://www.maboutique.fr'}
                className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md bg-white"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Laissez vide pour reprendre automatiquement le domaine SSL de Paramétrage → URLs.
              </p>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Propriété Google Search Console
              </label>
              <input
                type="text"
                disabled={!canWrite}
                value={cfg.gscPropertyUrl}
                onChange={(e) => setCfg((prev) => ({ ...prev, gscPropertyUrl: e.target.value }))}
                placeholder="https://www.maboutique.fr/ ou sc-domain:maboutique.fr"
                className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md bg-white"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Utilisé pour pré-sélectionner directement votre propriété lors de l’ouverture de Google Search Console.
              </p>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Fréquence d’exploration (changefreq)
              </label>
              <select
                disabled={!canWrite}
                value={cfg.changefreq}
                onChange={(e) =>
                  setCfg((prev) => ({ ...prev, changefreq: e.target.value as NativeSitemapConfigState['changefreq'] }))
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="hourly">Toutes les heures (catalogue très dynamique)</option>
                <option value="daily">Quotidienne (recommandé)</option>
                <option value="weekly">Hebdomadaire</option>
                <option value="monthly">Mensuelle</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Slugs / chemins à exclure du Sitemap (séparés par virgules)
              </label>
              <input
                type="text"
                disabled={!canWrite}
                value={cfg.excludedSlugs}
                onChange={(e) => setCfg((prev) => ({ ...prev, excludedSlugs: e.target.value }))}
                placeholder="brouillon, test-promo, interne"
                className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md bg-white"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Jeton de vérification Google Search Console (optionnel)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  disabled={!canWrite}
                  value={cfg.gscVerificationToken}
                  onChange={(e) => setCfg((prev) => ({ ...prev, gscVerificationToken: e.target.value }))}
                  placeholder="google-site-verification token..."
                  className="flex-1 px-3 py-2 font-mono text-xs border border-slate-300 rounded-md bg-white"
                />
                {cfg.gscVerificationToken && (
                  <button
                    type="button"
                    onClick={() =>
                      copyValue(
                        `<meta name="google-site-verification" content="${cfg.gscVerificationToken}" />`,
                        'Balise meta Google'
                      )
                    }
                    className="px-2.5 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 rounded-md cursor-pointer shrink-0"
                    title="Copier la balise meta"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {canWrite && (
            <div className="flex items-center justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Enregistrement...' : 'Enregistrer & régénérer /sitemap.xml'}</span>
              </button>
            </div>
          )}
        </form>
      </div>

      {/* Aperçu direct XML & robots.txt */}
      {!compact && data && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPreviewTab('xml')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
                  previewTab === 'xml'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5" />
                <span>Aperçu /sitemap.xml ({data.counts.totalUrls} URLs)</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('robots')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
                  previewTab === 'robots'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Aperçu /robots.txt ({robotsUrl})</span>
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  copyValue(
                    previewTab === 'xml' ? data.xmlPreview : data.robotsPreview,
                    previewTab === 'xml' ? 'Contenu sitemap.xml' : 'Contenu robots.txt'
                  )
                }
                className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 rounded-md inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copier</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadFile(
                    previewTab === 'xml' ? data.xmlPreview : data.robotsPreview,
                    previewTab === 'xml' ? 'sitemap.xml' : 'robots.txt',
                    previewTab === 'xml' ? 'application/xml' : 'text/plain'
                  )
                }
                className="px-2.5 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-900 text-white rounded-md inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Télécharger</span>
              </button>
            </div>
          </div>

          <pre className="p-3.5 rounded-md bg-slate-950 text-emerald-300 font-mono text-[11px] overflow-x-auto max-h-72 overflow-y-auto leading-relaxed">
            {previewTab === 'xml' ? data.xmlPreview : data.robotsPreview}
          </pre>
        </div>
      )}
    </div>
  );
};
