import React from 'react';
import { Film, X } from 'lucide-react';
import type { BootstrapData } from '../types/erp.ts';
import type { DeleteRequest } from './ConfirmDeleteModal.tsx';
import { AiVideoStudioView } from './AiVideoStudioView.tsx';

interface Props {
  open: boolean;
  onClose: () => void;
  data: BootstrapData;
  initialProjectId?: number | null;
  lockedProductId?: number | null;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error') => void;
  requestDelete: (req: DeleteRequest) => void;
  canWrite: boolean;
  canDelete: boolean;
}

export const VideoStudioModal: React.FC<Props> = ({
  open,
  onClose,
  data,
  initialProjectId = null,
  lockedProductId = null,
  onRefresh,
  onToast,
  requestDelete,
  canWrite,
  canDelete,
}) => {
  if (!open) return null;

  const lockedProduct =
    lockedProductId != null ? data.products.find((p) => p.id === lockedProductId) || null : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-slate-50 rounded-xl border border-slate-200 w-full max-w-[1380px] max-h-[95vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3 bg-[#1E293B] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded bg-violet-600 flex items-center justify-center shrink-0">
              <Film className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold truncate">
                {initialProjectId ? 'Édition Vidéo Produit' : 'Création Vidéo Produit'}
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                {lockedProduct
                  ? `Associée directement au produit : ${lockedProduct.name} (${lockedProduct.sku})`
                  : 'Choisissez un produit associé par SKU/nom ou créez en mode libre'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded cursor-pointer"
            title="Fermer la fenêtre vidéo"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <AiVideoStudioView
            data={data}
            initialProjectId={initialProjectId}
            initialProductId={lockedProductId}
            lockProduct={lockedProductId != null}
            onSavedOrFinalized={onClose}
            onRefresh={onRefresh}
            onToast={onToast}
            requestDelete={requestDelete}
            canWrite={canWrite}
            canDelete={canDelete}
          />
        </div>
      </div>
    </div>
  );
};
