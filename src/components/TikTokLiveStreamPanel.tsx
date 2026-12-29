import React, { useMemo, useState } from 'react';
import {
  Copy,
  ExternalLink,
  Gavel,
  Link2,
  MessageSquare,
  MonitorPlay,
  Radio,
  Save,
  Send,
  Trash2,
  Tv,
  Users,
} from 'lucide-react';

export interface LiveChatMessageItem {
  id: string;
  handle: string;
  nickname: string;
  message: string;
  type: 'comment' | 'bid' | 'question' | 'gift' | 'join' | 'order';
  detectedAmountEur: number | null;
  source: 'webhook' | 'moderator';
  createdAt: string;
}

interface Props {
  tiktokHandle: string;
  overlayUrl: string;
  messages: LiveChatMessageItem[];
  viewerCount: number;
  lastWebhookAt: string | null;
  canWrite: boolean;
  darkSurface?: boolean;
  onSaveConnection: (handle: string, overlayUrl: string) => Promise<void>;
  onSendModeratorMessage: (handle: string, message: string, amountEur?: number | null) => Promise<void>;
  onClearMessages: () => Promise<void>;
  onSelectBuyerForAuction: (handle: string, amountEur?: number | null) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

type PanelView = 'chat' | 'overlay' | 'connect';

function isSafeHttpsUrl(raw: string): boolean {
  const s = raw.trim();
  if (!s) return false;
  try {
    const u = new URL(s);
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

export const TikTokLiveStreamPanel: React.FC<Props> = ({
  tiktokHandle,
  overlayUrl,
  messages,
  viewerCount,
  lastWebhookAt,
  canWrite,
  darkSurface = false,
  onSaveConnection,
  onSendModeratorMessage,
  onClearMessages,
  onSelectBuyerForAuction,
  onToast,
}) => {
  const [view, setView] = useState<PanelView>(isSafeHttpsUrl(overlayUrl) ? 'overlay' : 'chat');
  const [chatFilter, setChatFilter] = useState<'all' | 'bid' | 'question'>('all');
  const [handleDraft, setHandleDraft] = useState(tiktokHandle);
  const [overlayDraft, setOverlayDraft] = useState(overlayUrl);
  const [saving, setSaving] = useState(false);

  // Saisie rapide co-animateur / modérateur
  const [modHandle, setModHandle] = useState('');
  const [modText, setModText] = useState('');

  const cleanHandle = (handleDraft || tiktokHandle || '').trim().replace(/^@+/, '');
  const tiktokLiveUrl = cleanHandle
    ? `https://www.tiktok.com/@${encodeURIComponent(cleanHandle)}/live`
    : 'https://www.tiktok.com/live';
  const chatWebhookUrl = `${window.location.origin}/api/webhooks/tiktok/chat`;
  const validOverlay = isSafeHttpsUrl(overlayDraft || overlayUrl) ? (overlayDraft || overlayUrl).trim() : '';

  const filteredMessages = useMemo(() => {
    if (chatFilter === 'all') return messages;
    return messages.filter((m) => m.type === chatFilter);
  }, [messages, chatFilter]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const normalizedHandle = handleDraft.trim() ? `@${handleDraft.trim().replace(/^@+/, '')}` : '';
      await onSaveConnection(normalizedHandle, overlayDraft.trim());
      setHandleDraft(normalizedHandle);
      if (isSafeHttpsUrl(overlayDraft.trim())) {
        setView('overlay');
      }
    } finally {
      setSaving(false);
    }
  };

  const handlePostMod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modText.trim()) return;
    await onSendModeratorMessage(modHandle.trim() || '@client_live', modText.trim());
    setModHandle('');
    setModText('');
  };

  const shellCls = darkSurface
    ? 'bg-slate-900 border-slate-700/80 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';

  const headerBg = darkSurface ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200';
  const subBarBg = darkSurface ? 'bg-slate-900/90 border-slate-800' : 'bg-slate-50/70 border-slate-200';

