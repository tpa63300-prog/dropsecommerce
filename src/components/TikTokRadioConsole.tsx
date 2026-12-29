import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ListMusic,
  Mic,
  Pause,
  Play,
  Radio,
  Search,
  Star,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  RADIO_GENRE_LABELS,
  RADIO_STATIONS,
  type RadioGenre,
  type RadioStation,
} from '../lib/radioStations.ts';

interface Props {
  playing: boolean;
  muted: boolean;
  volume: number;
  ducked: boolean;
  stationId: string;
  customUrl: string;
  error: string;
  favorites: string[];
  compact?: boolean;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onChangeVolume: (vol: number) => void;
  onToggleDuck: () => void;
  onSelectStation: (id: string, autoPlay?: boolean) => void;
  onChangeCustomUrl: (url: string) => void;
  onToggleFavorite: (id: string) => void;
}

const QUICK_PRESET_IDS = ['fip', 'fg_chic', 'nrj', 'skyrock', 'nova', 'beur_fm'];

export const TikTokRadioConsole: React.FC<Props> = ({
  playing,
  muted,
  volume,
  ducked,
  stationId,
  customUrl,
  error,
  favorites,
  compact = false,
  onTogglePlay,
  onToggleMute,
  onChangeVolume,
  onToggleDuck,
  onSelectStation,
  onChangeCustomUrl,
  onToggleFavorite,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [genreFilter, setGenreFilter] = useState<RadioGenre | 'all' | 'favorites'>('all');

  const currentStation: RadioStation | null = useMemo(
    () => RADIO_STATIONS.find((s) => s.id === stationId) || null,
    [stationId]
  );

  const favSet = useMemo(() => new Set(favorites), [favorites]);

  const filteredStations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return RADIO_STATIONS.filter((s) => {
      if (genreFilter === 'favorites' && !favSet.has(s.id)) return false;
      if (genreFilter !== 'all' && genreFilter !== 'favorites' && s.genre !== genreFilter) return false;
      if (q && !`${s.name} ${s.subtitle} ${s.country} ${RADIO_GENRE_LABELS[s.genre]}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [search, genreFilter, favSet]);

  const quickStations = useMemo(() => {
    const list: RadioStation[] = [];
    for (const id of [...favorites, ...QUICK_PRESET_IDS]) {
      const found = RADIO_STATIONS.find((s) => s.id === id);
      if (found && !list.some((x) => x.id === found.id)) list.push(found);
      if (list.length >= 6) break;
    }
    return list;
  }, [favorites]);

  const handleStep = (delta: number) => {
    const idx = RADIO_STATIONS.findIndex((s) => s.id === stationId);
    const safeIdx = idx < 0 ? 0 : idx;
    const next = RADIO_STATIONS[(safeIdx + delta + RADIO_STATIONS.length) % RADIO_STATIONS.length];
    onSelectStation(next.id, true);
  };

  return (
    <>
      <div
        className={`bg-slate-900 text-white rounded-xl border border-slate-700/80 ${
          compact ? 'p-2.5 space-y-2' : 'p-3.5 space-y-2.5'
        }`}
      >
        {/* En-tête console radio */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                playing ? 'bg-rose-600 text-white' : 'bg-slate-800 text-slate-300'
              }`}
            >
              <Radio className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-white truncate">
                  {stationId === 'custom'
                    ? 'Flux personnalisé'
                    : currentStation?.name || 'FIP'}
                </span>
                {playing && (
                  <span className="inline-flex items-end gap-0.5 h-3" aria-hidden="true">
                    <span className="w-0.5 h-2 bg-emerald-400 animate-bounce" style={{ animationDuration: '0.6s' }} />
                    <span className="w-0.5 h-3 bg-rose-400 animate-bounce" style={{ animationDuration: '0.45s' }} />
                    <span className="w-0.5 h-1.5 bg-amber-400 animate-bounce" style={{ animationDuration: '0.7s' }} />
                  </span>
                )}
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {stationId === 'custom'
                  ? customUrl || 'Entrez une URL MP3 / AAC'
                  : `${currentStation?.subtitle || ''} · ${RADIO_STATIONS.length} stations`}
              </div>
            </div>
          </div>

          {/* Boutons transport */}
          <div className="flex items-center gap-1 shrink-0">
            {currentStation && (
              <button
                type="button"
                title={favSet.has(currentStation.id) ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                onClick={() => onToggleFavorite(currentStation.id)}
                className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                  favSet.has(currentStation.id)
                    ? 'bg-amber-400/20 border-amber-400/50 text-amber-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${favSet.has(currentStation.id) ? 'fill-amber-300' : ''}`} />
              </button>
            )}
            <button
              type="button"
              title="Station précédente"
              onClick={() => handleStep(-1)}
              className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              className={`px-2.5 py-1.5 rounded-md text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                playing
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              }`}
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{playing ? 'Pause' : 'Lire'}</span>
            </button>
            <button
              type="button"
              title="Station suivante"
              onClick={() => handleStep(1)}
              className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Presets rapides 1 clic (Favoris + Top stations) */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {quickStations.map((st) => {
            const active = st.id === stationId;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => onSelectStation(st.id, true)}
                className={`px-2 py-1 rounded text-[10px] font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-rose-600 text-white border-rose-500'
                    : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                }`}
              >
                {favSet.has(st.id) ? '★ ' : ''}
                {st.name}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="px-2 py-1 rounded text-[10px] font-bold whitespace-nowrap shrink-0 bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-500 inline-flex items-center gap-1 cursor-pointer ml-auto"
          >
            <ListMusic className="w-3 h-3" />
            <span>{RADIO_STATIONS.length} stations</span>
          </button>
        </div>

        {/* Volume + Ducking Voix */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMute}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer shrink-0"
            title={muted ? 'Réactiver le son' : 'Couper le son'}
          >
            {muted || volume === 0 ? (
              <VolumeX className="w-3.5 h-3.5 text-rose-400" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            value={muted ? 0 : volume}
            onChange={(e) => onChangeVolume(Number(e.target.value))}
            className="flex-1 accent-rose-500 cursor-pointer"
          />
          <span className="font-mono tabular-nums text-[11px] text-slate-300 w-9 text-right shrink-0">
            {muted ? '0%' : `${volume}%`}
          </span>
          <button
            type="button"
            onClick={onToggleDuck}
            className={`px-2 py-1 rounded text-[10px] font-bold border inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              ducked
                ? 'bg-amber-400 text-slate-950 border-amber-300'
                : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
            }`}
            title="Baisse la musique de 65% pendant que vous présentez un produit"
          >
            <Mic className="w-3 h-3" />
            <span>{ducked ? 'Voix -65%' : 'Parler'}</span>
          </button>
        </div>

        {stationId === 'custom' && (
          <input
            value={customUrl}
            onChange={(e) => onChangeCustomUrl(e.target.value)}
            placeholder="https://mon-flux-radio.fr/stream.mp3"
            className="w-full px-2.5 py-1.5 rounded bg-slate-800 border border-slate-700 text-white text-xs font-mono"
          />
        )}

        {error && (
          <div className="flex items-center justify-between gap-2 text-[10px] text-amber-300 bg-amber-950/50 border border-amber-500/30 rounded px-2 py-1">
            <span className="truncate">{error}</span>
            <button
              type="button"
              onClick={() => handleStep(1)}
              className="underline font-bold text-white shrink-0 cursor-pointer"
            >
              Suivante →
            </button>
          </div>
        )}
      </div>

      {/* Catalogue complet des 107+ stations (modale propre sans scroller la régie) */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-[120] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="bg-slate-900 text-white border border-slate-700 rounded-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header modale */}
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <Radio className="w-5 h-5 text-rose-400" />
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Catalogue Radio Live ({RADIO_STATIONS.length} stations connues + URL personnalisée)
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Cliquez sur une station pour lancer immédiatement l’écoute · Étoile pour l’épingler en raccourci.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Recherche + filtres genres */}
            <div className="px-4 py-3 border-b border-slate-800 space-y-2.5 shrink-0 bg-slate-950/50">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Rechercher NRJ, FIP, Skyrock, FG, Nova, Beur FM, Jazz, 80s…"
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white placeholder-slate-400 outline-none focus:border-rose-500"
                    autoFocus
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectStation('custom', false);
                    setDrawerOpen(false);
                  }}
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  + URL flux perso (MP3/AAC)
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(RADIO_GENRE_LABELS) as Array<RadioGenre | 'all' | 'favorites'>).map((g) => {
                  const active = genreFilter === g;
                  const count =
                    g === 'all'
                      ? RADIO_STATIONS.length
                      : g === 'favorites'
                      ? favorites.length
                      : RADIO_STATIONS.filter((s) => s.genre === g).length;
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGenreFilter(g)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-rose-600 text-white border-rose-500'
                          : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                      }`}
                    >
                      {RADIO_GENRE_LABELS[g]} ({count})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Grille des stations */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4">
              {filteredStations.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Aucune station trouvée pour ce filtre.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {filteredStations.map((st) => {
                    const active = st.id === stationId;
                    const isFav = favSet.has(st.id);
                    return (
                      <div
                        key={st.id}
                        className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border transition-colors ${
                          active
                            ? 'bg-rose-950/60 border-rose-500'
                            : 'bg-slate-800/70 border-slate-700/80 hover:border-slate-500'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectStation(st.id, true);
                          }}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-white truncate">{st.name}</span>
                            <span className="text-[10px] font-mono text-slate-400 shrink-0">{st.country}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 truncate mt-0.5">{st.subtitle}</div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(st.id)}
                            className={`p-1.5 rounded border cursor-pointer ${
                              isFav
                                ? 'bg-amber-400/20 border-amber-400/40 text-amber-300'
                                : 'bg-slate-900/60 border-slate-700 text-slate-400 hover:text-white'
                            }`}
                            title={isFav ? 'Retirer des favoris' : 'Épingler en favori'}
                          >
                            <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-300' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (active && playing) {
                                onTogglePlay();
                              } else {
                                onSelectStation(st.id, true);
                              }
                            }}
                            className={`p-1.5 rounded cursor-pointer ${
                              active && playing
                                ? 'bg-rose-600 text-white'
                                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                            }`}
                            title={active && playing ? 'Mettre en pause' : 'Écouter cette station'}
                          >
                            {active && playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
