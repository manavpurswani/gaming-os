/**
 * Words on screen, in English and Spanish (neutral, "tú").
 * The TV follows Settings > Language (Automatic uses the browser's language);
 * the phone remote follows the phone's own language.
 */
import { createContext, useContext } from 'react';

const en = {
  // Sections
  home: 'Home', games: 'Games', watch: 'Watch & listen', search: 'Search', settings: 'Settings',
  // Rows
  rowContinue: 'Continue', rowFavourites: 'Favourites', rowWatch: 'Watch', rowGames: 'Games', rowMusic: 'Music', rowApps: 'Apps',
  emptyLibrary: 'Nothing here yet. Install games in Steam, Heroic or Lutris, or turn on streaming services in Settings, then choose Rescan.',
  vacuumTip: 'For YouTube with a controller, install the free VacuumTube app from Flathub (search for it in Discover, or see flathub.org/apps/rocks.shy.VacuumTube). The YouTube tile opens it once it’s installed.',
  streamingNote: 'Streaming apps open full screen in the browser. Picture quality is whatever each service allows in a Linux browser, often lower than on a TV app.',
  simulated: 'Simulated box',
  // Sources
  srcSteam: 'Steam', srcShortcut: 'Non-Steam', srcHeroic: 'Epic & GOG', srcLutris: 'Lutris', srcRetroarch: 'RetroArch', srcService: 'Streaming', srcFlatpak: 'App',
  all: 'All',
  playedToday: 'Played today', playedYesterday: 'Played yesterday', playedDaysAgo: 'Played {n} days ago', playedOn: 'Played {date}',
  playedMinutes: '{n} min played', playedHour: '1 hour played', playedHours: '{n} hours played', neverPlayed: 'Not played yet',
  play: 'Play', openApp: 'Open', details: 'Details', lastPlayed: 'Last played', timePlayed: 'Time played', store: 'Store', inFavourites: 'In favourites',
  sortRecent: 'Recently played', sortAZ: 'A to Z', gamesCount: '{n} games', gameCount: '1 game', loading: 'Loading your library',
  sounds: 'Sounds', soundsHint: 'Short clicks when you move and open things.', on: 'On', off: 'Off', retry: 'Try again',
  // Hints
  hintOpen: 'Open', hintBack: 'Back', hintFavourite: 'Favourite', hintSearch: 'Search', hintOptions: 'Details', hintSettings: 'Settings', hintSections: 'Sections',
  // Toasts
  opening: 'Opening {title}', openingHelp: 'Games can take a minute to start.', openingApp: 'It opens in a moment.', closeThis: 'Close this',
  couldNotOpen: 'Couldn’t open {title}.', notFound: 'Not found. Try rescanning the library.',
  addedFav: 'Added to favourites', removedFav: 'Removed from favourites', hidden: '{title} is hidden. Show it again in Settings.',
  phoneConnected: 'Phone connected', serverDown: 'Couldn’t reach Couch. It may still be starting.',
  // Options menu
  options: 'Options', open: 'Open', addFav: 'Add to favourites', removeFav: 'Remove from favourites', hide: 'Hide from Couch', cancel: 'Cancel',
  // Power
  power: 'Power', sleep: 'Sleep', sleepHint: 'The TV turns off too, if it supports HDMI-CEC.', restart: 'Restart', shutdown: 'Shut down', didntWork: 'That didn’t work.',
  // Profiles
  whoIsPlaying: 'Who’s playing?', switchProfile: 'Profile: {name}. Switch profile',
  // Search
  searchPlaceholder: 'A game, a film, a show', searchIntro: 'Search your games and apps, and find where to watch any film or show.',
  inLibrary: 'In your library', notOwned: 'Nothing in your library matches “{q}”.', searching: 'Searching',
  whereToWatch: 'Where to watch', addTmdb: 'Add a free TMDB key in Settings to see which of your services has “{q}”.',
  nothingFound: 'Nothing found for “{q}”.', watchOn: 'Watch on {service}', alsoOn: 'Also on {list}', notStreaming: 'Not streaming in {region}',
  tmdbNotice: 'This product uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB. Streaming data from JustWatch.',
  space: 'Space', del: 'Delete', clear: 'Clear', keyboard: 'On-screen keyboard', phoneTyping: 'Tip: type with your phone from the remote page.',
  // Settings
  sPhone: 'Phone as controller', sScan: 'Scan with your phone, or open', pin: 'PIN', inputReady: 'Gamepad, keyboard and touchpad are ready.',
  inputPreview: 'Phone input is in preview mode: this box doesn’t allow virtual controllers yet. Run install.sh with sudo.', newPin: 'New PIN',
  newPinDone: 'New PIN. Paired phones need to enter it again.', phonesNow: '{n} phone connected', phonesNowPlural: '{n} phones connected',
  sTv: 'TV', cecOn: 'HDMI-CEC through {backend}. The TV turns off when Couch sleeps and on when it wakes.',
  cecOff: 'No HDMI-CEC device found. Most PC graphics cards can’t control the TV; the Steam Deck dock or a USB-CEC adapter can.',
  tvOn: 'Turn TV on', tvOff: 'Turn TV off', sent: 'Sent',
  sLook: 'Screen', language: 'Language', langAuto: 'Automatic', textSize: 'Text size', sizeStandard: 'Standard', sizeLarge: 'Large', sizeLargest: 'Largest',
  buttons: 'Button labels', btnAuto: 'Automatic', btnKeyboard: 'Keyboard', idle: 'Dim the screen when idle', idleOff: 'Never', minutes: '{n} min',
  sStreaming: 'Streaming', country: 'Country for where to watch', tmdbKey: 'TMDB key', tmdbSet: 'set',
  tmdbHelp: 'Free from themoviedb.org (Settings, API). Needed to search streaming availability.', pasteKey: 'Paste key', replaceKey: 'Replace key', save: 'Save', saved: 'Saved',
  servicesOnHome: 'Services on the home screen',
  sProfiles: 'Profiles', remove: 'Remove', name: 'Name', addProfile: 'Add profile', profileAdded: 'Profile added',
  profilesHelp: 'Profiles keep their own favourites and recently played. Steam accounts are switched in Steam.',
  sHidden: 'Hidden', noneHidden: 'Nothing is hidden. Press Options on a tile to hide it.', show: 'Show',
  sUpdates: 'Updates', checkUpdates: 'Check for updates', updateReady: 'An update is ready ({v}).', upToDate: 'Up to date ({v}).', updateNow: 'Update now', updating: 'Updating. Couch restarts in a moment.',
  sSystem: 'System', rescan: 'Rescan library', found: 'Found {n} games and apps',
  aboutLayer: 'Couch is a layer over Steam, SteamOS or Bazzite, not an operating system. Games open through their own stores; streaming apps open in your browser.',
  aboutSim: 'This is a simulated box for development: games and art are made up, and nothing really launches.',
  // Idle
  idleWake: 'Press any button',
  // Remote (phone)
  rTitle: 'Couch', rEnterPin: 'Enter the PIN shown on the TV, in Settings.', rRemote: 'Remote', rGamepad: 'Gamepad', rKeyboard: 'Keyboard', rTouchpad: 'Touchpad',
  rConnected: 'Connected', rPreview: 'Connected, preview only', rConnecting: 'Connecting', rReconnecting: 'Reconnecting', rPlayer: 'Player {n}',
  rTypeHere: 'Type here, then Send', rSend: 'Send to TV', rTypeNote: 'In Couch’s own boxes, like Search, anything types, accents too. In games and apps, letters, numbers and common symbols type on a US layout, and accents and emoji don’t.',
  rTextLabel: 'Text to type on the TV', rLeftClick: 'Left click', rRightClick: 'Right click', rMode: 'Mode',
  rTouchLabel: 'Touchpad. Drag to move the pointer, tap to click, two fingers to scroll.',
  rUp: 'Up', rDown: 'Down', rLeft: 'Left', rRight: 'Right', rOk: 'OK', rBack: 'Back', rHome: 'Home', rPlayPause: 'Play or pause', rVolDown: 'Volume down', rVolUp: 'Volume up', rMute: 'Mute',
  rDelete: 'Delete', rWrongPin: 'That PIN doesn’t match the one on the TV.',
  // Kid profiles
  kidProfile: 'Kid profile', kidBadge: 'Kid', kidChoose: 'Choose what {name} can open', kidChosen: '{n} chosen',
  kidHelp: 'A kid profile shows only what you choose, and leaving it needs the parent PIN. It isn’t a lock: Steam and the desktop are still on this PC. For real limits on games and playtime, use Steam Families in Steam’s settings.',
  kidEmpty: 'Nothing here yet. A grown-up can choose games for this profile in Settings.',
  kidBlocked: 'This profile can’t open that. A grown-up can add it in Settings.',
  parentPinNew: 'Choose a 4-digit parent PIN', parentPinAgain: 'Enter the same PIN again', parentPinEnter: 'Enter the parent PIN',
  parentPinWrong: 'That isn’t the parent PIN.', parentPinLocked: 'Too many tries. Wait a minute, then try again.', parentPinMismatch: 'Those didn’t match. Start again.',
  parentPinChange: 'Change parent PIN', parentPinSet: 'Parent PIN saved.', pinDigits: '{n} of 4 digits entered',
};

