import React, { useEffect, useState } from 'react';
import {
  Calculator,
  Clock,
  ExternalLink,
  Globe,
  Link2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
  Zap,
  Copy,
  Check,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import type { AdminMenuItemConfig, AdminShortcutItem } from '../types/erp.ts';
import { TikTokLogo } from './TikTokLogo.tsx';

export const ADMIN_SOFTWARE_ACTIONS: Array<{
  key: NonNullable<AdminShortcutItem['actionKey']>;
  label: string;
  description: string;
}> = [
  {
    key: 'run_cron_all',
    label: 'Exécuter les tâches CRON maintenant',
    description: 'Lance immédiatement les tâches planifiées (stocks, relances, synchro)',
  },
  {
    key: 'open_cron_settings',
    label: 'Ouvrir Planification & Tâches CRON',
    description: 'Accès direct aux tâches CRON et automatisations',
  },
  {
    key: 'backup_now',
    label: 'Ouvrir Sauvegarde & Export 1-clic',
    description: 'Accès direct au panneau Sauvegarde & Restauration complète',
  },
  {
    key: 'open_abandoned_carts',
    label: 'Paniers abandonnés (relances)',
    description: 'Accès direct aux relances automatiques des paniers abandonnés',
  },
  {
    key: 'open_sav',
    label: 'Centre SAV & Retours RMA',
    description: 'Ouvre directement le centre SAV et les demandes de retour',
  },
  {
    key: 'open_seo',
    label: 'SEO Pro & Sitemap',
    description: 'Accès rapide aux réglages SEO et indexation',
  },
  {
    key: 'open_accounting',
    label: 'Comptabilité EBP / Factur-X / FEC',
    description: 'Accès direct à l’espace comptabilité & facturation électronique',
  },
  {
    key: 'open_storefront',
    label: 'Ouvrir la Boutique Vitrine',
    description: 'Bascule immédiatement sur la boutique en ligne',
  },
  {
    key: 'open_tiktok_live_fullscreen',
    label: 'TikTok Live Enchères (Plein écran)',
    description: 'Ouvre directement le cockpit complet Enchères Live TikTok en mode plein écran',
  },
  {
    key: 'refresh_data',
    label: 'Actualiser toutes les données',
    description: 'Recharge les commandes, stocks et modules en direct',
  },
];

export const ADMIN_QUICK_PAGE_PRESETS: Array<{ value: string; label: string }> = [
  { value: 'dashboard', label: 'Tableau de bord' },
  { value: 'orders', label: 'Commandes' },
  { value: 'catalog', label: 'Catalogue › Produits' },
  { value: 'catalog:all_drafts', label: 'Catalogue › Tous les brouillons' },
  { value: 'catalog:categories', label: 'Catalogue › Catégorie & Sous-cat.' },
  { value: 'catalog:combinations', label: 'Catalogue › Déclinaisons & Caractéristiques' },
  { value: 'customers', label: 'Clients' },
  { value: 'documents', label: 'Factures & Documents PDF' },
  { value: 'dropship_suppliers', label: 'Section Fournisseurs' },
  { value: 'dropship_suppliers:supplier_purchases', label: 'Section Fournisseurs › Achat chez Fournisseurs' },
  { value: 'marketplaces_google', label: 'Section Marketplaces' },
  { value: 'sales_tools:promotions', label: 'Outils de ventes › Promotions & Codes' },
  { value: 'sales_tools:newsletter', label: 'Outils de ventes › Newsletter' },
  { value: 'sales_tools:reviews', label: 'Outils de ventes › Évaluations' },
  { value: 'sales_tools:ai', label: 'Outils de ventes › IA / SEO' },
  { value: 'sales_tools:abandoned_carts', label: 'Outils de ventes › Paniers abandonnés' },
  { value: 'sales_tools:stock_alerts', label: 'Outils de ventes › Alertes retour en stock' },
  { value: 'sav', label: 'SAV, Emails & Retours RMA' },
  { value: 'accounting', label: 'Comptabilité EBP & Factur-X' },
  { value: 'modules', label: 'Modules & Extensions' },
  { value: 'settings:company', label: 'Paramétrage › Société' },
  { value: 'settings:email_payments', label: 'Paramétrage › Emails SMTP & Paiements' },
  { value: 'settings:cron', label: 'Paramétrage › Tâches CRON' },
  { value: 'settings:storefront_menus_filters', label: 'Paramétrage › Menus, Filtres SEO & Comparateur' },
  { value: 'settings:storefront_builder', label: 'Paramétrage › Constructeur Vitrine' },
  { value: 'settings:rgpd_cookies', label: 'Paramétrage › RGPD & Bandeau Cookies' },
  { value: 'settings:admin_visual', label: 'Paramétrage › Réglages visuel Admin' },
];

export function isSafeExternalHttpsUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '0.0.0.0' ||
      h.endsWith('.local') ||
      h.startsWith('10.') ||
      h.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function AdminCalculatorModal({ onClose }: { onClose: () => void }) {
  const [expr, setExpr] = useState('');
  const [display, setDisplay] = useState('0');
  const [history, setHistory] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  const safeEvaluate = (raw: string): number | null => {
    const cleaned = raw.replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');
    if (!cleaned || !/^[0-9+\-*/().]+$/.test(cleaned)) return null;
    try {
      // Évaluation arithmétique pure sans accès au scope global (caractères validés par regex stricte)
      const tokens = cleaned.match(/(\d+\.?\d*|\.\d+|[+\-*/()])/g);
      if (!tokens) return null;
      let idx = 0;
      const parseExpr = (): number => {
        let left = parseTerm();
        while (idx < tokens.length && (tokens[idx] === '+' || tokens[idx] === '-')) {
          const op = tokens[idx++];
          const right = parseTerm();
          left = op === '+' ? left + right : left - right;
        }
        return left;
      };
      const parseTerm = (): number => {
        let left = parseFactor();
        while (idx < tokens.length && (tokens[idx] === '*' || tokens[idx] === '/')) {
          const op = tokens[idx++];
          const right = parseFactor();
          if (op === '/' && right === 0) throw new Error('Division par zéro');
          left = op === '*' ? left * right : left / right;
        }
        return left;
      };
      const parseFactor = (): number => {
        if (tokens[idx] === '+') {
          idx++;
          return parseFactor();
        }
        if (tokens[idx] === '-') {
          idx++;
          return -parseFactor();
        }
        if (tokens[idx] === '(') {
          idx++;
          const val = parseExpr();
          if (tokens[idx] === ')') idx++;
          return val;
        }
        const num = Number(tokens[idx++]);
        if (!Number.isFinite(num)) throw new Error('Nombre invalide');
        return num;
      };
      const result = parseExpr();
      if (idx !== tokens.length || !Number.isFinite(result)) return null;
      return Math.round(result * 1_000_000) / 1_000_000;
    } catch {
      return null;
    }
  };

  const handleEqual = () => {
    const res = safeEvaluate(expr || display);
    if (res === null) {
      setDisplay('Erreur');
      return;
    }
    const formatted = String(res);
    setHistory((prev) => [`${expr || display} = ${formatted}`, ...prev].slice(0, 8));
    setDisplay(formatted);
    setExpr(formatted);
  };

  const appendChar = (ch: string) => {
    setExpr((prev) => {
      const base = prev === 'Erreur' ? '' : prev;
      const next = base + ch;
      setDisplay(next);
      return next;
    });
  };

  const applyEcomFactor = (label: string, fn: (n: number) => number) => {
    const cur = safeEvaluate(expr || display);
    if (cur === null) return;
    const res = Math.round(fn(cur) * 100) / 100;
    setHistory((prev) => [`${label}(${cur}) = ${res}`, ...prev].slice(0, 8));
    setDisplay(String(res));
    setExpr(String(res));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Enter') {
        e.preventDefault();
        handleEqual();
      }
      if (/^[0-9+\-*/.()]$/.test(e.key)) {
        e.preventDefault();
        appendChar(e.key);
      }
      if (e.key === 'Backspace') {
        setExpr((prev) => {
          const next = prev.slice(0, -1);
          setDisplay(next || '0');
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const keys = [
    ['C', '(', ')', '÷'],
    ['7', '8', '9', '×'],
    ['4', '5', '6', '-'],
    ['1', '2', '3', '+'],
    ['0', '.', '⌫', '='],
  ];

  return (
    <div className="fixed inset-0 z-[75] bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-3">
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-sm overflow-hidden">
        <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold">
            <Calculator className="w-4 h-4 text-sky-400" />
            <span>Calculatrice E-commerce & Marges</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="bg-slate-950 text-right rounded-lg p-3 border border-slate-800">
            <div className="text-[11px] text-slate-400 font-mono truncate min-h-[16px]">
              {expr || '0'}
            </div>
            <div className="flex items-center justify-between gap-2 mt-1">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(display);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1200);
                }}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
                title="Copier le résultat"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
              <div className="text-2xl font-bold font-mono text-white truncate">{display}</div>
            </div>
          </div>

          {/* Raccourcis métier TVA / Marge */}
          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() => applyEcomFactor('+TVA 20%', (n) => n * 1.2)}
              className="px-1.5 py-1.5 text-[10px] font-semibold bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded cursor-pointer"
            >
              HT→TTC 20%
            </button>
            <button
              type="button"
              onClick={() => applyEcomFactor('-TVA 20%', (n) => n / 1.2)}
              className="px-1.5 py-1.5 text-[10px] font-semibold bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded cursor-pointer"
            >
              TTC→HT 20%
            </button>
            <button
              type="button"
              onClick={() => applyEcomFactor('×1.5', (n) => n * 1.5)}
              className="px-1.5 py-1.5 text-[10px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded cursor-pointer"
            >
              Marge ×1.5
            </button>
            <button
              type="button"
              onClick={() => applyEcomFactor('×2', (n) => n * 2)}
              className="px-1.5 py-1.5 text-[10px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded cursor-pointer"
            >
              Coeff ×2
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {keys.flat().map((k) => {
              const isEq = k === '=';
              const isClear = k === 'C' || k === '⌫';
              const isOp = ['÷', '×', '-', '+', '(', ')'].includes(k);
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    if (k === 'C') {
                      setExpr('');
                      setDisplay('0');
                    } else if (k === '⌫') {
                      setExpr((prev) => {
                        const next = prev.slice(0, -1);
                        setDisplay(next || '0');
                        return next;
                      });
                    } else if (k === '=') {
                      handleEqual();
                    } else {
                      appendChar(k);
                    }
                  }}
                  className={`py-2.5 rounded-lg text-sm font-bold cursor-pointer transition-colors ${
                    isEq
                      ? 'bg-blue-700 hover:bg-blue-800 text-white'
                      : isClear
                        ? 'bg-red-50 hover:bg-red-100 text-red-700 border border-red-200'
                        : isOp
                          ? 'bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-200'
                          : 'bg-white hover:bg-slate-50 text-slate-900 border border-slate-200'
                  }`}
                >
                  {k}
                </button>
              );
            })}
          </div>

          {history.length > 0 && (
            <div className="border-t border-slate-200 pt-2">
              <div className="text-[10px] font-semibold uppercase text-slate-400 mb-1">Historique</div>
              <div className="max-h-24 overflow-y-auto space-y-0.5 text-[11px] font-mono text-slate-600">
                {history.map((h, i) => (
                  <div key={i} className="truncate">
                    {h}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function AdminEmbeddedPageModal({
  title,
  url,
  onClose,
}: {
  title: string;
  url: string;
  onClose: () => void;
}) {
  const [reloadKey, setReloadKey] = useState(0);
  const safe = isSafeExternalHttpsUrl(url);

  return (
    <div className="fixed inset-0 z-[75] bg-slate-950/65 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-6xl h-[86vh] flex flex-col overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Globe className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="text-xs font-bold truncate">{title}</span>
            <span className="hidden sm:inline text-[11px] text-slate-400 font-mono truncate">{url}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="p-1.5 rounded hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              title="Recharger"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            {safe && (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-white text-[11px] font-medium inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3 h-3" />
                <span className="hidden sm:inline">Ouvrir hors cadre</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              title="Fermer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {!safe ? (
          <div className="flex-1 flex items-center justify-center p-8 text-center">
            <div className="max-w-md space-y-2">
              <p className="text-sm font-bold text-red-700">URL externe refusée pour raison de sécurité</p>
              <p className="text-xs text-slate-600">
                Seules les adresses publiques sécurisées commençant par <code>https://</code> peuvent être intégrées dans le logiciel.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex-1 relative bg-slate-50">
            <iframe
              key={reloadKey}
              src={url}
              title={title}
              sandbox="allow-scripts allow-forms allow-same-origin allow-popups"
              referrerPolicy="no-referrer"
              className="w-full h-full border-0 bg-white"
            />
            <div className="absolute bottom-2 right-2 bg-slate-900/80 text-white text-[10px] px-2.5 py-1 rounded pointer-events-none">
              Si le site bloque l’affichage intégré, cliquez sur « Ouvrir hors cadre »
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminShortcutsManagerModal({
  shortcuts,
  menuItems,
  currentAdminLocation,
  currentAdminLabel,
  onSave,
  onClose,
}: {
  shortcuts: AdminShortcutItem[];
  menuItems: AdminMenuItemConfig[];
  currentAdminLocation: string;
  currentAdminLabel: string;
  onSave: (next: AdminShortcutItem[]) => Promise<void>;
  onClose: () => void;
}) {
  const [list, setList] = useState<AdminShortcutItem[]>(() =>
    shortcuts.map((s) => ({
      kind: 'admin_page',
      position: 'right',
      ...s,
    }))
  );
  const [saving, setSaving] = useState(false);

  // Formulaire ajout rapide
  const [newLabel, setNewLabel] = useState('');
  const [newKind, setNewKind] = useState<NonNullable<AdminShortcutItem['kind']>>('admin_page');
  const [newPosition, setNewPosition] = useState<NonNullable<AdminShortcutItem['position']>>('right');
  const [newAdminUrl, setNewAdminUrl] = useState(currentAdminLocation || 'orders');
  const [newActionKey, setNewActionKey] = useState<NonNullable<AdminShortcutItem['actionKey']>>('run_cron_all');
  const [newExternalUrl, setNewExternalUrl] = useState('https://');
  const [newColor, setNewColor] = useState('#1D4ED8');

  const handleAdd = () => {
    const label =
      newLabel.trim() ||
      (newKind === 'calculator'
        ? 'Calculatrice'
        : newKind === 'software_action'
          ? ADMIN_SOFTWARE_ACTIONS.find((a) => a.key === newActionKey)?.label || 'Action'
          : newKind === 'external_embed'
            ? 'Page externe'
            : currentAdminLabel || 'Raccourci');

    if (newKind === 'external_embed' && !isSafeExternalHttpsUrl(newExternalUrl)) {
      return;
    }

    const item: AdminShortcutItem = {
      id: `sc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label,
      kind: newKind,
      position: newPosition,
      targetSection: newKind === 'admin_page' ? newAdminUrl.trim() : undefined,
      adminUrl: newKind === 'admin_page' ? newAdminUrl.trim() : undefined,
      actionKey: newKind === 'software_action' ? newActionKey : undefined,
      externalUrl: newKind === 'external_embed' ? newExternalUrl.trim() : undefined,
      color: newColor,
      visible: true,
    };
    setList((prev) => [...prev, item]);
    setNewLabel('');
  };

  const moveItem = (index: number, delta: number) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= list.length) return;
    const copy = [...list];
    const [el] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, el);
    setList(copy);
  };

  const handlePersist = async () => {
    setSaving(true);
    try {
      await onSave(list);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[75] bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-3">
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-400" />
            <div>
              <h3 className="text-sm font-bold">Raccourcis rapides Administration</h3>
              <p className="text-[11px] text-slate-300">
                Ajoutez des boutons vers une page admin, la calculatrice, une fonction (CRON…) ou une page externe intégrée.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* Création d'un raccourci */}
          <div className="p-4 rounded-lg border border-blue-200 bg-blue-50/40 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-slate-900">Nouveau raccourci</div>
              <button
                type="button"
                onClick={() => {
                  setNewKind('admin_page');
                  setNewAdminUrl(currentAdminLocation);
                  setNewLabel(currentAdminLabel);
                }}
                className="px-2.5 py-1 rounded bg-white border border-blue-300 text-blue-800 font-semibold text-[11px] hover:bg-blue-50 cursor-pointer"
              >
                Utiliser la page actuelle ({currentAdminLabel})
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Nom du raccourci</label>
                <input
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="Ex: Commandes, Calculatrice, CRON..."
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Type d’action</label>
                <select
                  value={newKind}
                  onChange={(e) => setNewKind(e.target.value as any)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="admin_page">Page admin (lien / écran)</option>
                  <option value="calculator">Calculatrice intégrée</option>
                  <option value="software_action">Fonction du logiciel (CRON, Sauvegarde…)</option>
                  <option value="external_embed">Page externe affichée dans le logiciel</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Position (autour recherche)</label>
                <select
                  value={newPosition}
                  onChange={(e) => setNewPosition(e.target.value as any)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="top">En haut de la recherche (barre dédiée)</option>
                  <option value="left">À gauche de la recherche</option>
                  <option value="right">À droite de la recherche</option>
                </select>
              </div>
            </div>

            {newKind === 'admin_page' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Choisir un écran admin
                  </label>
                  <select
                    value={newAdminUrl}
                    onChange={(e) => setNewAdminUrl(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <optgroup label="Écrans rapides">
                      {ADMIN_QUICK_PAGE_PRESETS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Menus personnalisés & natifs">
                      {menuItems.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} ({m.group})
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Ou saisir le lien de la page admin
                  </label>
                  <input
                    value={newAdminUrl}
                    onChange={(e) => setNewAdminUrl(e.target.value)}
                    placeholder="ex: settings:cron ou orders ou /?admin=catalog"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono text-[11px]"
                  />
                </div>
              </div>
            )}

            {newKind === 'software_action' && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Fonction du logiciel</label>
                <select
                  value={newActionKey}
                  onChange={(e) => setNewActionKey(e.target.value as any)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  {ADMIN_SOFTWARE_ACTIONS.map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.label} — {a.description}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {newKind === 'external_embed' && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  URL externe HTTPS à afficher dans le logiciel
                </label>
                <input
                  type="url"
                  value={newExternalUrl}
                  onChange={(e) => setNewExternalUrl(e.target.value)}
                  placeholder="https://exemple.com/outil"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white font-mono text-[11px]"
                />
                {newExternalUrl && !isSafeExternalHttpsUrl(newExternalUrl) && (
                  <p className="text-[11px] text-red-600 mt-1">
                    Veuillez saisir une adresse publique valide commençant par https://
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <label className="text-[11px] font-semibold text-slate-700">Couleur accent :</label>
                <input
                  type="color"
                  value={newColor}
                  onChange={(e) => setNewColor(e.target.value)}
                  className="w-7 h-7 rounded border border-slate-300 cursor-pointer"
                />
              </div>
              <button
                type="button"
                onClick={handleAdd}
                disabled={newKind === 'external_embed' && !isSafeExternalHttpsUrl(newExternalUrl)}
                className="px-3.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ajouter à la liste</span>
              </button>
            </div>
          </div>

          {/* Liste des raccourcis existants */}
          <div className="space-y-2">
            <div className="font-bold text-slate-800">Raccourcis configurés ({list.length})</div>
            {list.length === 0 ? (
              <p className="text-slate-500 py-4 text-center border border-dashed border-slate-300 rounded-lg">
                Aucun raccourci pour le moment. Créez votre premier bouton ci-dessus.
              </p>
            ) : (
              list.map((item, idx) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 flex flex-wrap items-center gap-2"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.color || '#1D4ED8' }}
                  />
                  <input
                    value={item.label}
                    onChange={(e) =>
                      setList((prev) =>
                        prev.map((x) => (x.id === item.id ? { ...x, label: e.target.value } : x))
                      )
                    }
                    className="px-2 py-1 border border-slate-300 rounded bg-white font-semibold w-36"
                  />
                  <select
                    value={item.position || 'right'}
                    onChange={(e) =>
                      setList((prev) =>
                        prev.map((x) => (x.id === item.id ? { ...x, position: e.target.value as any } : x))
                      )
                    }
                    className="px-2 py-1 border border-slate-300 rounded bg-white text-[11px]"
                  >
                    <option value="top">En haut</option>
                    <option value="left">À gauche</option>
                    <option value="right">À droite</option>
                  </select>
                  <span className="text-[11px] text-slate-600 font-mono truncate max-w-[180px]">
                    {item.kind === 'calculator'
                      ? 'Calculatrice'
                      : item.kind === 'software_action'
                        ? `Action: ${item.actionKey}`
                        : item.kind === 'external_embed'
                          ? item.externalUrl
                          : item.adminUrl || item.targetSection || item.target}
                  </span>
                  <div className="ml-auto flex items-center gap-1">
                    <label className="inline-flex items-center gap-1 text-[11px] mr-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={item.visible !== false}
                        onChange={(e) =>
                          setList((prev) =>
                            prev.map((x) => (x.id === item.id ? { ...x, visible: e.target.checked } : x))
                          )
                        }
                      />
                      Actif
                    </label>
                    <button
                      type="button"
                      onClick={() => moveItem(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 text-slate-500 hover:bg-slate-200 rounded disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveItem(idx, 1)}
                      disabled={idx === list.length - 1}
                      className="p-1 text-slate-500 hover:bg-slate-200 rounded disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setList((prev) => prev.filter((x) => x.id !== item.id))}
                      className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-md cursor-pointer"
          >
            Fermer
          </button>
          <button
            type="button"
            onClick={handlePersist}
            disabled={saving}
            className="px-4 py-1.5 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Enregistrement…' : 'Enregistrer les raccourcis'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function ShortcutChipIcon({
  kind,
  actionKey,
}: {
  kind?: AdminShortcutItem['kind'];
  actionKey?: AdminShortcutItem['actionKey'];
}) {
  if (actionKey === 'open_tiktok_live_fullscreen') {
    return <TikTokLogo className="w-3.5 h-3.5 shrink-0 text-black" />;
  }
  if (kind === 'calculator') return <Calculator className="w-3.5 h-3.5 shrink-0" />;
  if (kind === 'software_action') return <Clock className="w-3.5 h-3.5 shrink-0" />;
  if (kind === 'external_embed') return <Globe className="w-3.5 h-3.5 shrink-0" />;
  return <Link2 className="w-3.5 h-3.5 shrink-0" />;
}
