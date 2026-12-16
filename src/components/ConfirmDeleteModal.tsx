import React from 'react';
import { AlertTriangle, ShieldAlert, Trash2, X } from 'lucide-react';

export interface DeleteRequest {
  title: string;
  itemName: string;
  description?: string;
  canDelete: boolean;
  roleName?: string;
  onConfirm: () => Promise<void> | void;
}

interface Props {
  request: DeleteRequest | null;
  busy?: boolean;
  onClose: () => void;
  onExecute: () => Promise<void>;
}

export function ConfirmDeleteModal({ request, busy = false, onClose, onExecute }: Props) {
  if (!request) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-md border border-slate-200 max-w-md w-full overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {request.canDelete ? (
              <div className="w-8 h-8 rounded bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
            ) : (
              <div className="w-8 h-8 rounded bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-4 h-4" />
              </div>
            )}
            <h3 className="text-sm font-semibold text-slate-900">
              {request.canDelete ? request.title : 'Suppression non autorisée'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="p-1 text-slate-400 hover:text-slate-600 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          {request.canDelete ? (
            <>
              <p className="text-sm text-slate-700 leading-relaxed">
                Êtes-vous sûr de vouloir supprimer <span className="font-semibold text-slate-900">« {request.itemName} »</span> ?
              </p>
              <p className="text-xs text-slate-500">
                {request.description || 'Cette action est définitive et enregistrée dans les logs employés.'}
              </p>
            </>
          ) : (
            <div className="p-3.5 rounded bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1.5">
              <p className="font-semibold">Droits insuffisants pour supprimer cet élément.</p>
              <p>
                Votre rôle actuel (<span className="font-semibold">{request.roleName || 'Employé'}</span>) ne dispose pas de la permission de suppression sur cette section. Veuillez contacter un Super Administrateur si cette suppression est nécessaire.
              </p>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
          >
            {request.canDelete ? 'Non, annuler' : 'Fermer'}
          </button>
          {request.canDelete && (
            <button
              type="button"
              onClick={onExecute}
              disabled={busy}
              className="px-3.5 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {busy ? 'Suppression...' : 'Oui, supprimer'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
