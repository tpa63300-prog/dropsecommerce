import React, { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileText,
  Film,
  X,
  XCircle,
} from 'lucide-react';
import type { DetectedSupplierMediaItem } from '../lib/supplierMediaDetector.ts';
import { getSafeVideoEmbedUrl, isSafePlayableUrl } from './VideoPreviewModal.tsx';

interface Props {
  open: boolean;
  productName: string;
  items: DetectedSupplierMediaItem[];
  onClose: () => void;
  onConfirmItem: (item: DetectedSupplierMediaItem) => Promise<void> | void;
  onIgnoreItem: (item: DetectedSupplierMediaItem) => void;
}

export const SupplierMediaDetectionModal: React.FC<Props> = ({
  open,
  productName,
  items,
  onClose,
  onConfirmItem,
  onIgnoreItem,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!open || items.length === 0) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 bg-amber-950 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertCircle className="w-5 h-5 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">
                Fichiers fournisseur détectés à vérifier ({items.length})
              </h3>
              <p className="text-[11px] text-amber-200 truncate">
                Produit : {productName || 'Produit en cours de préparation'} — Prévisualisez avant classement en brouillon
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-amber-200 hover:text-white rounded cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 bg-slate-50 flex-1">
          <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
            Vérifiez chaque fichier détecté ci-dessous. Si vous validez, le fichier sera automatiquement déplacé/téléchargé dans la section dédiée du produit en <strong>mode brouillon</strong> (et accessible dans <strong>Tous les brouillons</strong>), donc <strong>invisible côté boutique</strong> même si vous activez le produit, jusqu’à ce que vous le finalisiez plus tard.
          </div>

          {items.map((item) => {
            const isManual = item.kind === 'manual';
            const embedUrl = item.previewType === 'video' ? getSafeVideoEmbedUrl(item.url) : null;
            const playable = isSafePlayableUrl(item.url);
            const isNativeVideo =
              item.previewType === 'video' &&
              playable &&
              (item.url.startsWith('data:video/') || /\.(mp4|webm|ogg|mov)(\?|$)/i.test(item.url));
            const isBusy = busyId === item.id;

            return (
              <div
                key={item.id}
                className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs"
              >
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold border ${
                        isManual
                          ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                          : 'bg-violet-50 text-violet-800 border-violet-200'
                      }`}
                    >
                      {isManual ? <BookOpen className="w-3.5 h-3.5" /> : <Film className="w-3.5 h-3.5" />}
                      <span>{isManual ? 'Mode d’emploi détecté' : 'Vidéo de démonstration détectée'}</span>
                    </span>
                    <span className="text-xs font-semibold text-slate-900 truncate">{item.title}</span>
                  </div>
                  <span className="text-[11px] text-slate-500">{item.reason}</span>
                </div>

                <div className="p-4 space-y-3">
                  {/* Prévisualisation visuelle */}
                  {item.previewType === 'image' ? (
                    <div className="bg-slate-100 rounded-lg p-2 flex items-center justify-center border border-slate-200">
                      <img
                        src={item.url}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="max-h-64 rounded object-contain"
                      />
                    </div>
                  ) : item.previewType === 'video' ? (
                    embedUrl ? (
                      <div className="aspect-video w-full max-h-64 rounded overflow-hidden bg-black">
                        <iframe
                          src={embedUrl}
                          title={item.title}
                          className="w-full h-full border-0"
                          allowFullScreen
                        />
                      </div>
                    ) : isNativeVideo ? (
                      <video
                        src={item.url}
                        controls
                        className="w-full max-h-64 rounded bg-black"
                      />
                    ) : (
                      <div className="p-4 rounded bg-slate-100 border border-slate-200 flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <Film className="w-5 h-5 text-violet-600 shrink-0" />
                          <span className="font-mono text-slate-700 truncate">{item.url}</span>
                        </div>
                        {playable && (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-300 rounded text-blue-700 font-semibold shrink-0 hover:bg-blue-50"
                          >
                            <span>Ouvrir</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    )
                  ) : (
                    <div className="p-4 rounded bg-slate-100 border border-slate-200 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-5 h-5 text-indigo-600 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800">{item.title}</div>
                          <div className="font-mono text-[11px] text-slate-500 truncate">{item.url}</div>
                        </div>
                      </div>
                      {playable && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-300 rounded text-blue-700 font-semibold shrink-0 hover:bg-blue-50"
                        >
                          <span>Prévisualiser le document</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  )}

                  {/* Boutons de décision */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <span className="text-[11px] text-slate-600">
                      Confirmez-vous qu’il s’agit bien {isManual ? 'd’un mode d’emploi' : 'd’une vidéo de démonstration'} de ce produit ?
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onIgnoreItem(item)}
                        className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5 text-slate-400" />
                        <span>Ignorer</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyId(item.id);
                          try {
                            await onConfirmItem(item);
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className={`px-3.5 py-1.5 text-white rounded text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                          isManual
                            ? 'bg-indigo-700 hover:bg-indigo-800'
                            : 'bg-violet-700 hover:bg-violet-800'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {isBusy
                            ? 'Enregistrement...'
                            : isManual
                              ? 'Valider → Ranger en Mode d’emploi (Brouillon)'
                              : 'Valider → Ranger en Vidéo (Brouillon)'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-5 py-3 bg-white border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 border border-slate-300 text-slate-700 hover:bg-slate-50 rounded text-xs font-semibold cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
