import React from 'react';
import { Sparkles, CheckCircle2, PackageCheck, Shield, X } from 'lucide-react';
import { formatDateFr } from '../lib/dateFormat.ts';

export interface SoftwareUpdateNoticePayload {
  id: string;
  version: string;
  scope?: 'software' | 'modules' | 'both';
  title?: string;
  summary?: string;
  features?: string[];
  moduleUpdates?: Array<{ name: string; version: string; note?: string }>;
  detectedAt?: string;
  appliedAt?: string;
  appliedAutomatically?: boolean;
}

interface SoftwareUpdateInfoModalProps {
  notice: SoftwareUpdateNoticePayload;
  isSuperAdmin: boolean;
  acknowledging?: boolean;
  onAcknowledge: () => void;
  onOpenSuperAdminSettings?: () => void;
}

/**
 * Modale informative de mise à jour (affichée à chaque employé lors d'une nouvelle version détectée).
 * Pure lecture seule : aucun employé ne peut empêcher la mise à jour ni revenir en arrière.
 * Le contrôle et le rollback restent strictement réservés au Super Administrateur dans Paramétrage.
 */
export const SoftwareUpdateInfoModal: React.FC<SoftwareUpdateInfoModalProps> = ({
  notice,
  isSuperAdmin,
  acknowledging = false,
  onAcknowledge,
  onOpenSuperAdminSettings,
}) => {
  const scopeLabel =
    notice.scope === 'software'
      ? 'Logiciel principal'
      : notice.scope === 'modules'
        ? 'Modules'
        : 'Logiciel & Modules';

  const features = Array.isArray(notice.features) ? notice.features.filter(Boolean) : [];
  const moduleUpdates = Array.isArray(notice.moduleUpdates) ? notice.moduleUpdates : [];

  return (
    <div
      className="fixed inset-0 z-[85] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="software-update-modal-title"
    >
      <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        {/* En-tête compact informatif */}
        <div className="bg-gradient-to-r from-slate-900 to-blue-950 text-white px-5 py-4 flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-bold">
                <Sparkles className="w-3 h-3" />
                <span>Mise à jour appliquée</span>
              </span>
              <span className="font-mono text-xs font-bold text-blue-200">v{notice.version}</span>
              <span className="text-[10px] text-slate-300">· {scopeLabel}</span>
            </div>
            <h3 id="software-update-modal-title" className="text-sm font-bold leading-snug">
              Une mise à jour de votre logiciel et/ou de vos modules a été détectée (v{notice.version})
            </h3>
          </div>
          <button
            type="button"
            disabled={acknowledging}
            onClick={onAcknowledge}
            aria-label="Fermer la fenêtre informative"
            className="text-slate-300 hover:text-white p-1 rounded cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Contenu défilable : message + liste globale des nouveautés logiciel & modules */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs text-slate-700">
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-bold">Le logiciel a été mis à jour automatiquement.</p>
              <p className="text-emerald-800 leading-relaxed">
                {notice.summary ||
                  `Votre espace passe en version v${notice.version} avec les dernières améliorations et correctifs.`}
              </p>
            </div>
          </div>

          {features.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Nouvelles fonctionnalités & améliorations
              </div>
              <ul className="space-y-1.5">
                {features.map((feat, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-slate-700 leading-relaxed">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0 mt-1.5" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {moduleUpdates.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <PackageCheck className="w-3.5 h-3.5 text-indigo-600" />
                <span>Modules mis à jour</span>
              </div>
              <div className="space-y-1.5">
                {moduleUpdates.map((mod, idx) => (
                  <div
                    key={idx}
                    className="px-3 py-2 rounded-md bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900">{mod.name}</div>
                      {mod.note && <div className="text-[11px] text-slate-500">{mod.note}</div>}
                    </div>
                    <span className="font-mono text-[11px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded shrink-0">
                      v{mod.version}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <p className="text-[11px] text-slate-500 pt-1">
            Cette fenêtre est affichée à titre informatif uniquement.
          </p>
        </div>

        {/* Pied de modale : uniquement bouton d'acquittement (et lien Paramètres réservé au Super Admin) */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          {isSuperAdmin && onOpenSuperAdminSettings ? (
            <button
              type="button"
              disabled={acknowledging}
              onClick={onOpenSuperAdminSettings}
              className="text-[11px] font-semibold text-slate-600 hover:text-blue-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Réglages & Rollback (Super Admin)</span>
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">
              {notice.appliedAt ? `Appliquée le ${formatDateFr(notice.appliedAt)}` : ''}
            </span>
          )}
          <button
            type="button"
            disabled={acknowledging}
            onClick={onAcknowledge}
            className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md cursor-pointer disabled:opacity-50"
          >
            {acknowledging ? 'Fermeture…' : 'J’ai pris connaissance'}
          </button>
        </div>
      </div>
    </div>
  );
};
