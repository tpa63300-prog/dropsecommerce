import React from 'react';
import {
  Globe,
  ShieldCheck,
  Link2,
  Wrench,
  FileCode2,
  Save,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import type { ShopUrlsConfig } from '../types/erp.ts';
import { NativeSitemapPanel } from './NativeSitemapPanel.tsx';

export const DEFAULT_SHOP_URLS_CONFIG: ShopUrlsConfig = {
  shopDomain: typeof window !== 'undefined' ? window.location.host : 'www.maboutique.fr',
  sslDomain: typeof window !== 'undefined' ? window.location.host : 'www.maboutique.fr',
  baseUri: '/',
  adminPath: '/admin-erp',
  forceHttps: true,
  canonicalRedirect: '301',
  friendlyUrls: true,
  accentedUrls: false,
  routeProduct: '{category}/{id}-{rewrite}.html',
  routeCategory: '{id}-{rewrite}',
  routeCms: 'content/{id}-{rewrite}',
  maintenanceMode: false,
  maintenanceIps: '127.0.0.1',
  maintenanceMessage:
    'Notre boutique est actuellement en cours de maintenance programmée. Nous revenons très vite.',
  customRobotsTxt: `User-agent: *\nDisallow: /admin-erp/\nDisallow: /api/\nDisallow: /panier\nDisallow: /commande\nAllow: /\nSitemap: https://www.maboutique.fr/sitemap.xml\n`,
};

interface Props {
  config: ShopUrlsConfig;
  canWrite: boolean;
  saving: boolean;
  onChange: (next: ShopUrlsConfig) => void;
  onSave: () => void;
  onToast?: (msg: string, type?: 'success' | 'error') => void;
}

export const ShopUrlsSettingsTab: React.FC<Props> = ({
  config,
  canWrite,
  saving,
  onChange,
  onSave,
  onToast,
}) => {
  const cfg: ShopUrlsConfig = { ...DEFAULT_SHOP_URLS_CONFIG, ...config };

  const patch = (partial: Partial<ShopUrlsConfig>) => {
    onChange({ ...cfg, ...partial });
  };

  const generateRecommendedRobots = () => {
    const proto = cfg.forceHttps ? 'https' : 'http';
    const domain = (cfg.sslDomain || cfg.shopDomain || 'www.maboutique.fr').replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    const adminClean = (cfg.adminPath || '/admin-erp').replace(/^\/?/, '/');
    const txt = [
      '# Fichier robots.txt optimisé SEO & Confidentialité fournisseurs (type PrestaShop 8.1)',
      'User-agent: *',
      `Disallow: ${adminClean}`,
      'Disallow: /api/',
      'Disallow: /admin',
      'Disallow: /fournisseur',
      'Disallow: /fournisseurs',
      'Disallow: /supplier',
      'Disallow: /suppliers',
      'Disallow: /dropship',
      'Disallow: /panier',
      'Disallow: /commande',
      'Disallow: /checkout',
      'Disallow: /compte',
      'Disallow: /*?sort=',
      'Disallow: /*?filter=',
      'Allow: /',
      '',
      `Sitemap: ${proto}://${domain}/sitemap.xml`,
    ].join('\n');
    patch({ customRobotsTxt: txt });
  };

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-blue-700" />
              <span>URLs, Domaines, Trafic & SEO technique (style PrestaShop)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Configurez l’URL publique de votre boutique, le domaine SSL, le chemin du back-office admin, les redirections canoniques, les URLs simplifiées, la maintenance et votre fichier <code className="font-mono">robots.txt</code>.
            </p>
          </div>
          <button
            type="button"
            disabled={saving || !canWrite}
            onClick={onSave}
            className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Enregistrement...' : 'Enregistrer les URLs & Trafic'}</span>
          </button>
        </div>

        {/* 1. Domaines & URLs */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Domaine de la boutique (URL publique)
            </label>
            <input
              type="text"
              disabled={!canWrite}
              value={cfg.shopDomain}
              onChange={(e) => patch({ shopDomain: e.target.value })}
              placeholder="www.maboutique.fr"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Domaine SSL (HTTPS)
            </label>
            <input
              type="text"
              disabled={!canWrite}
              value={cfg.sslDomain}
              onChange={(e) => patch({ sslDomain: e.target.value })}
              placeholder="www.maboutique.fr"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Chemin de base (Base URI)
            </label>
            <input
              type="text"
              disabled={!canWrite}
              value={cfg.baseUri}
              onChange={(e) => patch({ baseUri: e.target.value })}
              placeholder="/"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              URL du Back-Office Administration
            </label>
            <input
              type="text"
              disabled={!canWrite}
              value={cfg.adminPath}
              onChange={(e) => patch({ adminPath: e.target.value })}
              placeholder="/admin-erp"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md bg-white"
            />
          </div>
        </div>

        {/* 2. HTTPS & Redirections canoniques */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Sécurité HTTPS & Redirection canonique</span>
            </h4>

            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canWrite}
                checked={cfg.forceHttps}
                onChange={(e) => patch({ forceHttps: e.target.checked })}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                <strong>Forcer le protocole HTTPS</strong> sur toutes les pages (vitrine, panier, paiement et back-office).
              </span>
            </label>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Rediriger vers l’URL canonique
              </label>
              <select
                disabled={!canWrite}
                value={cfg.canonicalRedirect}
                onChange={(e) => patch({ canonicalRedirect: e.target.value as ShopUrlsConfig['canonicalRedirect'] })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="301">301 — Déplacé définitivement (Recommandé pour production SEO)</option>
                <option value="302">302 — Déplacé temporairement (Idéal en phase de construction)</option>
                <option value="none">Aucune redirection</option>
              </select>
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Link2 className="w-4 h-4 text-blue-600" />
              <span>URLs simplifiées & Schéma des routes SEO</span>
            </h4>

            <div className="flex flex-wrap gap-4">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  checked={cfg.friendlyUrls}
                  onChange={(e) => patch({ friendlyUrls: e.target.checked })}
                  className="rounded border-slate-300"
                />
                <span>URLs simplifiées (SEO)</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  checked={cfg.accentedUrls}
                  onChange={(e) => patch({ accentedUrls: e.target.checked })}
                  className="rounded border-slate-300"
                />
                <span>URLs accentuées</span>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500 w-24 shrink-0">Route Produit</span>
                <input
                  type="text"
                  disabled={!canWrite}
                  value={cfg.routeProduct}
                  onChange={(e) => patch({ routeProduct: e.target.value })}
                  className="flex-1 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500 w-24 shrink-0">Route Catég.</span>
                <input
                  type="text"
                  disabled={!canWrite}
                  value={cfg.routeCategory}
                  onChange={(e) => patch({ routeCategory: e.target.value })}
                  className="flex-1 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500 w-24 shrink-0">Route CMS</span>
                <input
                  type="text"
                  disabled={!canWrite}
                  value={cfg.routeCms}
                  onChange={(e) => patch({ routeCms: e.target.value })}
                  className="flex-1 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                />
              </div>
            </div>
          </div>
        </div>

        {/* 3. Mode Maintenance */}
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <Wrench className="w-4 h-4 text-amber-600" />
            <span>Mode Maintenance & IPs autorisées</span>
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  checked={cfg.maintenanceMode}
                  onChange={(e) => patch({ maintenanceMode: e.target.checked })}
                  className="rounded border-slate-300"
                />
                <span>Mettre la vitrine en mode Maintenance (fermée au public)</span>
              </label>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Adresses IP autorisées pendant la maintenance (séparées par virgules)
                </label>
                <input
                  type="text"
                  disabled={!canWrite}
                  value={cfg.maintenanceIps}
                  onChange={(e) => patch({ maintenanceIps: e.target.value })}
                  placeholder="127.0.0.1, 82.120.45.12"
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Message affiché aux visiteurs pendant la maintenance
              </label>
              <textarea
                rows={3}
                disabled={!canWrite}
                value={cfg.maintenanceMessage}
                onChange={(e) => patch({ maintenanceMessage: e.target.value })}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              />
            </div>
          </div>
        </div>

        {/* 4. Robots.txt */}
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <FileCode2 className="w-4 h-4 text-indigo-600" />
              <span>Fichier robots.txt (servi en direct sur /robots.txt)</span>
            </h4>
            <div className="flex items-center gap-2">
              <a
                href="/robots.txt"
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 text-[11px] font-semibold border border-slate-300 rounded hover:bg-slate-50 text-slate-700 inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Voir /robots.txt</span>
              </a>
              <a
                href="/sitemap.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 text-[11px] font-semibold border border-slate-300 rounded hover:bg-slate-50 text-slate-700 inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Voir /sitemap.xml</span>
              </a>
              <button
                type="button"
                disabled={!canWrite}
                onClick={generateRecommendedRobots}
                className="px-2.5 py-1 text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 rounded inline-flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                <span>Générer robots.txt SEO</span>
              </button>
            </div>
          </div>

          <textarea
            rows={8}
            disabled={!canWrite}
            value={cfg.customRobotsTxt}
            onChange={(e) => patch({ customRobotsTxt: e.target.value })}
            className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md bg-slate-950 text-emerald-300"
          />
        </div>
      </div>

      {/* 5. Google Sitemap XML & Indexation SEO (Natif, synchronisé avec le domaine ci-dessus) */}
      <NativeSitemapPanel
        canWrite={canWrite}
        onToast={onToast || (() => {})}
        compact
      />
    </div>
  );
};