export type Key = keyof typeof en;

const es: Record<Key, string> = {
  home: 'Inicio', games: 'Juegos', watch: 'Ver y escuchar', search: 'Buscar', settings: 'Ajustes',
  rowContinue: 'Continuar', rowFavourites: 'Favoritos', rowWatch: 'Ver', rowGames: 'Juegos', rowMusic: 'Música', rowApps: 'Apps',
  emptyLibrary: 'Aún no hay nada. Instala juegos en Steam, Heroic o Lutris, o activa servicios de streaming en Ajustes, y elige Volver a buscar.',
  vacuumTip: 'Para usar YouTube con un mando, instala la app gratuita VacuumTube desde Flathub (búscala en Discover o mira flathub.org/apps/rocks.shy.VacuumTube). El mosaico de YouTube la abre cuando ya está instalada.',
  streamingNote: 'Las apps de streaming se abren a pantalla completa en el navegador. La calidad de imagen es la que cada servicio permite en un navegador de Linux, a menudo menor que en la app de un televisor.',
  simulated: 'Equipo simulado',
  srcSteam: 'Steam', srcShortcut: 'No de Steam', srcHeroic: 'Epic y GOG', srcLutris: 'Lutris', srcRetroarch: 'RetroArch', srcService: 'Streaming', srcFlatpak: 'App',
  all: 'Todos',
  playedToday: 'Jugado hoy', playedYesterday: 'Jugado ayer', playedDaysAgo: 'Jugado hace {n} días', playedOn: 'Jugado el {date}',
  playedMinutes: '{n} min jugados', playedHour: '1 hora jugada', playedHours: '{n} horas jugadas', neverPlayed: 'Aún sin jugar',
  play: 'Jugar', openApp: 'Abrir', details: 'Detalles', lastPlayed: 'Última vez', timePlayed: 'Tiempo jugado', store: 'Tienda', inFavourites: 'En favoritos',
  sortRecent: 'Jugados hace poco', sortAZ: 'De la A a la Z', gamesCount: '{n} juegos', gameCount: '1 juego', loading: 'Cargando tu biblioteca',
  sounds: 'Sonidos', soundsHint: 'Clics cortos al moverte y abrir cosas.', on: 'Sí', off: 'No', retry: 'Reintentar',
  hintOpen: 'Abrir', hintBack: 'Atrás', hintFavourite: 'Favorito', hintSearch: 'Buscar', hintOptions: 'Detalles', hintSettings: 'Ajustes', hintSections: 'Secciones',
  opening: 'Abriendo {title}', openingHelp: 'Un juego puede tardar un minuto en arrancar.', openingApp: 'Se abre en un momento.', closeThis: 'Cerrar',
  couldNotOpen: 'No se pudo abrir {title}.', notFound: 'No se encontró. Prueba a volver a buscar en la biblioteca.',
  addedFav: 'Añadido a favoritos', removedFav: 'Quitado de favoritos', hidden: '{title} está oculto. Puedes mostrarlo de nuevo en Ajustes.',
  phoneConnected: 'Teléfono conectado', serverDown: 'No se pudo conectar con Couch. Puede que aún se esté iniciando.',
  options: 'Opciones', open: 'Abrir', addFav: 'Añadir a favoritos', removeFav: 'Quitar de favoritos', hide: 'Ocultar en Couch', cancel: 'Cancelar',
  power: 'Encendido', sleep: 'Suspender', sleepHint: 'El televisor también se apaga, si admite HDMI-CEC.', restart: 'Reiniciar', shutdown: 'Apagar', didntWork: 'No funcionó.',
  whoIsPlaying: '¿Quién juega?', switchProfile: 'Perfil: {name}. Cambiar de perfil',
  searchPlaceholder: 'Un juego, una película, una serie', searchIntro: 'Busca entre tus juegos y apps, y descubre dónde ver cualquier película o serie.',
  inLibrary: 'En tu biblioteca', notOwned: 'Nada en tu biblioteca coincide con «{q}».', searching: 'Buscando',
  whereToWatch: 'Dónde verlo', addTmdb: 'Añade una clave gratuita de TMDB en Ajustes para ver cuál de tus servicios tiene «{q}».',
  nothingFound: 'No se encontró nada para «{q}».', watchOn: 'Ver en {service}', alsoOn: 'También en {list}', notStreaming: 'No disponible en streaming en {region}',
  tmdbNotice: 'Este producto usa TMDB y las API de TMDB, pero TMDB no lo respalda, certifica ni aprueba. Datos de streaming de JustWatch.',
  space: 'Espacio', del: 'Borrar', clear: 'Vaciar', keyboard: 'Teclado en pantalla', phoneTyping: 'Consejo: escribe con tu teléfono desde la página del control remoto.',
  sPhone: 'El teléfono como mando', sScan: 'Escanea con tu teléfono o abre', pin: 'PIN', inputReady: 'Mando, teclado y panel táctil listos.',
  inputPreview: 'El teléfono funciona en modo de prueba: este equipo aún no permite mandos virtuales. Ejecuta install.sh con sudo.', newPin: 'Nuevo PIN',
  newPinDone: 'Nuevo PIN. Los teléfonos vinculados tendrán que introducirlo otra vez.', phonesNow: '{n} teléfono conectado', phonesNowPlural: '{n} teléfonos conectados',
  sTv: 'Televisor', cecOn: 'HDMI-CEC mediante {backend}. El televisor se apaga cuando Couch se suspende y se enciende cuando despierta.',
  cecOff: 'No se encontró ningún dispositivo HDMI-CEC. La mayoría de las tarjetas gráficas de PC no pueden controlar el televisor; el dock del Steam Deck o un adaptador USB-CEC sí.',
  tvOn: 'Encender el televisor', tvOff: 'Apagar el televisor', sent: 'Enviado',
  sLook: 'Pantalla', language: 'Idioma', langAuto: 'Automático', textSize: 'Tamaño del texto', sizeStandard: 'Normal', sizeLarge: 'Grande', sizeLargest: 'Muy grande',
  buttons: 'Nombres de los botones', btnAuto: 'Automático', btnKeyboard: 'Teclado', idle: 'Atenuar la pantalla sin actividad', idleOff: 'Nunca', minutes: '{n} min',
  sStreaming: 'Streaming', country: 'País para dónde verlo', tmdbKey: 'Clave de TMDB', tmdbSet: 'guardada',
  tmdbHelp: 'Gratis en themoviedb.org (Ajustes, API). Hace falta para buscar dónde ver algo.', pasteKey: 'Pega la clave', replaceKey: 'Cambiar la clave', save: 'Guardar', saved: 'Guardado',
  servicesOnHome: 'Servicios en la pantalla de inicio',
  sProfiles: 'Perfiles', remove: 'Quitar', name: 'Nombre', addProfile: 'Añadir perfil', profileAdded: 'Perfil añadido',
  profilesHelp: 'Cada perfil guarda sus favoritos y lo último que jugó. Las cuentas de Steam se cambian en Steam.',
  sHidden: 'Ocultos', noneHidden: 'No hay nada oculto. Pulsa Opciones sobre un elemento para ocultarlo.', show: 'Mostrar',
  sUpdates: 'Actualizaciones', checkUpdates: 'Buscar actualizaciones', updateReady: 'Hay una actualización lista ({v}).', upToDate: 'Al día ({v}).', updateNow: 'Actualizar ahora', updating: 'Actualizando. Couch se reinicia en un momento.',
  sSystem: 'Sistema', rescan: 'Volver a buscar', found: 'Se encontraron {n} juegos y apps',
  aboutLayer: 'Couch es una capa sobre Steam, SteamOS o Bazzite, no un sistema operativo. Los juegos se abren desde sus propias tiendas y las apps de streaming en tu navegador.',
  aboutSim: 'Este es un equipo simulado para desarrollo: los juegos y las portadas son inventados y nada se abre de verdad.',
  idleWake: 'Pulsa cualquier botón',
  rTitle: 'Couch', rEnterPin: 'Introduce el PIN que aparece en el televisor, en Ajustes.', rRemote: 'Control', rGamepad: 'Mando', rKeyboard: 'Teclado', rTouchpad: 'Panel táctil',
  rConnected: 'Conectado', rPreview: 'Conectado, solo prueba', rConnecting: 'Conectando', rReconnecting: 'Reconectando', rPlayer: 'Jugador {n}',
  rTypeHere: 'Escribe aquí y pulsa Enviar', rSend: 'Enviar al televisor', rTypeNote: 'En los campos de Couch, como Buscar, se escribe todo, con tildes y ñ. En juegos y apps, las letras, los números y los símbolos comunes se escriben con distribución de EE. UU., y las tildes, la ñ y los emojis no.',
  rTextLabel: 'Texto para escribir en el televisor', rLeftClick: 'Clic izquierdo', rRightClick: 'Clic derecho', rMode: 'Modo',
  rTouchLabel: 'Panel táctil. Arrastra para mover el puntero, toca para hacer clic, dos dedos para desplazarte.',
  rUp: 'Arriba', rDown: 'Abajo', rLeft: 'Izquierda', rRight: 'Derecha', rOk: 'OK', rBack: 'Atrás', rHome: 'Inicio', rPlayPause: 'Reproducir o pausar', rVolDown: 'Bajar volumen', rVolUp: 'Subir volumen', rMute: 'Silenciar',
  rDelete: 'Borrar', rWrongPin: 'Ese PIN no coincide con el del televisor.',
  kidProfile: 'Perfil infantil', kidBadge: 'Infantil', kidChoose: 'Elige lo que {name} puede abrir', kidChosen: '{n} elegidos',
  kidHelp: 'Un perfil infantil muestra solo lo que eliges, y para salir de él hace falta el PIN parental. No es un candado: Steam y el escritorio siguen en este PC. Para límites reales de juegos y tiempo de juego, usa Familias de Steam en los ajustes de Steam.',
  kidEmpty: 'Aquí aún no hay nada. Una persona adulta puede elegir juegos para este perfil en Ajustes.',
  kidBlocked: 'Este perfil no puede abrir eso. Una persona adulta puede añadirlo en Ajustes.',
  parentPinNew: 'Elige un PIN parental de 4 cifras', parentPinAgain: 'Escribe el mismo PIN otra vez', parentPinEnter: 'Escribe el PIN parental',
  parentPinWrong: 'Ese no es el PIN parental.', parentPinLocked: 'Demasiados intentos. Espera un minuto y vuelve a intentarlo.', parentPinMismatch: 'No coinciden. Empieza de nuevo.',
  parentPinChange: 'Cambiar PIN parental', parentPinSet: 'PIN parental guardado.', pinDigits: '{n} de 4 cifras escritas',
};

export type Lang = 'en' | 'es';
const dicts: Record<Lang, Record<Key, string>> = { en, es };

export function pickLang(setting: string | undefined, browser = typeof navigator === 'undefined' ? 'en' : navigator.language): Lang {
  if (setting === 'en' || setting === 'es') return setting;
  return browser.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function translate(lang: Lang, key: Key, vars?: Record<string, string | number>): string {
  let s = dicts[lang][key] ?? en[key];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export const LangContext = createContext<Lang>('en');

export function useT() {
  const lang = useContext(LangContext);
  return Object.assign((key: Key, vars?: Record<string, string | number>) => translate(lang, key, vars), { lang });
}
