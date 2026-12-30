import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  Package,
  ShoppingCart,
  Users,
  FolderTree,
  Blocks,
  Settings,
  FileText,
  FileEdit,
  LifeBuoy,
  Film,
  BookOpen,
  Percent,
  ArrowRight,
  Truck,
} from 'lucide-react';
import type { BootstrapData } from '../types/erp.ts';
import type { SettingsTab } from './SettingsView.tsx';
import { getActiveDropshipSuppliers } from '../lib/activeSuppliers.ts';
import { HighlightText, getMatchedSnippet } from './HighlightText.tsx';
import { ProductIdentifiersStack } from './ProductIdentifiersStack.tsx';

interface SearchResultItem {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  extraContent?: React.ReactNode;
  badge?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

interface GlobalAdminSearchProps {
  data: BootstrapData | null;
  onNavigate: (target: string, subId?: number) => void;
  onEditProduct: (productId: number) => void;
  onOpenSettingsTab: (tab: SettingsTab) => void;
  onOpenModuleConfig: (moduleCode: string) => void;
  onOpenVideoProject: (projectId: number) => void;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const raw = text || '';
  const q = query.trim();
  if (!q) return <>{raw}</>;
  const lowerRaw = raw.toLowerCase();
  const lowerQ = q.toLowerCase();
  if (lowerRaw.includes(lowerQ)) {
    return <HighlightText text={raw} query={q} />;
  }
  const tokens = Array.from(
    new Set(
      q
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 1)
    )
  ).sort((a, b) => b.length - a.length);
  if (tokens.length === 0) return <>{raw}</>;
  const matchingTokens = tokens.filter((t) => lowerRaw.includes(t.toLowerCase()));
  if (matchingTokens.length === 0) return <>{raw}</>;
  const re = new RegExp(`(${matchingTokens.map(escapeRegExp).join('|')})`, 'gi');
  const parts = raw.split(re);
  return (
    <>
      {parts.map((part, idx) =>
        idx % 2 === 1 ? (
          <mark key={idx} className="bg-yellow-200 text-slate-900 rounded px-0.5 font-semibold">
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

const SETTINGS_DIRECTORY: Array<{ tab: SettingsTab; title: string; keywords: string }> = [
  { tab: 'company', title: 'Société, SIRET, TVA & Logos', keywords: 'societe siret logo adresse tva entreprise' },
  { tab: 'storefront_builder', title: 'Vitrine, Thèmes & Pages CMS', keywords: 'theme boutique vitrine cms couleurs design aliexpress amazon temu' },
  { tab: 'storefront_menus_filters' as SettingsTab, title: 'Menus & Filtres (boutique)', keywords: 'menu filtre facettes navigation categorie boutique vitrine' },
  { tab: 'contact_client', title: 'Page Contact Client', keywords: 'contact formulaire message boutique' },
  { tab: 'shipping', title: 'Expédition & Transporteurs', keywords: 'livraison transporteur colissimo mondial relay chronopost frais port' },
  { tab: 'shipping_rules', title: 'Règles de transport', keywords: 'regle transport livraison gratuite' },
  { tab: 'countries', title: 'Pays & Zones de livraison', keywords: 'pays zone europe france' },
  { tab: 'prep_delays', title: 'Délais & Préparation', keywords: 'delai preparation commande expedition' },
  { tab: 'delivery_badges', title: 'Badges délais & Logos stock', keywords: 'badge stock logo delai' },
  { tab: 'standards', title: 'Normes FR / UE & Import Chine (RIO / IOSS)', keywords: 'rio ioss chine ce rohs norme douane' },
  { tab: 'rgpd', title: 'RGPD Européen & Consentements', keywords: 'rgpd cookies confidentialite donnees personnelles' },
  { tab: 'customers_settings', title: 'Clients & Groupes (Vérification email & Comptes)', keywords: 'client groupe inscription mot de passe verification email confirmation code otp lien modele' },
  { tab: 'languages', title: 'Langues de la boutique', keywords: 'langue traduction francais anglais allemand espagnol' },
  { tab: 'currencies', title: 'Devises & Taux de change', keywords: 'devise euro dollar usd eur' },
  { tab: 'pdf', title: 'Modèles Documents PDF (Factures, BL, Avoirs)', keywords: 'pdf facture bon livraison avoir numerotation' },
  { tab: 'taxes', title: 'Taxes & TVA (UE)', keywords: 'tva taxe taux 20%' },
  { tab: 'order_statuses', title: 'Statuts de commande & Emails', keywords: 'statut commande email notification pdf notice' },
  { tab: 'admin_visual', title: 'Réglages visuel & Menus Admin', keywords: 'visuel admin menu couleur sidebar onglet' },
  { tab: 'order_layout', title: 'Mise en page Commandes (Grille Drag & Drop)', keywords: 'mise en page commande grille drag drop colonnes' },
  { tab: 'shop_urls' as SettingsTab, title: 'URLs, Domaines & Trafic (SEO / SSL)', keywords: 'url domaine ssl https robots canonical admin' },
  { tab: 'employees', title: 'Employés & Droits RBAC', keywords: 'employe droit role permission admin' },
  { tab: 'logs', title: 'Logs Employés', keywords: 'log journal historique action' },
  { tab: 'logs_management', title: 'Gestion des Logs (Purge globale & périodes)', keywords: 'log logs gestion suppression vider periode audit cron module' },
  { tab: 'ai', title: 'Paramétrage IA (Gemini)', keywords: 'ia gemini prompt modele' },
  { tab: 'marketplace_stock', title: 'Stock Marketplaces', keywords: 'stock marketplace amazon cdiscount' },
  { tab: 'sku_settings', title: 'Références SKU & SKU Fournisseur', keywords: 'sku reference fournisseur protection verrouillage modification employe' },
  { tab: 'ean13', title: 'Codes EAN-13 & GS1', keywords: 'ean13 code barre gs1' },
];

export const GlobalAdminSearch: React.FC<GlobalAdminSearchProps> = ({
  data,
  onNavigate,
  onEditProduct,
  onOpenSettingsTab,
  onOpenModuleConfig,
  onOpenVideoProject,
}) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
        inputRef.current?.focus();
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const results = useMemo<SearchResultItem[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q || q.length < 2 || !data) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    const matches = (haystack: string) => {
      const lower = (haystack || '').toLowerCase();
      return tokens.every((t) => lower.includes(t));
    };

    const items: SearchResultItem[] = [];

    const catById = new Map((data.categories || []).map((c) => [c.id, c.name]));
    const brandById = new Map((data.brands || []).map((b) => [b.id, b.name]));
    const supById = new Map((data.suppliers || []).map((s) => [s.id, s.name]));

    // 1. Produits publiés & fiches brouillons
    let prodHits = 0;
    for (const p of data.products || []) {
      const catName = p.categoryId ? catById.get(p.categoryId) || '' : '';
      const subCatName = p.subCategoryId ? catById.get(p.subCategoryId) || '' : '';
      const brandName = p.brandId ? brandById.get(p.brandId) || '' : '';
      const supName = p.defaultSupplierId ? supById.get(p.defaultSupplierId) || '' : '';
      const linkSkus = (p.supplierLinks || [])
        .map((l) => `${supById.get(l.supplierId) || ''} ${l.supplierSku || ''}`)
        .join(' ');
      const varHay = (p.variants || [])
        .map(
          (v) =>
            `${v.label || ''} ${v.sku || ''} ${v.ean13 || ''} ${v.manufacturerCode || ''} ${v.supplierSku || ''} ${v.supplierEan13 || ''} ${v.supplierMpn || ''}`
        )
        .join(' ');
      const descPlain = `${p.shortDescription || ''} ${p.description || ''}`.replace(/<[^>]+>/g, ' ');
      const hay = `${p.name} ${p.sku} ${p.ean13} ${p.manufacturerCode || ''} ${p.supplierSku || ''} ${p.supplierEan13 || ''} ${p.supplierMpn || ''} ${catName} ${subCatName} ${brandName} ${supName} ${p.depotLocation || ''} ${linkSkus} ${varHay} ${descPlain}`;
      if (matches(hay)) {
        const extraVarMatches: Array<{ label: string; value: string; isSupplier?: boolean }> = [];
        const hitsVal = (val?: string | null) => {
          const v = (val || '').trim().toLowerCase();
          return Boolean(v && tokens.some((t) => v.includes(t)));
        };
        for (const l of (p.supplierLinks || []).slice(1)) {
          if (hitsVal(l.supplierSku)) extraVarMatches.push({ label: 'SKU Fourn.', value: l.supplierSku, isSupplier: true });
        }
        for (const v of p.variants || []) {
          if (hitsVal(v.sku)) extraVarMatches.push({ label: `Décl. SKU (${v.label})`, value: v.sku });
          if (hitsVal(v.ean13)) extraVarMatches.push({ label: `Décl. EAN (${v.label})`, value: v.ean13 });
          if (hitsVal(v.manufacturerCode)) extraVarMatches.push({ label: `Décl. MPN (${v.label})`, value: v.manufacturerCode || '' });
          if (hitsVal(v.supplierSku)) extraVarMatches.push({ label: `Décl. SKU Fourn. (${v.label})`, value: v.supplierSku!, isSupplier: true });
          if (hitsVal(v.supplierEan13)) extraVarMatches.push({ label: `Décl. EAN Fourn. (${v.label})`, value: v.supplierEan13!, isSupplier: true });
          if (hitsVal(v.supplierMpn)) extraVarMatches.push({ label: `Décl. MPN Fourn. (${v.label})`, value: v.supplierMpn!, isSupplier: true });
        }
        const descSnippet = getMatchedSnippet(p.shortDescription || p.description, query);
        const subMetaParts = [
          supName || 'Stock interne',
          catName ? (subCatName ? `${catName} › ${subCatName}` : catName) : '',
          brandName,
          p.depotLocation ? `Rayon : ${p.depotLocation}` : '',
          `${p.salePriceTtc.toFixed(2)} € TTC`,
        ].filter(Boolean);

        items.push({
          id: `prod-${p.id}`,
          group: p.isDraft ? 'Brouillons Produits' : 'Catalogue Produits',
          title: p.name,
          subtitle: subMetaParts.join(' · '),
          extraContent: (
            <div className="my-0.5">
              <ProductIdentifiersStack
                sku={p.sku}
                supplierSku={p.supplierSku || p.supplierLinks?.[0]?.supplierSku || ''}
                ean13={p.ean13}
                supplierEan13={p.supplierEan13}
                mpn={p.manufacturerCode}
                supplierMpn={p.supplierMpn}
                query={query}
              />
              {extraVarMatches.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-0.5">
                  {extraVarMatches.slice(0, 3).map((m, mi) => (
                    <span
                      key={mi}
                      className={`inline-flex items-center gap-1 px-1 py-0.5 rounded border font-mono ${
                        m.isSupplier
                          ? 'bg-slate-200/90 border-slate-300 text-slate-700 text-[9px]'
                          : 'bg-yellow-50 border-yellow-300 text-slate-900 text-[9.5px]'
                      }`}
                    >
                      <span className="font-sans font-semibold text-slate-600">{m.label}:</span>
                      <HighlightMatch text={m.value} query={query} />
                    </span>
                  ))}
                </div>
              )}
              {descSnippet && (
                <div className="text-[10px] text-slate-600 truncate mt-0.5">
                  <HighlightMatch text={descSnippet} query={query} />
                </div>
              )}
            </div>
          ),
          badge: p.isDraft ? 'Brouillon' : p.isActive ? 'Actif' : 'Inactif',
          icon: p.isDraft ? <FileEdit className="w-3.5 h-3.5 text-amber-600" /> : <Package className="w-3.5 h-3.5 text-blue-600" />,
          onSelect: () => {
            onEditProduct(p.id);
            setOpen(false);
          },
        });
        prodHits++;
      }
      if (prodHits >= 12) break;
    }

    // 1b. Brouillons Pré-import API / Clipper & Scraping externe
    let draftHits = 0;
    for (const d of data.importDrafts || []) {
      if (d.status !== 'draft') continue;
      const supName = supById.get(d.supplierId) || `#${d.supplierId}`;
      const pl = (d.payload || {}) as Record<string, any>;
      const storeSku = String(pl.sku || '');
      const supSku = String(pl.realSupplierSku || d.supplierSku || '');
      const ean = String(pl.ean13 || '');
      const supEan = String(pl.supplierEan13 || '');
      const mpn = String(pl.mpn || pl.manufacturerCode || '');
      const supMpn = String(pl.supplierMpn || '');
      const hay = `${d.title || ''} ${storeSku} ${supSku} ${ean} ${supEan} ${mpn} ${supMpn} ${supName}`;
      if (matches(hay)) {
        items.push({
          id: `impdraft-${d.id}`,
          group: 'Brouillons Produits',
          title: d.title || supSku || storeSku || `Pré-import #${d.id}`,
          subtitle: `Pré-import API · ${supName}`,
          extraContent: (
            <ProductIdentifiersStack
              sku={storeSku}
              supplierSku={supSku}
              ean13={ean}
              supplierEan13={supEan}
              mpn={mpn}
              supplierMpn={supMpn}
              query={query}
            />
          ),
          badge: 'Brouillon API',
          icon: <FileEdit className="w-3.5 h-3.5 text-amber-600" />,
          onSelect: () => {
            onNavigate('catalog:all_drafts');
            setOpen(false);
          },
        });
        draftHits++;
        if (draftHits >= 5) break;
      }
    }
    for (const ext of data.externalScrapeDrafts || []) {
      if (ext.status !== 'draft') continue;
      const extAny = ext as any;
      const hay = `${ext.name} ${ext.sku} ${ext.ean13 || ''} ${extAny.supplierSku || ''} ${extAny.supplierEan13 || ''} ${extAny.manufacturerCode || extAny.mpn || ''} ${extAny.supplierMpn || ''} ${ext.siteDomain} ${ext.brandName || ''}`;
      if (matches(hay)) {
        items.push({
          id: `extdraft-${ext.id}`,
          group: 'Brouillons Produits',
          title: ext.name,
          subtitle: `Scraping externe · ${ext.siteName || ext.siteDomain}${ext.brandName ? ` · ${ext.brandName}` : ''}`,
          extraContent: (
            <ProductIdentifiersStack
              sku={ext.sku}
              supplierSku={String(extAny.supplierSku || '')}
              ean13={ext.ean13 || ''}
              supplierEan13={String(extAny.supplierEan13 || '')}
              mpn={String(extAny.manufacturerCode || extAny.mpn || '')}
              supplierMpn={String(extAny.supplierMpn || '')}
              query={query}
            />
          ),
          badge: 'Brouillon Scraping',
          icon: <FileEdit className="w-3.5 h-3.5 text-cyan-600" />,
          onSelect: () => {
            onNavigate('catalog:all_drafts');
            setOpen(false);
          },
        });
      }
    }

    // 2. Commandes
    let orderHits = 0;
    for (const o of data.orders || []) {
      const custName = o.customer ? `${o.customer.firstName} ${o.customer.lastName} ${o.customer.email}` : '';
      const statusLabel = o.status?.name || o.status?.code || '';
      const hay = `${o.reference} ${statusLabel} ${o.marketplaceSource || ''} ${o.trackingNumber || ''} ${custName}`;
      if (matches(hay)) {
        items.push({
          id: `ord-${o.id}`,
          group: 'Commandes',
          title: `Commande ${o.reference}`,
          subtitle: `${custName.trim() || 'Client'} · ${o.totalTtc.toFixed(2)} € · ${o.marketplaceSource || 'Boutique'}`,
          badge: statusLabel || undefined,
          icon: <ShoppingCart className="w-3.5 h-3.5 text-emerald-600" />,
          onSelect: () => {
            onNavigate('orders', o.id);
            setOpen(false);
          },
        });
        orderHits++;
        if (orderHits >= 8) break;
      }
    }

    // 3. Clients
    let custHits = 0;
    for (const c of data.customers || []) {
      const hay = `${c.firstName} ${c.lastName} ${c.email} ${c.phone || ''} ${c.city || ''} ${c.company || ''}`;
      if (matches(hay)) {
        items.push({
          id: `cust-${c.id}`,
          group: 'Clients',
          title: `${c.firstName} ${c.lastName}`,
          subtitle: `${c.email}${c.city ? ` · ${c.city}` : ''}`,
          badge: c.company ? 'Pro' : 'Client',
          icon: <Users className="w-3.5 h-3.5 text-indigo-600" />,
          onSelect: () => {
            onNavigate('customers');
            setOpen(false);
          },
        });
        custHits++;
        if (custHits >= 6) break;
      }
    }

    // 4. Catégories
    for (const cat of data.categories || []) {
      const hay = `${cat.name} ${cat.slug} ${cat.description || ''}`;
      if (matches(hay)) {
        items.push({
          id: `cat-${cat.id}`,
          group: 'Catégories & Sous-cat.',
          title: cat.name,
          subtitle: `/${cat.slug} · ${cat.parentId ? 'Sous-catégorie' : 'Catégorie racine'}`,
          icon: <FolderTree className="w-3.5 h-3.5 text-amber-600" />,
          onSelect: () => {
            onNavigate('catalog:categories');
            setOpen(false);
          },
        });
      }
    }

    // 5. Modules
    let modHits = 0;
    for (const m of data.modules || []) {
      const hay = `${m.name} ${m.code} ${m.description} ${m.category}`;
      if (matches(hay)) {
        items.push({
          id: `mod-${m.code}`,
          group: 'Modules',
          title: m.name,
          subtitle: m.description.slice(0, 90),
          badge: m.isEnabled ? 'Actif' : 'Inactif',
          icon: <Blocks className="w-3.5 h-3.5 text-purple-600" />,
          onSelect: () => {
            onOpenModuleConfig(m.code);
            setOpen(false);
          },
        });
        modHits++;
        if (modHits >= 8) break;
      }
    }

    // 6. Fournisseurs dropshipping actifs uniquement
    for (const s of getActiveDropshipSuppliers(data.suppliers, data.modules)) {
      if (matches(`${s.name} ${s.code} ${s.website || ''}`)) {
        items.push({
          id: `sup-${s.id}`,
          group: 'Fournisseurs actifs',
          title: s.name,
          subtitle: `Code: ${s.code} · Délai: ${s.defaultLeadTimeDays}j`,
          icon: <Truck className="w-3.5 h-3.5 text-cyan-600" />,
          onSelect: () => {
            onNavigate('dropship_suppliers');
            setOpen(false);
          },
        });
      }
    }

    // 7. Documents PDF
    let docHits = 0;
    for (const d of data.documents || []) {
      const docCust = (data.customers || []).find((c) => c.id === d.customerId);
      const docCustName = docCust ? `${docCust.firstName} ${docCust.lastName}` : '';
      if (matches(`${d.number} ${d.type} ${docCustName} ${d.notes || ''}`)) {
        items.push({
          id: `doc-${d.id}`,
          group: 'Documents PDF',
          title: `${d.number} (${d.type})`,
          subtitle: `${docCustName || 'Client'} · ${d.totalTtc.toFixed(2)} €`,
          icon: <FileText className="w-3.5 h-3.5 text-slate-600" />,
          onSelect: () => {
            onNavigate('documents');
            setOpen(false);
          },
        });
        docHits++;
        if (docHits >= 5) break;
      }
    }

    // 8. Vidéos & Modes d'emploi
    for (const v of data.aiVideoProjects || []) {
      if (matches(`${v.title} ${v.productSku || ''} ${v.hookText || ''}`)) {
        items.push({
          id: `vid-${v.id}`,
          group: 'Vidéos IA',
          title: v.title,
          subtitle: `${v.platform.toUpperCase()} · ${v.status === 'finalized' ? 'Actif' : 'Brouillon'}`,
          icon: <Film className="w-3.5 h-3.5 text-violet-600" />,
          onSelect: () => {
            onOpenVideoProject(v.id);
            setOpen(false);
          },
        });
      }
    }
    for (const m of data.productManuals || []) {
      if (matches(`${m.title}`)) {
        items.push({
          id: `man-${m.id}`,
          group: 'Modes d’emploi PDF',
          title: m.title,
          subtitle: m.isActive && m.status === 'finalise' ? 'Actif' : 'Brouillon',
          icon: <BookOpen className="w-3.5 h-3.5 text-indigo-600" />,
          onSelect: () => {
            if (m.productId) onEditProduct(m.productId);
            else onNavigate('catalog:all_drafts');
            setOpen(false);
          },
        });
      }
    }

    // 9. Promotions
    for (const pr of data.promotions || []) {
      if (matches(`${pr.name} ${pr.code}`)) {
        items.push({
          id: `promo-${pr.id}`,
          group: 'Promotions',
          title: `${pr.name} (${pr.code})`,
          subtitle: pr.isActive ? 'Promotion active' : 'Inactive',
          icon: <Percent className="w-3.5 h-3.5 text-rose-600" />,
          onSelect: () => {
            onNavigate('sales_tools:promotions');
            setOpen(false);
          },
        });
      }
    }

    // 10. Messages Contact / SAV
    for (const cm of (data.contactMessages || []).slice(0, 40)) {
      if (matches(`${cm.subject} ${cm.customerName} ${cm.customerEmail} ${cm.message}`)) {
        items.push({
          id: `sav-${cm.id}`,
          group: 'SAV & Messages',
          title: cm.subject || `Message de ${cm.customerName}`,
          subtitle: `${cm.customerName} (${cm.customerEmail})`,
          icon: <LifeBuoy className="w-3.5 h-3.5 text-orange-600" />,
          onSelect: () => {
            onNavigate('sav');
            setOpen(false);
          },
        });
      }
    }

    // 11. Paramètres du logiciel
    for (const st of SETTINGS_DIRECTORY) {
      if (matches(`${st.title} ${st.keywords}`)) {
        items.push({
          id: `set-${st.tab}`,
          group: 'Paramétrage',
          title: st.title,
          subtitle: 'Accès direct au réglage dans Paramétrage',
          icon: <Settings className="w-3.5 h-3.5 text-slate-600" />,
          onSelect: () => {
            onOpenSettingsTab(st.tab);
            setOpen(false);
          },
        });
      }
    }

    return items.slice(0, 35);
  }, [query, data, onEditProduct, onNavigate, onOpenModuleConfig, onOpenSettingsTab, onOpenVideoProject]);

  const grouped = useMemo(() => {
    const map = new Map<string, SearchResultItem[]>();
    for (const r of results) {
      const list = map.get(r.group) || [];
      list.push(r);
      map.set(r.group, list);
    }
    return Array.from(map.entries());
  }, [results]);

  return (
    <div ref={boxRef} className="relative flex-1 min-w-0 max-w-md">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-600 absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder="Rechercher partout (produit, SKU, commande, client…) [Ctrl+K]"
          className="w-full min-w-0 pl-8 pr-7 sm:pr-8 py-1.5 text-xs bg-white hover:bg-white focus:bg-white border-2 border-slate-500 hover:border-slate-700 focus:border-blue-700 focus:ring-2 focus:ring-blue-600/25 shadow-xs rounded-md outline-none transition-all text-slate-900 placeholder:text-slate-500"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            title="Effacer la recherche"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && query.trim().length >= 2 && (
        <div className="fixed inset-x-2.5 top-14 sm:absolute sm:inset-x-auto sm:left-0 sm:right-0 sm:top-auto sm:mt-1.5 bg-white border border-slate-200 rounded-lg shadow-2xl z-50 max-h-[70vh] overflow-y-auto">
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] text-slate-600">
            <span>
              <strong>{results.length}</strong> résultat{results.length > 1 ? 's' : ''} pour «{' '}
              <span className="bg-yellow-200 text-slate-900 px-1 rounded font-semibold">{query.trim()}</span> »
            </span>
            <span className="text-[10px] text-slate-400">Cliquez pour ouvrir directement</span>
          </div>

          {grouped.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Aucun élément trouvé dans l&apos;ensemble du logiciel pour « {query.trim()} ».
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {grouped.map(([groupName, groupItems]) => (
                <div key={groupName} className="py-1.5">
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {groupName} ({groupItems.length})
                  </div>
                  {groupItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onSelect}
                      className="w-full px-3 py-2 text-left hover:bg-blue-50/70 flex items-center justify-between gap-2 transition-colors cursor-pointer group"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="mt-0.5 shrink-0">{item.icon}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            <HighlightMatch text={item.title} query={query} />
                          </div>
                          {item.extraContent}
                          {item.subtitle && (
                            <div className="text-[11px] text-slate-500 truncate mt-0.5">
                              <HighlightMatch text={item.subtitle} query={query} />
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.badge && (
                          <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-slate-100 text-slate-600 border border-slate-200">
                            {item.badge}
                          </span>
                        )}
                        <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-blue-600 transition-colors" />
                      </div>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
