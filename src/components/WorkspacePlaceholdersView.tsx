import React from 'react';
import { Mail, CalendarClock, LifeBuoy, Settings } from 'lucide-react';
import type { BootstrapData } from '../types/erp.ts';

interface Props {
  section: 'email' | 'planning' | 'sav';
  data: BootstrapData;
  onOpenSettings: () => void;
}

export function WorkspacePlaceholdersView({ section, data, onOpenSettings }: Props) {
  const cfg = (data.company?.workspaceModulesConfig || {}) as Record<string, any>;

  const meta = {
    email: {
      title: 'Messagerie Email centralisée',
      subtitle: 'Boîte de réception client & fournisseurs (IMAP / SMTP) — prête pour l’intégration complète.',
      icon: Mail,
      config: cfg.email || {},
      summary: [
        { label: 'Serveur IMAP', value: cfg.email?.imapHost || 'Non configuré' },
        { label: 'Serveur SMTP', value: cfg.email?.smtpHost || 'Non configuré' },
        { label: 'Signature par défaut', value: cfg.email?.signature || 'Non renseignée' },
      ],
    },
    planning: {
      title: 'Planning & Tâches d’équipe',
      subtitle: 'Suivi des préparations colis, relances fournisseurs et tâches planifiées par employé.',
      icon: CalendarClock,
      config: cfg.planning || {},
      summary: [
        { label: 'Vue par défaut', value: cfg.planning?.defaultView || 'Semaine' },
        { label: 'Horaires ouvrés', value: cfg.planning?.workHours || '09:00 - 18:00' },
        { label: 'Rappels automatiques', value: cfg.planning?.autoReminders ? 'Activés' : 'Désactivés' },
      ],
    },
    sav: {
      title: 'SAV & Réclamations clients',
      subtitle: 'Gestion des tickets retour, litiges transporteurs et remboursements reliés aux commandes.',
      icon: LifeBuoy,
      config: cfg.sav || {},
      summary: [
        { label: 'Délai cible SLA', value: `${cfg.sav?.slaHours || 24} heures` },
        { label: 'Adresse retour SAV', value: cfg.sav?.returnAddress || data.company?.address || 'Adresse société' },
        { label: 'Accusé réception auto', value: cfg.sav?.autoAck ? 'Activé' : 'Désactivé' },
      ],
    },
  }[section];

  const Icon = meta.icon;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{meta.title}</h1>
          <p className="text-xs text-slate-500 mt-0.5">{meta.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="px-3.5 py-2 text-xs font-medium bg-blue-700 hover:bg-blue-800 text-white rounded inline-flex items-center gap-1.5"
        >
          <Settings className="w-3.5 h-3.5" />
          Configurer dans Paramétrage
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {meta.summary.map((item) => (
          <div key={item.label} className="bg-white border border-slate-200 rounded-md p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{item.label}</p>
            <p className="text-sm font-semibold text-slate-900 mt-1">{item.value}</p>
          </div>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-md p-8 text-center space-y-3">
        <div className="w-11 h-11 rounded-md bg-blue-50 text-blue-700 flex items-center justify-center mx-auto">
          <Icon className="w-5 h-5" />
        </div>
        <h2 className="text-sm font-semibold text-slate-900">Espace réservé — Prêt à être déployé</h2>
        <p className="text-xs text-slate-500 max-w-lg mx-auto leading-relaxed">
          Ce menu dédié et son onglet de paramétrage sont déjà intégrés à l’architecture du logiciel. Vous pouvez ajuster dès maintenant ses paramètres initiaux dans le menu Paramétrage avant le développement complet de ce module.
        </p>
      </div>
    </div>
  );
}
