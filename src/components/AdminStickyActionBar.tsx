import React from 'react';

export interface StickyActionBarGroup {
  key: string;
  label?: string;
  className?: string;
  dividerClassName?: string;
  mobileFirst?: boolean;
  content: React.ReactNode;
}

interface AdminStickyActionBarProps {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  groups?: StickyActionBarGroup[];
  children?: React.ReactNode;
}

/**
 * Bandeau d'actions fixe en bas de l'écran d'administration (standard du logiciel).
 * Reste toujours visible au défilement et s'adapte aux navigateurs mobiles.
 */
export const AdminStickyActionBar: React.FC<AdminStickyActionBarProps> = ({
  title,
  subtitle,
  badge,
  groups,
  children,
}) => {
  const visibleGroups = (groups || []).filter((g) => Boolean(g.content));

  return (
    <>
      {/* Espaceur pour éviter que le bandeau fixe ne recouvre le bas de la page */}
      <div className="h-28 sm:h-20 print:hidden" aria-hidden="true" />

      <div
        role="region"
        aria-label="Barre d'actions rapide"
        className="fixed bottom-0 left-0 right-0 lg:left-56 z-30 bg-white/95 backdrop-blur-md border-t-2 border-slate-300 shadow-[0_-8px_24px_-8px_rgba(15,23,42,0.2)] print:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="max-w-[1440px] mx-auto px-3 sm:px-5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          {/* Infos page / fiche en cours d'édition */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                {title}
              </span>
              {badge && <div className="shrink-0">{badge}</div>}
            </div>
            {subtitle && (
              <div className="text-[11px] text-slate-500 truncate mt-0.5">
                {subtitle}
              </div>
            )}
          </div>

          {/* Groupes de boutons à droite (défilement horizontal propre sur mobile ; ordre mobile personnalisable sans changer le desktop) */}
          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-0.5 sm:pb-0 -mx-1 px-1 sm:mx-0 sm:px-0 shrink-0 max-w-full">
            {visibleGroups.length > 0
              ? visibleGroups.map((group, idx) => (
                  <React.Fragment key={group.key}>
                    {idx > 0 && (
                      <div
                        className={`h-6 w-px bg-slate-200 shrink-0 mx-0.5 hidden sm:block ${group.dividerClassName || ''}`}
                        aria-hidden="true"
                      />
                    )}
                    <div
                      className={`flex items-center gap-1.5 shrink-0 ${
                        group.mobileFirst ? 'order-first sm:order-none pr-1.5 sm:pr-0 border-r sm:border-r-0 border-slate-200' : 'order-2 sm:order-none'
                      } ${group.className || ''}`}
                      title={group.label}
                    >
                      {group.content}
                    </div>
                  </React.Fragment>
                ))
              : children}
          </div>
        </div>
      </div>
    </>
  );
};