  return (
    <div className={`border rounded-xl flex flex-col overflow-hidden h-full min-h-0 ${shellCls}`}>
      {/* En-tête du panneau Live TikTok */}
      <div className={`px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0 ${headerBg}`}>
        <div className="flex items-center gap-2 min-w-0">
          <Tv className="w-4 h-4 text-rose-500 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-bold truncate">
              Live TikTok &amp; Messages Clients
            </div>
            <div className="text-[10px] text-slate-400 truncate font-mono">
              {cleanHandle ? `@${cleanHandle}` : 'Compte non connecté'}
              {viewerCount > 0 ? ` · ${viewerCount} spectateurs` : ''}
            </div>
          </div>
        </div>

        {/* Sélecteur de vue */}
        <div className="flex items-center gap-1 shrink-0">
          {[
            { id: 'chat' as PanelView, label: 'Messages', icon: <MessageSquare className="w-3 h-3" /> },
            { id: 'overlay' as PanelView, label: 'Live / Chat', icon: <MonitorPlay className="w-3 h-3" /> },
            { id: 'connect' as PanelView, label: 'Connexion', icon: <Link2 className="w-3 h-3" /> },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setView(tab.id)}
              className={`px-2 py-1 rounded text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                view === tab.id
                  ? 'bg-rose-600 text-white'
                  : darkSurface
                  ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Barre d'accès rapide compte TikTok (Connexion / Ouvrir Live / Studio) */}
      <div className={`px-2.5 py-1.5 border-b flex items-center justify-between gap-1.5 text-[10px] shrink-0 ${subBarBg}`}>
        <div className="flex items-center gap-1.5 flex-wrap">
          <a
            href="https://www.tiktok.com/login"
            target="_blank"
            rel="noopener noreferrer"
            className={`px-2 py-1 rounded font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
              darkSurface
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-300'
            }`}
          >
            <span>Connexion TikTok</span>
            <ExternalLink className="w-2.5 h-2.5" />
          </a>
          <a
            href={tiktokLiveUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-2 py-1 rounded font-bold bg-rose-600 hover:bg-rose-700 text-white inline-flex items-center gap-1 whitespace-nowrap"
          >
            <Radio className="w-2.5 h-2.5" />
            <span>Ouvrir mon Live</span>
            <ExternalLink className="w-2.5 h-2.5" />
          </a>
          <a
            href="https://seller-fr.tiktok.com/"
            target="_blank"
            rel="noopener noreferrer"
            className={`px-2 py-1 rounded font-semibold inline-flex items-center gap-1 whitespace-nowrap ${
              darkSurface
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-300'
            }`}
          >
            <span>Seller Live</span>
            <ExternalLink className="w-2.5 h-2.5" />
          </a>
        </div>
        {lastWebhookAt && (
          <span className="text-[10px] text-emerald-400 font-mono shrink-0">
            Pont actif
          </span>
        )}
      </div>

      {/* VUE 1 : FLUX MESSAGES CLIENTS & ENCHÈRES TEMPS RÉEL */}
      {view === 'chat' && (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Filtres + Clear */}
          <div className={`px-2.5 py-1.5 border-b flex items-center justify-between gap-2 shrink-0 ${darkSurface ? 'border-slate-800' : 'border-slate-100'}`}>
            <div className="flex items-center gap-1 text-[10px]">
              {[
                ['all', `Tous (${messages.length})`],
                ['bid', `Enchères € (${messages.filter((m) => m.type === 'bid').length})`],
                ['question', `Questions (${messages.filter((m) => m.type === 'question').length})`],
              ].map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setChatFilter(id as any)}
                  className={`px-2 py-0.5 rounded font-semibold cursor-pointer whitespace-nowrap ${
                    chatFilter === id
                      ? darkSurface
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-900 text-white'
                      : darkSurface
                      ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            {messages.length > 0 && canWrite && (
              <button
                type="button"
                onClick={() => void onClearMessages()}
                className="text-[10px] text-slate-400 hover:text-rose-400 inline-flex items-center gap-1 cursor-pointer"
                title="Vider le fil des messages"
              >
                <Trash2 className="w-3 h-3" />
                <span>Vider</span>
              </button>
            )}
          </div>

          {/* Liste des messages */}
          <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1.5">
            {filteredMessages.length === 0 ? (
              <div className={`h-full flex flex-col items-center justify-center text-center p-4 space-y-2 ${darkSurface ? 'text-slate-400' : 'text-slate-500'}`}>
                <Users className="w-6 h-6 opacity-60" />
                <div className="text-xs font-semibold">
                  En attente des messages clients du Live TikTok
                </div>
                <p className="text-[11px] max-w-xs leading-relaxed">
                  Connectez votre pont chat (<strong>TikFinity / TikTok-Live-Connector</strong>) dans l’onglet <strong>Connexion</strong> ou collez votre URL d’overlay chat dans <strong>Live / Chat</strong>. Cliquez sur un message pour pré-remplir le gagnant de l’enchère en 1 clic.
                </p>
                <button
                  type="button"
                  onClick={() => setView('connect')}
                  className="px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold cursor-pointer"
                >
                  Configurer la connexion TikTok Live
                </button>
              </div>
            ) : (
              filteredMessages.map((msg) => {
                const isBid = msg.type === 'bid' || (msg.detectedAmountEur !== null && msg.detectedAmountEur > 0);
                return (
                  <div
                    key={msg.id}
                    className={`rounded-lg px-2.5 py-2 border transition-colors ${
                      isBid
                        ? darkSurface
                          ? 'bg-emerald-950/40 border-emerald-500/40'
                          : 'bg-emerald-50 border-emerald-200'
                        : darkSurface
                        ? 'bg-slate-800/70 border-slate-700/70'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`text-[11px] font-bold font-mono ${darkSurface ? 'text-sky-300' : 'text-indigo-700'}`}>
                            {msg.handle}
                          </span>
                          {msg.nickname && (
                            <span className="text-[10px] text-slate-400 truncate">({msg.nickname})</span>
                          )}
                          <span className="text-[9px] text-slate-400 font-mono">
                            {new Date(msg.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                          </span>
                        </div>
                        <div className={`text-xs mt-0.5 break-words ${darkSurface ? 'text-slate-100' : 'text-slate-800'}`}>
                          {msg.message}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectBuyerForAuction(msg.handle, msg.detectedAmountEur)}
                        className={`px-2 py-1 rounded text-[10px] font-bold shrink-0 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                          isBid
                            ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                            : darkSurface
                            ? 'bg-slate-700 hover:bg-rose-600 text-white'
                            : 'bg-slate-900 hover:bg-rose-600 text-white'
                        }`}
                        title="Pré-remplir ce client dans le formulaire d’adjudication"
                      >
                        <Gavel className="w-3 h-3" />
                        <span>{msg.detectedAmountEur ? `${msg.detectedAmountEur} €` : 'Adjuger'}</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Barre de saisie modérateur / co-animateur */}
          <form
            onSubmit={handlePostMod}
            className={`p-2 border-t flex items-center gap-1.5 shrink-0 ${darkSurface ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50'}`}
          >
            <input
              value={modHandle}
              onChange={(e) => setModHandle(e.target.value)}
              placeholder="@pseudo"
              className={`w-24 px-2 py-1.5 rounded text-[11px] font-mono border outline-none ${
                darkSurface
                  ? 'bg-slate-800 border-slate-700 text-white placeholder-slate-500'
                  : 'bg-white border-slate-300 text-slate-900'
              }`}
            />
            <input
              value={modText}
              onChange={(e) => setModText(e.target.value)}
              placeholder="Noter une enchère ou question client (ex: 45€)…"
              className={`flex-1 min-w-0 px-2 py-1.5 rounded text-[11px] border outline-none ${
                darkSurface
                  ? 'bg-slate-800 border-slate-700 text-white placeholder-slate-500'
                  : 'bg-white border-slate-300 text-slate-900'
              }`}
            />
            <button
              type="submit"
              disabled={!canWrite || !modText.trim()}
              className="p-1.5 rounded bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white cursor-pointer shrink-0"
              title="Ajouter au fil"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* VUE 2 : OVERLAY LIVE / CHAT EMBARQUÉ (TikFinity, StreamElements, Restream, OBS) */}
      {view === 'overlay' && (
        <div className="flex-1 min-h-0 flex flex-col">
          {validOverlay ? (
            <iframe
              src={validOverlay}
              title="Flux Live & Chat TikTok"
              className="w-full flex-1 border-0 bg-black"
              allow="autoplay; clipboard-read; clipboard-write"
              sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
            />
          ) : (
            <div className={`flex-1 p-4 flex flex-col justify-center items-center text-center space-y-3 ${darkSurface ? 'text-slate-300' : 'text-slate-600'}`}>
              <MonitorPlay className="w-8 h-8 text-rose-500" />
              <div className="text-xs font-bold">
                Afficher le Chat &amp; le Live TikTok ici en direct
              </div>
              <p className="text-[11px] max-w-xs leading-relaxed">
                Par sécurité, TikTok interdit l’affichage direct de <code className="font-mono">tiktok.com</code> dans un cadre intégré. Pour afficher les messages clients en temps réel directement ici sans quitter le plein écran, collez votre <strong>URL Overlay Chat</strong> (<strong>TikFinity</strong>, <strong>StreamElements</strong>, <strong>Restream</strong> ou <strong>OBS</strong>) dans l’onglet <strong>Connexion</strong>.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setView('connect')}
                  className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                >
                  Coller mon URL Overlay / Connecter
                </button>
                <a
                  href={tiktokLiveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`px-3 py-1.5 rounded-md text-xs font-bold inline-flex items-center gap-1 border ${
                    darkSurface
                      ? 'bg-slate-800 border-slate-700 text-white hover:bg-slate-700'
                      : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <span>Ouvrir le Live TikTok</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VUE 3 : CONNEXION COMPTE TIKTOK + OVERLAY + WEBHOOK CHAT */}
      {view === 'connect' && (
        <form onSubmit={handleSave} className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 text-xs">
          <div>
            <label className={`block text-[11px] font-bold mb-1 ${darkSurface ? 'text-slate-200' : 'text-slate-700'}`}>
              Votre compte TikTok Live (@pseudo)
            </label>
            <input
              value={handleDraft}
              onChange={(e) => setHandleDraft(e.target.value)}
              placeholder="@votre_boutique_parfums"
              className={`w-full px-2.5 py-2 rounded-lg border font-mono text-xs outline-none ${
                darkSurface
                  ? 'bg-slate-800 border-slate-700 text-white focus:border-rose-500'
                  : 'bg-white border-slate-300 text-slate-900 focus:border-rose-500'
              }`}
            />
          </div>

          <div>
            <label className={`block text-[11px] font-bold mb-1 ${darkSurface ? 'text-slate-200' : 'text-slate-700'}`}>
              URL Overlay Chat / Flux Live intégrable (HTTPS)
            </label>
            <input
              value={overlayDraft}
              onChange={(e) => setOverlayDraft(e.target.value)}
              placeholder="https://tikfinity.zerody.one/widget/chat?cid=..."
              className={`w-full px-2.5 py-2 rounded-lg border font-mono text-[11px] outline-none ${
                darkSurface
                  ? 'bg-slate-800 border-slate-700 text-white focus:border-rose-500'
                  : 'bg-white border-slate-300 text-slate-900 focus:border-rose-500'
              }`}
            />
            <p className="text-[10px] text-slate-400 mt-1">
              Compatible TikFinity Chat Widget, StreamElements Chat Overlay, Restream Chat ou flux VDO.Ninja / OBS.
            </p>
          </div>

          <button
            type="submit"
            disabled={!canWrite || saving}
            className="w-full py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Enregistrement…' : 'Enregistrer la connexion TikTok Live'}</span>
          </button>

          <div className={`pt-2.5 border-t space-y-1.5 ${darkSurface ? 'border-slate-800' : 'border-slate-200'}`}>
            <div className="text-[11px] font-bold">
              Webhook Messages Live Temps Réel (TikFinity / Make / TikTok-Live-Connector)
            </div>
            <div className="flex items-center gap-1.5">
              <input
                readOnly
                value={chatWebhookUrl}
                className={`flex-1 min-w-0 px-2 py-1.5 rounded border font-mono text-[10px] ${
                  darkSurface ? 'bg-slate-950 border-slate-700 text-slate-300' : 'bg-slate-50 border-slate-300 text-slate-700'
                }`}
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(chatWebhookUrl);
                  onToast('URL Webhook Chat TikTok copiée !');
                }}
                className="px-2.5 py-1.5 rounded bg-slate-700 hover:bg-slate-600 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Copy className="w-3 h-3" />
                <span>Copier</span>
              </button>
            </div>
            <div className={`p-2 rounded font-mono text-[10px] leading-relaxed ${darkSurface ? 'bg-slate-950 text-slate-400' : 'bg-slate-100 text-slate-600'}`}>
              POST JSON : {`{"handle":"@marie","message":"Je prends à 45€","type":"bid"}`}
            </div>
          </div>
        </form>
      )}
    </div>
  );
};
