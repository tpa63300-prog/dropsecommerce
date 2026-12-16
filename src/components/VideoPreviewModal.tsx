import React, { useState } from 'react';
import { ExternalLink, Film, Play, X } from 'lucide-react';
import type { VideoSceneItem } from '../types/erp.ts';

export interface PreviewableVideo {
  title: string;
  url: string;
  sourceType?: string;
  posterUrl?: string;
  hookText?: string;
  ctaText?: string;
  priceLabel?: string;
  brandColor?: string;
  scenes?: VideoSceneItem[];
}

export function getSafeVideoEmbedUrl(url: string): string | null {
  const trimmed = (url || '').trim();
  if (!trimmed) return null;
  const ytMatch = trimmed.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{6,15})/
  );
  if (ytMatch) {
    return `https://www.youtube.com/embed/${ytMatch[1]}`;
  }
  const vimeoMatch = trimmed.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch) {
    return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
  }
  return null;
}

export function isSafePlayableUrl(url: string): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed || trimmed.startsWith('ai_studio_project:')) return false;
  if (trimmed.startsWith('/') || trimmed.startsWith('data:video/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

interface Props {
  video: PreviewableVideo | null;
  onClose: () => void;
}

export const VideoPreviewModal: React.FC<Props> = ({ video, onClose }) => {
  const [sceneIdx, setSceneIdx] = useState(0);

  if (!video) return null;

  const embedUrl = getSafeVideoEmbedUrl(video.url);
  const directPlayable = isSafePlayableUrl(video.url);
  const isNativeVideoFile =
    directPlayable &&
    (video.sourceType === 'server_file' ||
      video.url.startsWith('data:video/') ||
      /\.(mp4|webm|ogg|mov)(\?|$)/i.test(video.url));
  const scenes = Array.isArray(video.scenes) ? video.scenes : [];
  const activeScene = scenes[sceneIdx] || scenes[0];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Film className="w-4 h-4 text-violet-400 shrink-0" />
            <h3 className="text-sm font-semibold truncate">{video.title || 'Aperçu vidéo produit'}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-300 hover:text-white rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 bg-slate-50">
          {embedUrl ? (
            <div className="aspect-video w-full rounded-lg overflow-hidden bg-black">
              <iframe
                src={embedUrl}
                title={video.title}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          ) : isNativeVideoFile ? (
            <video
              src={video.url}
              poster={video.posterUrl || undefined}
              controls
              className="w-full rounded-lg max-h-[420px] bg-black"
            />
          ) : scenes.length > 0 ? (
            <div className="space-y-3">
              <div
                className="relative rounded-lg overflow-hidden aspect-video flex flex-col justify-between p-4 text-white border border-slate-800"
                style={{ backgroundColor: activeScene?.bgColor || '#0F172A' }}
              >
                {activeScene?.mediaUrl && (
                  <img
                    src={activeScene.mediaUrl}
                    alt={activeScene.title || video.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-70"
                  />
                )}
                <div className="relative z-10 flex items-center justify-between gap-2">
                  {video.hookText && (
                    <span className="px-2.5 py-1 rounded bg-slate-950/80 text-amber-300 text-xs font-bold">
                      {video.hookText}
                    </span>
                  )}
                  {activeScene?.badgeText && (
                    <span
                      className="px-2.5 py-1 rounded text-[11px] font-bold uppercase text-white"
                      style={{ backgroundColor: video.brandColor || '#2563EB' }}
                    >
                      {activeScene.badgeText}
                    </span>
                  )}
                </div>
                <div className="relative z-10 space-y-1.5 bg-gradient-to-t from-slate-950/90 via-slate-950/60 to-transparent -m-4 p-4 pt-10">
                  {video.priceLabel && (
                    <span className="inline-block px-2 py-0.5 rounded bg-emerald-600 text-white text-xs font-bold">
                      {video.priceLabel}
                    </span>
                  )}
                  <div className="text-sm font-bold">{activeScene?.caption || activeScene?.title}</div>
                  {activeScene?.voiceText && (
                    <p className="text-xs text-slate-200 italic">« {activeScene.voiceText} »</p>
                  )}
                  {video.ctaText && (
                    <div
                      className="inline-block mt-1 px-3 py-1 rounded text-xs font-bold text-white"
                      style={{ backgroundColor: video.brandColor || '#2563EB' }}
                    >
                      {video.ctaText}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {scenes.map((sc, i) => (
                  <button
                    key={sc.id || i}
                    type="button"
                    onClick={() => setSceneIdx(i)}
                    className={`px-2.5 py-1 rounded text-xs font-semibold border cursor-pointer ${
                      i === sceneIdx
                        ? 'bg-violet-600 text-white border-violet-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Play className="w-3 h-3 inline mr-1" />
                    Scène {i + 1} ({sc.durationSec || 3}s)
                  </button>
                ))}
              </div>
            </div>
          ) : directPlayable ? (
            <div className="p-6 bg-white rounded-lg border border-slate-200 text-center space-y-3">
              {video.posterUrl && (
                <img
                  src={video.posterUrl}
                  alt={video.title}
                  referrerPolicy="no-referrer"
                  className="max-h-52 mx-auto rounded object-cover border border-slate-200"
                />
              )}
              <div className="text-xs text-slate-600 break-all">{video.url}</div>
              <a
                href={video.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Ouvrir la vidéo dans un nouvel onglet</span>
              </a>
            </div>
          ) : (
            <div className="p-6 bg-white rounded-lg border border-slate-200 text-center text-xs text-slate-500">
              Aperçu vidéo Studio enregistré pour ce produit.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
