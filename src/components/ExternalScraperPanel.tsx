import React, { useState } from 'react';
import {
  Globe,
  ExternalLink,
  Sparkles,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Code,
  Tag,
  Image as ImageIcon,
  Layers,
} from 'lucide-react';
import type { Category, ExternalScrapeDraft, ExternalScrapeSite, MarginRule } from '../types/erp.ts';
import { formatEur } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';

interface Props {
  categories: Category[];
  sites: ExternalScrapeSite[];
  onToast: (msg: string, type?: 'success' | 'error') => void;
  onDraftCreated: (draft: ExternalScrapeDraft, site: ExternalScrapeSite, warning?: string) => Promise<void>;
  onOpenExternalScrapingTab?: () => void;
}

export const ExternalScraperPanel: React.FC<Props> = ({
  categories,
  sites,
  onToast,
  onDraftCreated,
  onOpenExternalScrapingTab,
}) => {
  const [url, setUrl] = useState('');
  const [siteName, setSiteName] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [shippingCostHt, setShippingCostHt] = useState<string>('0');
  const [useAiEnrichment, setUseAiEnrichment] = useState(true);
  const [showPastedHtml, setShowPastedHtml] = useState(false);
  const [pastedHtml, setPastedHtml] = useState('');
  const [scraping, setScraping] = useState(false);
  const [result, setResult] = useState<{
    draft: ExternalScrapeDraft;
    site: ExternalScrapeSite;
    appliedRule: MarginRule | null;
    warning?: string;
  } | null>(null);

  const safeHref = (() => {
    const trimmed = url.trim();
    if (!trimmed) return '';
    try {
      const parsed = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.toString();
      return '';
    } catch {
      return '';
    }
  })();

  const handleScrape = async () => {
    const normalizedUrl = safeHref;
    if (!normalizedUrl) {
      onToast('Veuillez saisir une URL produit HTTP/HTTPS valide (ex : https://www.exemple.fr/produit/...).', 'error');
      return;
    }
    setScraping(true);
    setResult(null);
    try {
      const res = await apiFetch<{
        draft: ExternalScrapeDraft;
        site: ExternalScrapeSite;
        appliedRule: MarginRule | null;
        warning?: string;
      }>('/api/external-scraper/scrape', {
        method: 'POST',
        body: JSON.stringify({
          url: normalizedUrl,
          siteName: siteName.trim(),
          pastedHtml: pastedHtml.trim(),
          useAiEnrichment,
          categoryId: categoryId ? Number(categoryId) : null,
          shippingCostHt: Math.max(0, Number(shippingCostHt) || 0),
        }),
      });
      setResult(res);
      await onDraftCreated(res.draft, res.site, res.warning);
    } catch (err: any) {
      onToast(err?.message || 'Impossible de scraper cette URL produit.', 'error');
    } finally {
      setScraping(false);
    }
  };

  return (
    <div className="p-4 rounded-lg border border-cyan-200 bg-cyan-50/40 space-y-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-bold text-cyan-950 text-sm flex items-center gap-1.5">
            <Globe className="w-4 h-4 text-cyan-700" />
            Aller sur le site externe d&apos;un produit &amp; Scraper
          </h4>
          <p className="text-[11px] text-cyan-900/80 mt-0.5">
            Indiquez le lien d&apos;une fiche produit de n&apos;importe quel site (même hors liste dropshipping) : photos,
            combinaisons, prix, TVA, nom, résumé et description complète sont extraits et pré-importés en brouillon.
          </p>
        </div>
        {safeHref ? (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 bg-white hover:bg-cyan-50 text-cyan-800 border border-cyan-300 rounded-md font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Aller sur le site externe d&apos;un produit &amp; Scraper
          </a>
        ) : (
          <span className="px-2.5 py-1 bg-white/80 text-cyan-800 border border-cyan-200 rounded text-[11px] font-medium">
            Saisissez une URL pour ouvrir le site
          </span>
        )}
      </div>

      {/* Sites déjà connus */}
      {sites.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-600">Sites déjà enregistrés :</span>
          {sites.slice(0, 6).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setUrl(s.baseUrl || `https://${s.domain}`);
                setSiteName(s.name);
                setShippingCostHt(String(s.defaultShippingCostHt || 0));
              }}
              className="px-2 py-0.5 bg-white hover:bg-cyan-100 border border-cyan-200 text-cyan-900 rounded text-[11px] font-medium cursor-pointer"
            >
              {s.name} ({s.domain})
            </button>
          ))}
        </div>
      )}

      <div className="space-y-2.5">
        <div>
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
            URL de la page produit externe *
          </label>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.site-fournisseur-externe.fr/produit/exemple-123.html"
            className="w-full px-3 py-2 text-xs border border-cyan-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Nom du site externe (optionnel)
            </label>
            <input
              type="text"
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
              placeholder="Auto-détecté depuis le domaine"
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Catégorie cible (optionnel)
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="">-- Choisir plus tard --</option>
              {categories
                .filter((c) => !c.parentId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Frais de port estimés HT (€)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={shippingCostHt}
              onChange={(e) => setShippingCostHt(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <label className="inline-flex items-center gap-2 text-[11px] text-slate-700 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={useAiEnrichment}
              onChange={(e) => setUseAiEnrichment(e.target.checked)}
              className="rounded border-slate-300"
            />
            <Sparkles className="w-3.5 h-3.5 text-violet-600" />
            Compléter l&apos;extraction automatiquement (résumé, description, variantes, TVA) si page peu structurée
          </label>
          <button
            type="button"
            onClick={() => setShowPastedHtml((v) => !v)}
            className="text-[11px] font-semibold text-cyan-800 hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <Code className="w-3.5 h-3.5" />
            {showPastedHtml ? 'Masquer le code HTML collé' : 'Site protégé ? Coller le code HTML manuellement'}
          </button>
        </div>

        {showPastedHtml && (
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Code source HTML de la page produit (optionnel — contourne les protections anti-bot)
            </label>
            <textarea
              rows={4}
              value={pastedHtml}
              onChange={(e) => setPastedHtml(e.target.value)}
              placeholder="Clic droit > Afficher le code source de la page sur le site externe, puis collez ici..."
              className="w-full px-2.5 py-2 text-[11px] font-mono border border-slate-300 rounded-md bg-white"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={scraping || !safeHref}
            onClick={handleScrape}
            className="px-4 py-2 bg-cyan-700 hover:bg-cyan-800 disabled:opacity-50 text-white text-xs font-semibold rounded-md inline-flex items-center gap-2 cursor-pointer"
          >
            {scraping ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
            <span>{scraping ? 'Extraction en cours...' : 'Scraper & Pré-importer en brouillon'}</span>
          </button>
        </div>
      </div>

      {/* Résultat immédiat */}
      {result && (
        <div className="p-3.5 rounded-lg bg-white border border-cyan-300 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              {result.warning ? (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-bold text-slate-900">{result.draft.name}</div>
                <div className="text-[11px] text-slate-600">
                  Site : <strong>{result.site.name}</strong> ({result.site.domain}) · SKU :{' '}
                  <span className="font-mono">{result.draft.sku}</span>
                </div>
                {result.warning && <p className="text-[11px] text-amber-700 mt-1">{result.warning}</p>}
              </div>
            </div>
            {onOpenExternalScrapingTab && (
              <button
                type="button"
                onClick={onOpenExternalScrapingTab}
                className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <span>Éditer le brouillon</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div className="p-2 rounded bg-slate-50 border border-slate-200">
              <div className="text-slate-500">Prix scrapé TTC</div>
              <div className="font-bold text-slate-900">
                {formatEur(result.draft.priceTtcScraped)} (TVA {result.draft.taxRate}%)
              </div>
            </div>
            <div className="p-2 rounded bg-emerald-50 border border-emerald-200">
              <div className="text-emerald-700">PV calculé TTC</div>
              <div className="font-bold text-emerald-900">{formatEur(result.draft.salePriceTtc)}</div>
            </div>
            <div className="p-2 rounded bg-slate-50 border border-slate-200">
              <div className="text-slate-500 flex items-center gap-1">
                <ImageIcon className="w-3 h-3" /> Photos
              </div>
              <div className="font-bold text-slate-900">{result.draft.images.length} photo(s)</div>
            </div>
            <div className="p-2 rounded bg-slate-50 border border-slate-200">
              <div className="text-slate-500 flex items-center gap-1">
                <Layers className="w-3 h-3" /> Combinaisons
              </div>
              <div className="font-bold text-slate-900">{result.draft.variants.length} déclinaison(s)</div>
            </div>
          </div>

          <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
            <Tag className="w-3.5 h-3.5 text-cyan-700" />
            Règle de marge appliquée :{' '}
            <strong>{result.appliedRule ? result.appliedRule.name : 'Marge par défaut (+35%)'}</strong> · Marge estimée :{' '}
            <strong className="text-emerald-700">
              {formatEur(result.draft.marginAmount)} ({result.draft.marginPercent}%)
            </strong>
          </div>
        </div>
      )}
    </div>
  );
};
