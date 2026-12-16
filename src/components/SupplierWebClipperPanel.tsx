import React, { useState } from 'react';
import type { Supplier, SupplierImportDraft } from '../types/erp.ts';
import { apiFetch } from '../lib/api.ts';
import {
  ExternalLink,
  Search,
  Sparkles,
  Download,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Globe,
  Layers,
  Package,
  Loader2,
  Info,
} from 'lucide-react';

interface SupplierWebClipperPanelProps {
  suppliers: Supplier[];
  selectedSupplierId: number | null;
  onSelectSupplierId: (id: number | null) => void;
  onDraftCreated: (supplier: Supplier, draft: SupplierImportDraft, warning?: string | null) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function downloadTextFile(filename: string, content: string, mime = 'application/json') {
  const blob = new Blob([content], { type: `${mime};charset=utf-8;` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const SupplierWebClipperPanel: React.FC<SupplierWebClipperPanelProps> = ({
  suppliers,
  selectedSupplierId,
  onSelectSupplierId,
  onDraftCreated,
  onToast,
}) => {
  const [supplierSearch, setSupplierSearch] = useState('');
  const [productUrl, setProductUrl] = useState('');
  const [importMode, setImportMode] = useState<'full_product' | 'single_attribute'>('full_product');
  const [selectedVariant, setSelectedVariant] = useState('');
  const [busy, setBusy] = useState(false);
  const [showFloatingGuide, setShowFloatingGuide] = useState(false);
  const [copiedBookmarklet, setCopiedBookmarklet] = useState(false);

  const selectedSupplier = suppliers.find((s) => s.id === selectedSupplierId) || null;
  const q = supplierSearch.trim().toLowerCase();
  const matchingSuppliers = suppliers.filter(
    (s) =>
      !q ||
      s.name.toLowerCase().includes(q) ||
      s.code.toLowerCase().includes(q) ||
      (s.notes || '').toLowerCase().includes(q)
  );

  const adminOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://votre-admin.example.com';

  const buildBookmarkletCode = () => {
    const supId = selectedSupplier?.id || '';
    const fn = `(function(){var t=document.querySelector('meta[property="og:title"]')?.content||document.querySelector('h1')?.innerText||document.title||'';var img=document.querySelector('meta[property="og:image"]')?.content||document.querySelector('img[src^="http"]')?.src||'';var desc=document.querySelector('meta[name="description"]')?.content||document.querySelector('meta[property="og:description"]')?.content||'';var mode=confirm('Importer le produit COMPLET ?\\nOK = Produit complet\\nAnnuler = Uniquement un attribut / variante')?'full_product':'single_attribute';var v=mode==='single_attribute'?(prompt('Nom de la variante / attribut (ex: Noir 128 Go) :','')||''):'';var p=new URLSearchParams({clipSupplierId:'${supId}',clipUrl:location.href,clipMode:mode,clipVariant:v,clipTitle:t.trim().slice(0,180),clipImage:img.slice(0,400),clipDesc:desc.trim().slice(0,400)});location.href='${adminOrigin}/?'+p.toString();})();`;
    return `javascript:${fn}`;
  };

  const handleCopyBookmarklet = async () => {
    if (!selectedSupplier) {
      onToast('Sélectionnez d’abord un fournisseur.', 'error');
      return;
    }
    try {
      await navigator.clipboard.writeText(buildBookmarkletCode());
      setCopiedBookmarklet(true);
      onToast('Script du bouton Marque-page copié ! Créez un favori et collez-le dans le champ URL.');
      setTimeout(() => setCopiedBookmarklet(false), 3000);
    } catch {
      onToast('Impossible de copier automatiquement. Utilisez l’extension Chrome/Edge ci-dessous.', 'error');
    }
  };

  const handleDownloadExtension = () => {
    if (!selectedSupplier) {
      onToast('Sélectionnez d’abord un fournisseur.', 'error');
      return;
    }
    const manifest = JSON.stringify(
      {
        manifest_version: 3,
        name: 'Clipper Produit Dropshipping ERP',
        version: '1.0.0',
        description:
          'Affiche un bouton flottant sur les sites fournisseurs pour pré-importer un produit ou une variante en brouillon dans le Studio Pré-Import.',
        content_scripts: [
          {
            matches: ['https://*/*', 'http://*/*'],
            js: ['content.js'],
            run_at: 'document_idle',
          },
        ],
      },
      null,
      2
    );

    const contentJs = `// Extension Clipper Web — Bouton flottant sur les sites fournisseurs
(function () {
  const ADMIN_ORIGIN = ${JSON.stringify(adminOrigin)};
  const DEFAULT_SUPPLIER_ID = ${JSON.stringify(String(selectedSupplier.id))};
  if (location.origin === ADMIN_ORIGIN) return;
  if (document.getElementById('erp-supplier-clipper-bar')) return;

  const bar = document.createElement('div');
  bar.id = 'erp-supplier-clipper-bar';
  bar.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:2147483647;display:flex;gap:8px;align-items:center;background:#0f172a;color:#fff;padding:10px 14px;border-radius:12px;box-shadow:0 12px 30px rgba(0,0,0,0.35);font-family:system-ui,-apple-system,sans-serif;font-size:12px;';

  const extractMeta = () => {
    const title = (document.querySelector('meta[property="og:title"]')?.content || document.querySelector('h1')?.innerText || document.title || '').trim().slice(0, 180);
    const image = (document.querySelector('meta[property="og:image"]')?.content || document.querySelector('img[src^="http"]')?.src || '').trim().slice(0, 400);
    const desc = (document.querySelector('meta[name="description"]')?.content || document.querySelector('meta[property="og:description"]')?.content || '').trim().slice(0, 400);
    return { title, image, desc };
  };

  const launchImport = (mode) => {
    const m = extractMeta();
    const variant = mode === 'single_attribute' ? (window.prompt('Nom de la variante / attribut à importer :', '') || '') : '';
    const qs = new URLSearchParams({
      clipSupplierId: DEFAULT_SUPPLIER_ID,
      clipUrl: location.href,
      clipMode: mode,
      clipVariant: variant,
      clipTitle: m.title,
      clipImage: m.image,
      clipDesc: m.desc,
    });
    window.location.href = ADMIN_ORIGIN + '/?' + qs.toString();
  };

  const btnFull = document.createElement('button');
  btnFull.textContent = 'Importer ce produit';
  btnFull.style.cssText = 'background:#2563eb;color:#fff;border:none;padding:7px 12px;border-radius:8px;font-weight:700;cursor:pointer;';
  btnFull.onclick = () => launchImport('full_product');

  const btnAttr = document.createElement('button');
  btnAttr.textContent = 'Importer cet attribut';
  btnAttr.style.cssText = 'background:#475569;color:#fff;border:none;padding:7px 11px;border-radius:8px;font-weight:600;cursor:pointer;';
  btnAttr.onclick = () => launchImport('single_attribute');

  const btnClose = document.createElement('button');
  btnClose.textContent = '✕';
  btnClose.title = 'Masquer';
  btnClose.style.cssText = 'background:transparent;color:#94a3b8;border:none;cursor:pointer;font-size:14px;padding:0 4px;';
  btnClose.onclick = () => bar.remove();

  bar.appendChild(btnFull);
  bar.appendChild(btnAttr);
  bar.appendChild(btnClose);
  document.body.appendChild(bar);
})();
`;
    downloadTextFile('manifest.json', manifest, 'application/json');
    setTimeout(() => {
      downloadTextFile('content.js', contentJs, 'text/javascript');
    }, 250);
    onToast('Fichiers manifest.json et content.js téléchargés. Placez-les dans un dossier puis chargez-le en extension non empaquetée (chrome://extensions).');
  };

  const handleExtractUrl = async () => {
    if (!selectedSupplier) {
      onToast('Veuillez sélectionner un fournisseur.', 'error');
      return;
    }
    if (!isSafeHttpUrl(productUrl)) {
      onToast('Veuillez coller une URL http:// ou https:// valide de fiche produit fournisseur.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{
        draft: SupplierImportDraft | null;
        extracted: Record<string, any>;
        warning?: string | null;
      }>(`/api/suppliers/${selectedSupplier.id}/clip-product`, {
        method: 'POST',
        body: JSON.stringify({
          productUrl: productUrl.trim(),
          importMode,
          selectedVariant: importMode === 'single_attribute' ? selectedVariant.trim() : '',
          saveAsDraft: true,
        }),
      });

      if (!res.draft) {
        onToast('Extraction effectuée mais aucun brouillon retourné.', 'error');
        return;
      }
      onDraftCreated(selectedSupplier, res.draft, res.warning);
    } catch (e: any) {
      onToast(e?.message || 'Impossible d’extraire cette fiche produit.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const hasSafeWebsite = Boolean(selectedSupplier?.website && isSafeHttpUrl(selectedSupplier.website));

  return (
    <div className="p-4 rounded-lg border border-emerald-200 bg-emerald-50/40 space-y-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-emerald-950 flex items-center gap-1.5">
          <Globe className="w-4 h-4 text-emerald-700" />
          <span>Aller sur le site du fournisseur & Clipper Web</span>
        </span>
        <span className="text-[11px] text-emerald-800">{suppliers.length} fournisseurs</span>
      </div>

      {/* Recherche + sélection fournisseur */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={supplierSearch}
            onChange={(e) => setSupplierSearch(e.target.value)}
            placeholder="Filtrer un fournisseur..."
            className="w-full pl-8 pr-2.5 py-2 text-xs border border-emerald-300 rounded-md bg-white"
          />
        </div>
        <select
          value={selectedSupplierId ?? ''}
          onChange={(e) => onSelectSupplierId(e.target.value ? Number(e.target.value) : null)}
          className="w-full px-2.5 py-2 text-xs border border-emerald-300 rounded-md bg-white font-medium"
        >
          <option value="">-- Choisir un fournisseur ({matchingSuppliers.length}) --</option>
          {matchingSuppliers.map((sup) => (
            <option key={sup.id} value={sup.id}>
              {sup.name} ({sup.code})
            </option>
          ))}
        </select>
      </div>

      {/* Bouton ouvrir le site du fournisseur */}
      {selectedSupplier && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-emerald-200 rounded-md px-3 py-2.5">
          <div className="min-w-0">
            <div className="font-semibold text-slate-900 truncate">{selectedSupplier.name}</div>
            <div className="text-[11px] text-slate-500 truncate">
              {hasSafeWebsite
                ? selectedSupplier.website
                : 'Aucune URL de site configurée (modifiable dans Fournisseurs dropship)'}
            </div>
          </div>
          {hasSafeWebsite ? (
            <a
              href={selectedSupplier.website}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <span>Ouvrir le site fournisseur</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : (
            <span className="text-[11px] text-amber-700 font-medium">URL non renseignée</span>
          )}
        </div>
      )}

      {/* Mode d'import : produit complet vs attribut */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setImportMode('full_product')}
          className={`p-2.5 rounded-md border text-left cursor-pointer transition-colors ${
            importMode === 'full_product'
              ? 'border-emerald-600 bg-white text-emerald-950 font-semibold'
              : 'border-slate-200 bg-white/70 text-slate-600 hover:bg-white'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5 text-emerald-700" />
            <span>Importer le produit complet</span>
          </div>
          <div className="text-[10px] font-normal text-slate-500 mt-0.5">
            Titre, prix, images, description, poids, variantes & transporteurs.
          </div>
        </button>

        <button
          type="button"
          onClick={() => setImportMode('single_attribute')}
          className={`p-2.5 rounded-md border text-left cursor-pointer transition-colors ${
            importMode === 'single_attribute'
              ? 'border-emerald-600 bg-white text-emerald-950 font-semibold'
              : 'border-slate-200 bg-white/70 text-slate-600 hover:bg-white'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-indigo-700" />
            <span>Importer uniquement un attribut</span>
          </div>
          <div className="text-[10px] font-normal text-slate-500 mt-0.5">
            Cible une couleur, taille ou modèle précis du fournisseur.
          </div>
        </button>
      </div>

      {importMode === 'single_attribute' && (
        <input
          type="text"
          value={selectedVariant}
          onChange={(e) => setSelectedVariant(e.target.value)}
          placeholder="Ex : Noir Mat / 256 Go / Taille L (optionnel)"
          className="w-full px-3 py-2 text-xs border border-indigo-300 rounded-md bg-white"
        />
      )}

      {/* Collage direct de l'URL produit fournisseur */}
      <div className="space-y-1.5">
        <label className="block font-semibold text-slate-800">
          Coller l’URL de la fiche produit du fournisseur :
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            value={productUrl}
            onChange={(e) => setProductUrl(e.target.value)}
            placeholder="https://www.fournisseur.com/produit/reference-xyz..."
            className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
          />
          <button
            type="button"
            disabled={busy || !selectedSupplier || !productUrl.trim()}
            onClick={() => void handleExtractUrl()}
            className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            {busy ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Extraction…</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Extraire en brouillon</span>
              </>
            )}
          </button>
        </div>
        <p className="text-[11px] text-slate-600">
          Calcule automatiquement votre règle de marge, prix HT/TTC, transporteurs fournisseur et enregistre un <strong>brouillon</strong> dans <strong>Tous les brouillons</strong> avant d’ouvrir le Studio Pré-Import.
        </p>
      </div>

      {/* Accordéon bouton flottant sur le site fournisseur (Extension + Marque-page) */}
      <div className="border-t border-emerald-200 pt-2.5">
        <button
          type="button"
          onClick={() => setShowFloatingGuide((v) => !v)}
          className="w-full flex items-center justify-between text-left font-semibold text-emerald-900 hover:text-emerald-700 cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5" />
            <span>Installer le bouton flottant « Importer ce produit » sur le site fournisseur</span>
          </span>
          {showFloatingGuide ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showFloatingGuide && (
          <div className="mt-2.5 bg-white border border-slate-200 rounded-md p-3 space-y-2.5 text-[11px] text-slate-700">
            <p className="leading-relaxed">
              Par sécurité navigateur, un onglet ne peut pas injecter directement de bouton dans un site tiers. Utilisez l’une des deux méthodes officielles ci-dessous :
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownloadExtension}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Télécharger l’extension Chrome / Edge</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopyBookmarklet()}
                className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold rounded inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedBookmarklet ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Script copié !</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copier le script Marque-page</span>
                  </>
                )}
              </button>
            </div>
            <p className="text-[10px] text-slate-500">
              Un clic sur le bouton flottant depuis la fiche fournisseur vous redirigera automatiquement ici et ouvrira le Studio Pré-Import avec le brouillon pré-rempli.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
