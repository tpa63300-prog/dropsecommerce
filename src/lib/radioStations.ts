export type RadioGenre =
  | 'hits_fr'
  | 'chic_lounge'
  | 'electro_club'
  | 'urban_rap'
  | 'pop_rock_80s'
  | 'jazz_soul'
  | 'world_soleil'
  | 'classique_chill'
  | 'infos_talk';

export interface RadioStation {
  id: string;
  name: string;
  subtitle: string;
  genre: RadioGenre;
  country: string;
  url: string;
}

export const RADIO_GENRE_LABELS: Record<RadioGenre | 'all' | 'favorites', string> = {
  all: 'Toutes',
  favorites: 'Favoris',
  chic_lounge: 'Chic & Lounge (Parfums)',
  hits_fr: 'Hits & Pop FR',
  electro_club: 'Électro & Club',
  urban_rap: 'Rap, Hip-Hop & R&B',
  pop_rock_80s: 'Pop, Rock & 80s/90s',
  jazz_soul: 'Jazz, Soul & Funk',
  world_soleil: 'Orientale, Latino & Soleil',
  classique_chill: 'Classique & Ambiance',
  infos_talk: 'Infos & Talk FR',
};

export const RADIO_STATIONS: RadioStation[] = [
  // =========================================================================
  // 1. CHIC & LOUNGE — Idéal Live Parfumerie & Luxe (18 stations)
  // =========================================================================
  { id: 'fip', name: 'FIP', subtitle: 'Éclectique, Chic & Sans pub', genre: 'chic_lounge', country: 'FR', url: 'https://icecast.radiofrance.fr/fip-midfi.mp3' },
  { id: 'fip_groove', name: 'FIP Groove', subtitle: 'Soul, Funk & Groove élégant', genre: 'chic_lounge', country: 'FR', url: 'https://icecast.radiofrance.fr/fipgroove-midfi.mp3' },
  { id: 'fip_nouveautes', name: 'FIP Nouveautés', subtitle: 'Découvertes chics & modernes', genre: 'chic_lounge', country: 'FR', url: 'https://icecast.radiofrance.fr/fipnouveautes-midfi.mp3' },
  { id: 'fip_sacre_francais', name: 'FIP Sacré Français', subtitle: 'Chanson & Pop française raffinée', genre: 'chic_lounge', country: 'FR', url: 'https://icecast.radiofrance.fr/fipsacrefrancais-midfi.mp3' },
  { id: 'nova', name: 'Radio Nova', subtitle: 'Le Grand Mix parisien', genre: 'chic_lounge', country: 'FR', url: 'https://novazz.ice.infomaniak.ch/novazz-128.mp3' },
  { id: 'nova_lanuit', name: 'Nova La Nuit', subtitle: 'Ambiance nocturne & feutrée', genre: 'chic_lounge', country: 'FR', url: 'https://nova-ln.ice.infomaniak.ch/nova-ln-128.mp3' },
  { id: 'nova_classics', name: 'Nova Classics', subtitle: 'Classiques cultes de Radio Nova', genre: 'chic_lounge', country: 'FR', url: 'https://nova-vnt.ice.infomaniak.ch/nova-vnt-128.mp3' },
  { id: 'fg_chic', name: 'FG Chic', subtitle: 'Lounge luxe, mode & boutiques', genre: 'chic_lounge', country: 'FR', url: 'https://radiofg.impek.com/fgc' },
  { id: 'abc_lounge', name: 'ABC Lounge', subtitle: 'Chill-out & boutique hôtel', genre: 'chic_lounge', country: 'FR', url: 'https://eu1.fastcast4u.com/proxy/kpmxz?mp=/1' },
  { id: 'somafm_groovesalad', name: 'SomaFM Groove Salad', subtitle: 'Downtempo & Ambient chic', genre: 'chic_lounge', country: 'US', url: 'https://ice2.somafm.com/groovesalad-128-mp3' },
  { id: 'somafm_gsclassic', name: 'SomaFM Groove Classic', subtitle: 'Downtempo intemporel', genre: 'chic_lounge', country: 'US', url: 'https://ice2.somafm.com/gsclassic-128-mp3' },
  { id: 'somafm_lush', name: 'SomaFM Lush', subtitle: 'Électro-pop vocale douce', genre: 'chic_lounge', country: 'US', url: 'https://ice2.somafm.com/lush-128-mp3' },
  { id: 'somafm_secretagent', name: 'SomaFM Secret Agent', subtitle: 'Lounge cinéma & élégance', genre: 'chic_lounge', country: 'US', url: 'https://ice2.somafm.com/secretagent-128-mp3' },
  { id: 'somafm_illstreet', name: 'SomaFM Illinois Lounge', subtitle: 'Lounge rétro & cocktails', genre: 'chic_lounge', country: 'US', url: 'https://ice2.somafm.com/illstreet-128-mp3' },
  { id: 'somafm_fluid', name: 'SomaFM Fluid', subtitle: 'Instrumental Hip-Hop & Chillhop', genre: 'chic_lounge', country: 'US', url: 'https://ice2.somafm.com/fluid-128-mp3' },
  { id: 'somafm_vaporwaves', name: 'SomaFM Vaporwaves', subtitle: 'Synthwave doux & esthétique', genre: 'chic_lounge', country: 'US', url: 'https://ice2.somafm.com/vaporwaves-128-mp3' },
  { id: 'cherie_zen', name: 'Chérie FM Zen', subtitle: 'Relaxation & douceur', genre: 'chic_lounge', country: 'FR', url: 'https://scdn.nrjaudio.fm/adwz1/fr/30203/mp3_128.mp3' },
  { id: 'radio_meuh', name: 'Radio Meuh', subtitle: 'Webradio indépendante & cool', genre: 'chic_lounge', country: 'FR', url: 'https://radiomeuh.ice.infomaniak.ch/radiomeuh-128.mp3' },

  // =========================================================================
  // 2. HITS & POP FR (20 stations)
  // =========================================================================
  { id: 'nrj', name: 'NRJ France', subtitle: 'Hit Music Only', genre: 'hits_fr', country: 'FR', url: 'https://scdn.nrjaudio.fm/adwz2/fr/30001/mp3_128.mp3' },
  { id: 'nrj_hits', name: 'NRJ Hits', subtitle: 'Top Hits du moment non-stop', genre: 'hits_fr', country: 'FR', url: 'https://scdn.nrjaudio.fm/adwz1/fr/30043/mp3_128.mp3' },
  { id: 'nrj_nouveautes', name: 'NRJ Nouveautés', subtitle: 'Les derniers tubes pop', genre: 'hits_fr', country: 'FR', url: 'https://scdn.nrjaudio.fm/adwz1/fr/30027/mp3_128.mp3' },
  { id: 'nrj_made_in_france', name: 'NRJ Made in France', subtitle: '100% Hits français', genre: 'hits_fr', country: 'FR', url: 'https://scdn.nrjaudio.fm/adwz1/fr/30077/mp3_128.mp3' },
  { id: 'fun_radio', name: 'Fun Radio', subtitle: 'Le Son Dancefloor', genre: 'hits_fr', country: 'FR', url: 'https://streamer-01.rtl.fr/fun-1-44-128' },
  { id: 'europe2', name: 'Europe 2', subtitle: 'Pop, Électro & Nouveautés', genre: 'hits_fr', country: 'FR', url: 'https://europe2.lmn.fm/europe2.mp3' },
  { id: 'cherie_fm', name: 'Chérie FM', subtitle: 'La plus belle musique', genre: 'hits_fr', country: 'FR', url: 'https://scdn.nrjaudio.fm/adwz2/fr/30201/mp3_128.mp3' },
  { id: 'rfm', name: 'RFM', subtitle: 'Le Meilleur de la Musique', genre: 'hits_fr', country: 'FR', url: 'https://rfm.lmn.fm/rfm.mp3' },
  { id: 'voltage', name: 'Voltage', subtitle: 'Pop & Hits Paris', genre: 'hits_fr', country: 'FR', url: 'https://start-voltage.ice.infomaniak.ch/start-voltage-high.mp3' },
  { id: 'vibration', name: 'Vibration', subtitle: 'Hits & Énergie', genre: 'hits_fr', country: 'FR', url: 'https://vibration.ice.infomaniak.ch/vibration-high.mp3' },
  { id: 'contact_fm', name: 'Contact FM', subtitle: 'Enjoy the Music', genre: 'hits_fr', country: 'FR', url: 'https://radio-contact.ice.infomaniak.ch/radio-contact-high.mp3' },
  { id: 'radio_scoop', name: 'Radio Scoop', subtitle: 'Hits Lyon & Auvergne', genre: 'hits_fr', country: 'FR', url: 'https://radioscooplyon.ice.infomaniak.ch/radioscoop-lyon-128.mp3' },
  { id: 'hit_west', name: 'Hit West', subtitle: 'La radio hits de l’Ouest', genre: 'hits_fr', country: 'FR', url: 'https://hitwest.ice.infomaniak.ch/hitwest-high.mp3' },
  { id: 'alouette', name: 'Alouette', subtitle: 'Pop & Hits grand public', genre: 'hits_fr', country: 'FR', url: 'https://alouette.ice.infomaniak.ch/alouette-high.mp3' },
  { id: 'wit_fm', name: 'Wit FM', subtitle: 'Hits Bordeaux & Aquitaine', genre: 'hits_fr', country: 'FR', url: 'https://start-witfm.ice.infomaniak.ch/start-witfm-high.mp3' },
  { id: 'top_music', name: 'Top Music', subtitle: 'Hits Strasbourg & Alsace', genre: 'hits_fr', country: 'FR', url: 'https://topmusic.ice.infomaniak.ch/topmusic-high.mp3' },
  { id: 'mradio', name: 'M Radio', subtitle: '100% Chanson Française', genre: 'hits_fr', country: 'FR', url: 'https://mfm.ice.infomaniak.ch/mfm-128.mp3' },
  { id: 'fip_pop', name: 'FIP Pop', subtitle: 'Pop internationale soignée', genre: 'hits_fr', country: 'FR', url: 'https://icecast.radiofrance.fr/fippop-midfi.mp3' },
  { id: 'swiss_pop', name: 'Radio Swiss Pop', subtitle: 'Pop internationale sans pub', genre: 'hits_fr', country: 'CH', url: 'https://stream.srg-ssr.ch/m/rsp/mp3_128' },
  { id: 'nrj_belgique', name: 'NRJ Belgique', subtitle: 'Hits européens', genre: 'hits_fr', country: 'BE', url: 'https://streamingp.shoutcast.com/NRJ' },

  // =========================================================================
  // 3. ÉLECTRO, HOUSE & CLUB — Live Dynamique (16 stations)
  // =========================================================================
  { id: 'radio_fg', name: 'Radio FG', subtitle: 'House, Electro & Dance', genre: 'electro_club', country: 'FR', url: 'https://radiofg.impek.com/fg' },
  { id: 'fg_deep', name: 'FG Deep Dance', subtitle: 'Deep House & Melodic', genre: 'electro_club', country: 'FR', url: 'https://radiofg.impek.com/fgd' },
  { id: 'fg_starter', name: 'FG Starter', subtitle: 'Électro fraîche & tendance', genre: 'electro_club', country: 'FR', url: 'https://radiofg.impek.com/fgv' },
  { id: 'fg_maxx', name: 'Maxximum FG', subtitle: 'Techno & Underground', genre: 'electro_club', country: 'FR', url: 'https://radiofg.impek.com/fg6' },
  { id: 'fip_electro', name: 'FIP Electro', subtitle: 'Électro pointue & groovy', genre: 'electro_club', country: 'FR', url: 'https://icecast.radiofrance.fr/fipelectro-midfi.mp3' },
  { id: 'nrj_dance', name: 'NRJ Dance', subtitle: 'Club & Dancefloor', genre: 'electro_club', country: 'FR', url: 'https://scdn.nrjaudio.fm/adwz1/fr/30013/mp3_128.mp3' },
  { id: 'nrj_extravadance', name: 'NRJ Extravadance', subtitle: 'DJ Sets & Mix Live', genre: 'electro_club', country: 'FR', url: 'https://scdn.nrjaudio.fm/adwz1/fr/30059/mp3_128.mp3' },
  { id: 'rinse_france', name: 'Rinse France', subtitle: 'Club, UK Garage & House', genre: 'electro_club', country: 'FR', url: 'https://radio10.pro-fhi.net/flux-trmqtiat/stream' },
  { id: 'maxxima', name: 'Maxxima', subtitle: 'Electro, House & Club', genre: 'electro_club', country: 'CH', url: 'https://maxxima.mine.nu/maxxima.mp3' },
  { id: 'galaxie_radio', name: 'Galaxie Radio', subtitle: 'Electro Dance Lille', genre: 'electro_club', country: 'FR', url: 'https://listen.radioking.com/radio/2184/stream/10256' },
  { id: 'pulsradio', name: 'PulsRadio', subtitle: 'Dance, Trance & Electro', genre: 'electro_club', country: 'FR', url: 'https://icecast.pulsradio.com/pulsHD.mp3' },
  { id: 'pulsradio_club', name: 'PulsRadio Club', subtitle: 'Clubbing non-stop', genre: 'electro_club', country: 'FR', url: 'https://icecast.pulsradio.com/clubHD.mp3' },
  { id: 'ibiza_global', name: 'Ibiza Global Radio', subtitle: 'House & Balearic Vibes', genre: 'electro_club', country: 'ES', url: 'https://ibizaglobalradio.streaming-pro.com:8024/stream' },
  { id: 'somafm_beatblender', name: 'SomaFM Beat Blender', subtitle: 'Deep House & Downtempo', genre: 'electro_club', country: 'US', url: 'https://ice2.somafm.com/beatblender-128-mp3' },
  { id: 'somafm_cliqhop', name: 'SomaFM cliqhop idm', subtitle: 'IDM & Glitch rythmé', genre: 'electro_club', country: 'US', url: 'https://ice2.somafm.com/cliqhop-128-mp3' },
  { id: 'somafm_defcon', name: 'SomaFM DEF CON', subtitle: 'Électro sombre & focus', genre: 'electro_club', country: 'US', url: 'https://ice2.somafm.com/defcon-128-mp3' },

  // =========================================================================
  // 4. RAP, HIP-HOP & R&B (12 stations)
  // =========================================================================
  { id: 'skyrock', name: 'Skyrock', subtitle: 'Premier sur le Rap', genre: 'urban_rap', country: 'FR', url: 'https://icecast.skyrock.net/s/natio_mp3_128k' },
  { id: 'skyrock_100fr', name: 'Skyrock 100% Français', subtitle: 'Rap FR non-stop', genre: 'urban_rap', country: 'FR', url: 'https://icecast.skyrock.net/s/100p_francais_aac_128k' },
  { id: 'skyrock_klassiks', name: 'Skyrock Klassiks', subtitle: 'Classiques Rap FR & US', genre: 'urban_rap', country: 'FR', url: 'https://icecast.skyrock.net/s/klassiks_aac_128k' },
  { id: 'skyrock_plm', name: 'Skyrock Premier sur le Rap', subtitle: 'Urban & Nouveautés', genre: 'urban_rap', country: 'FR', url: 'https://icecast.skyrock.net/s/plm_aac_128k' },
  { id: 'mouv', name: 'Mouv’', subtitle: 'Hip-Hop, Rap & Cultures urbaines', genre: 'urban_rap', country: 'FR', url: 'https://icecast.radiofrance.fr/mouv-midfi.mp3' },
  { id: 'mouv_rapfr', name: 'Mouv’ Rap Français', subtitle: '100% Rap FR sans pub', genre: 'urban_rap', country: 'FR', url: 'https://icecast.radiofrance.fr/mouvrapfr-midfi.mp3' },
  { id: 'mouv_rnb', name: 'Mouv’ R&B & Soul', subtitle: 'R&B moderne & Smooth', genre: 'urban_rap', country: 'FR', url: 'https://icecast.radiofrance.fr/mouvrnb-midfi.mp3' },
  { id: 'mouv_classics', name: 'Mouv’ Classics', subtitle: 'Old School Hip-Hop', genre: 'urban_rap', country: 'FR', url: 'https://icecast.radiofrance.fr/mouvclassics-midfi.mp3' },
  { id: 'generations', name: 'Générations FM', subtitle: 'Hip-Hop & Soul Paris', genre: 'urban_rap', country: 'FR', url: 'https://generationfm.ice.infomaniak.ch/generationfm-high.mp3' },
  { id: 'generations_rapfr', name: 'Générations Rap FR', subtitle: 'Rap Français 24/7', genre: 'urban_rap', country: 'FR', url: 'https://generations-rapfr.ice.infomaniak.ch/generations-rapfr-high.mp3' },
  { id: 'ado_fm', name: 'Ado FM (Swigg)', subtitle: 'Hip-Hop & R&B Hits', genre: 'urban_rap', country: 'FR', url: 'https://start-adofm.ice.infomaniak.ch/start-adofm-high.mp3' },
  { id: 'fip_hiphop', name: 'FIP Hip-Hop', subtitle: 'Hip-Hop sélectif sans pub', genre: 'urban_rap', country: 'FR', url: 'https://icecast.radiofrance.fr/fiphiphop-midfi.mp3' },

  // =========================================================================
  // 5. POP, ROCK & CLASSICS 80s/90s/2000s (15 stations)
  // =========================================================================
  { id: 'rtl2', name: 'RTL2', subtitle: 'Le Son Pop-Rock', genre: 'pop_rock_80s', country: 'FR', url: 'https://streamer-01.rtl.fr/rtl2-1-44-128' },
  { id: 'nostalgie', name: 'Nostalgie', subtitle: 'Les plus grandes chansons', genre: 'pop_rock_80s', country: 'FR', url: 'https://scdn.nrjaudio.fm/adwz2/fr/30601/mp3_128.mp3' },
  { id: 'nostalgie_80', name: 'Nostalgie 80', subtitle: '100% Années 80', genre: 'pop_rock_80s', country: 'FR', url: 'https://scdn.nrjaudio.fm/adwz1/fr/30605/mp3_128.mp3' },
  { id: 'nostalgie_90', name: 'Nostalgie 90', subtitle: '100% Années 90', genre: 'pop_rock_80s', country: 'FR', url: 'https://scdn.nrjaudio.fm/adwz1/fr/30615/mp3_128.mp3' },
  { id: 'nostalgie_disco', name: 'Nostalgie Disco', subtitle: 'Disco Fever & Funk', genre: 'pop_rock_80s', country: 'FR', url: 'https://scdn.nrjaudio.fm/adwz1/fr/30607/mp3_128.mp3' },
  { id: 'rfm_80s', name: 'RFM 80s', subtitle: 'Les tubes cultes des 80s', genre: 'pop_rock_80s', country: 'FR', url: 'https://rfm.lmn.fm/rfm80.mp3' },
  { id: 'cherie_80', name: 'Chérie FM 80', subtitle: 'Pop douce années 80', genre: 'pop_rock_80s', country: 'FR', url: 'https://scdn.nrjaudio.fm/adwz1/fr/30205/mp3_128.mp3' },
  { id: 'ouifm', name: 'OUI FM', subtitle: 'Rock & Indé Paris', genre: 'pop_rock_80s', country: 'FR', url: 'https://ouifm.ice.infomaniak.ch/ouifm-high.mp3' },
  { id: 'fip_rock', name: 'FIP Rock', subtitle: 'Rock alternatif & classique', genre: 'pop_rock_80s', country: 'FR', url: 'https://icecast.radiofrance.fr/fiprock-midfi.mp3' },
  { id: 'classic21', name: 'Classic 21 (RTBF)', subtitle: 'Rock & Classics Belgique', genre: 'pop_rock_80s', country: 'BE', url: 'https://radios.rtbf.be/classic21-128.mp3' },
  { id: 'kexp', name: 'KEXP 90.3 FM', subtitle: 'Indie Rock légendaire', genre: 'pop_rock_80s', country: 'US', url: 'https://kexp-mp3-128.streamguys1.com/kexp128.mp3' },
  { id: 'somafm_indiepop', name: 'SomaFM Indie Pop Rocks', subtitle: 'Indie Pop entraînant', genre: 'pop_rock_80s', country: 'US', url: 'https://ice2.somafm.com/indiepop-128-mp3' },
  { id: 'somafm_u80s', name: 'SomaFM Underground 80s', subtitle: 'Synthpop & New Wave 80s', genre: 'pop_rock_80s', country: 'US', url: 'https://ice2.somafm.com/u80s-128-mp3' },
  { id: 'somafm_70s', name: 'SomaFM Left Coast 70s', subtitle: 'Soft Rock années 70', genre: 'pop_rock_80s', country: 'US', url: 'https://ice2.somafm.com/seventies-128-mp3' },
  { id: 'somafm_folk', name: 'SomaFM Folk Forward', subtitle: 'Indie Folk & Acoustique', genre: 'pop_rock_80s', country: 'US', url: 'https://ice2.somafm.com/folkfwd-128-mp3' },

  // =========================================================================
  // 6. JAZZ, SOUL & FUNK (10 stations)
  // =========================================================================
  { id: 'tsf_jazz', name: 'TSF Jazz', subtitle: 'Jazz 24h/24 Paris', genre: 'jazz_soul', country: 'FR', url: 'https://tsfjazz.ice.infomaniak.ch/tsfjazz-high.mp3' },
  { id: 'fip_jazz', name: 'FIP Jazz', subtitle: 'Jazz moderne & intemporel', genre: 'jazz_soul', country: 'FR', url: 'https://icecast.radiofrance.fr/fipjazz-midfi.mp3' },
  { id: 'jazz_radio', name: 'Jazz Radio', subtitle: 'Jazz & Soul France', genre: 'jazz_soul', country: 'FR', url: 'https://jazzradio.ice.infomaniak.ch/jazzradio-high.mp3' },
  { id: 'jazz_lounge', name: 'Jazz Radio Lounge', subtitle: 'Nu-Jazz & Lounge chic', genre: 'jazz_soul', country: 'FR', url: 'https://jazzlounge.ice.infomaniak.ch/jazzlounge-high.mp3' },
  { id: 'jazz_soul', name: 'Jazz Radio Soul', subtitle: 'Classic Soul & Motown', genre: 'jazz_soul', country: 'FR', url: 'https://jazz-wr10.ice.infomaniak.ch/jazz-wr10-128.mp3' },
  { id: 'jazz_funk', name: 'Jazz Radio Funk', subtitle: 'Funk & Groove', genre: 'jazz_soul', country: 'FR', url: 'https://jazz-wr06.ice.infomaniak.ch/jazz-wr06-128.mp3' },
  { id: 'jazz_smooth', name: 'Jazz Radio Smooth', subtitle: 'Smooth Jazz raffiné', genre: 'jazz_soul', country: 'FR', url: 'https://jazz-wr17.ice.infomaniak.ch/jazz-wr17-128.mp3' },
  { id: 'swiss_jazz', name: 'Radio Swiss Jazz', subtitle: 'Jazz & Soul sans pub', genre: 'jazz_soul', country: 'CH', url: 'https://stream.srg-ssr.ch/m/rsj/mp3_128' },
  { id: 'somafm_soul', name: 'SomaFM Seven Inch Soul', subtitle: 'Soul vintage 45 tours', genre: 'jazz_soul', country: 'US', url: 'https://ice2.somafm.com/7soul-128-mp3' },
  { id: 'somafm_sonic', name: 'SomaFM Sonic Universe', subtitle: 'Nu-Jazz & Avant-garde', genre: 'jazz_soul', country: 'US', url: 'https://ice2.somafm.com/sonicuniverse-128-mp3' },

  // =========================================================================
  // 7. ORIENTALE, LATINO, AFRO & SOLEIL (11 stations)
  // =========================================================================
  { id: 'beur_fm', name: 'Beur FM', subtitle: 'Raï, Oriental & Pop Maghreb', genre: 'world_soleil', country: 'FR', url: 'https://beurfm.ice.infomaniak.ch/beurfm-high.mp3' },
  { id: 'radio_orient', name: 'Radio Orient', subtitle: 'Musique orientale & culture', genre: 'world_soleil', country: 'FR', url: 'https://stream.radio-orient.fr/orient.mp3' },
  { id: 'france_maghreb2', name: 'France Maghreb 2', subtitle: 'Hits Maghreb & Orient', genre: 'world_soleil', country: 'FR', url: 'https://francemaghreb2.ice.infomaniak.ch/francemaghreb2-high.mp3' },
  { id: 'latina', name: 'Latina', subtitle: 'Le Son Latino (Reggaeton & Salsa)', genre: 'world_soleil', country: 'FR', url: 'https://start-latina.ice.infomaniak.ch/start-latina-high.mp3' },
  { id: 'latina_bachata', name: 'Latina Bachata', subtitle: '100% Bachata', genre: 'world_soleil', country: 'FR', url: 'https://latina-bachata.ice.infomaniak.ch/latina-bachata.mp3' },
  { id: 'latina_reggaeton', name: 'Latina Reggaeton', subtitle: 'Reggaeton & Urban Latino', genre: 'world_soleil', country: 'FR', url: 'https://latina-reggaeton.ice.infomaniak.ch/latina-reggaeton.mp3' },
  { id: 'fip_monde', name: 'FIP Monde', subtitle: 'Musiques du monde & voyages', genre: 'world_soleil', country: 'FR', url: 'https://icecast.radiofrance.fr/fipworld-midfi.mp3' },
  { id: 'fip_reggae', name: 'FIP Reggae', subtitle: 'Reggae, Dub & Roots', genre: 'world_soleil', country: 'FR', url: 'https://icecast.radiofrance.fr/fipreggae-midfi.mp3' },
  { id: 'africa_radio', name: 'Africa Radio', subtitle: 'Afrobeats & Musiques d’Afrique', genre: 'world_soleil', country: 'FR', url: 'https://african1paris.ice.infomaniak.ch/african1paris-128.mp3' },
  { id: 'tropiques_fm', name: 'Tropiques FM', subtitle: 'Zouk, Compas & Antilles', genre: 'world_soleil', country: 'FR', url: 'https://tropiquesfm.ice.infomaniak.ch/tropiquesfm-128.mp3' },
  { id: 'somafm_goa', name: 'SomaFM Suburbs of Goa', subtitle: 'World Beats & Orientale chill', genre: 'world_soleil', country: 'US', url: 'https://ice2.somafm.com/suburbsofgoa-128-mp3' },

  // =========================================================================
  // 8. CLASSIQUE, CINÉMA & AMBIANCE CALME (8 stations)
  // =========================================================================
  { id: 'france_musique', name: 'France Musique', subtitle: 'Classique & Jazz sans pub', genre: 'classique_chill', country: 'FR', url: 'https://icecast.radiofrance.fr/francemusique-midfi.mp3' },
  { id: 'fm_classique_easy', name: 'France Musique Easy', subtitle: 'Classique doux & apaisant', genre: 'classique_chill', country: 'FR', url: 'https://icecast.radiofrance.fr/francemusiqueeasyclassique-midfi.mp3' },
  { id: 'fm_cinema', name: 'France Musique Cinéma', subtitle: 'Bandes originales de films', genre: 'classique_chill', country: 'FR', url: 'https://icecast.radiofrance.fr/francemusiquelabo-midfi.mp3' },
  { id: 'radio_classique', name: 'Radio Classique', subtitle: 'Grands airs classiques', genre: 'classique_chill', country: 'FR', url: 'https://radioclassique.ice.infomaniak.ch/radioclassique-high.mp3' },
  { id: 'swiss_classic', name: 'Radio Swiss Classic', subtitle: 'Classique non-stop sans pub', genre: 'classique_chill', country: 'CH', url: 'https://stream.srg-ssr.ch/m/rsc_fr/mp3_128' },
  { id: 'somafm_dronezone', name: 'SomaFM Drone Zone', subtitle: 'Ambiance atmosphérique', genre: 'classique_chill', country: 'US', url: 'https://ice2.somafm.com/dronezone-128-mp3' },
  { id: 'somafm_deepspace', name: 'SomaFM Deep Space One', subtitle: 'Ambient spatial calme', genre: 'classique_chill', country: 'US', url: 'https://ice2.somafm.com/deepspaceone-128-mp3' },
  { id: 'somafm_spacestation', name: 'SomaFM Space Station', subtitle: 'Électro ambient aérien', genre: 'classique_chill', country: 'US', url: 'https://ice2.somafm.com/spacestation-128-mp3' },

  // =========================================================================
  // 9. INFOS & TALK FR (7 stations)
  // =========================================================================
  { id: 'franceinfo', name: 'Franceinfo', subtitle: 'Info en continu', genre: 'infos_talk', country: 'FR', url: 'https://icecast.radiofrance.fr/franceinfo-midfi.mp3' },
  { id: 'franceinter', name: 'France Inter', subtitle: 'Généraliste & Culture', genre: 'infos_talk', country: 'FR', url: 'https://icecast.radiofrance.fr/franceinter-midfi.mp3' },
  { id: 'franceculture', name: 'France Culture', subtitle: 'Idées, Arts & Savoirs', genre: 'infos_talk', country: 'FR', url: 'https://icecast.radiofrance.fr/franceculture-midfi.mp3' },
  { id: 'rtl', name: 'RTL', subtitle: 'Info & Divertissement', genre: 'infos_talk', country: 'FR', url: 'https://streamer-01.rtl.fr/rtl-1-44-128' },
  { id: 'europe1', name: 'Europe 1', subtitle: 'Actualités & Débats', genre: 'infos_talk', country: 'FR', url: 'https://europe1.lmn.fm/europe1.mp3' },
  { id: 'rmc', name: 'RMC Info Talk Sport', subtitle: 'Débats & Sport', genre: 'infos_talk', country: 'FR', url: 'https://audio.bfmtv.com/rmcradio_128.mp3' },
  { id: 'bfm_business', name: 'BFM Business', subtitle: 'Économie & Entreprises', genre: 'infos_talk', country: 'FR', url: 'https://audio.bfmtv.com/bfmbusiness_128.mp3' },
];
