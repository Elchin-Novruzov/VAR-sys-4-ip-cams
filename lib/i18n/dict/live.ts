import type { Entry } from "../translate";

/** The live grid (components/live-grid.tsx) and the analytics the court computer's drawings put over the pictures
 *  (lib/overlay-draw.ts, drawn on a canvas). Wording rules: see shell.ts. */
export const LIVE = {
  "lg.cameraShown": { en: "cameras shown", ru: "камеры на экране", az: "göstərilən kameralar" },
  "lg.both": { en: "Both", ru: "Обе", az: "Hər ikisi" },
  "lg.all": { en: "All", ru: "Все", az: "Hamısı" },
  "lg.focus": { en: "Focus", ru: "Одна", az: "Fokus" },
  "lg.showOne": { en: "show one camera", ru: "показать одну камеру", az: "bir kameranı göstər" },
  "lg.syncTip": {
    en: "Distance between synchronized camera clocks",
    ru: "Разница между синхронизированными часами камер",
    az: "Sinxronlaşdırılmış kamera saatları arasındakı fərq",
  },
  "lg.inSync": { en: "In sync", ru: "Синхронно", az: "Sinxrondur" },
  "lg.syncing": { en: "Syncing {n} s", ru: "Синхронизация: {n} с", az: "Sinxronlaşır: {n} san" },
  "lg.paused": { en: "Paused", ru: "Пауза", az: "Pauza" },
  "lg.camsTip": { en: "{k} of {n} cameras streaming", ru: "Камер в эфире: {k} из {n}", az: "Yayımda olan kameralar: {k} / {n}" },
  "lg.liveK": { en: "Live · {k}/{n}", ru: "Эфир · {k}/{n}", az: "Canlı · {k}/{n}" },
  "lg.noSignal": { en: "No signal", ru: "Нет сигнала", az: "Siqnal yoxdur" },
  "lg.excluded": {
    en: "Live picture: this camera is not in the replay",
    ru: "Прямой эфир: этой камеры нет в повторе",
    az: "Canlı görüntü, bu təkrarda yoxdur",
  },
  "lg.backLive": { en: "Back to live", ru: "К эфиру", az: "Canlıya qayıt" },
  "lg.tapStart": { en: "Tap to start live", ru: "Нажмите, чтобы включить эфир", az: "Canlı yayımı başlatmaq üçün toxunun" },
  "lg.lastN": { en: "Last {n} s", ru: "Последние {n} с", az: "Son {n} san" },
  "lg.backLiveTip": { en: "Back to live (End)", ru: "Вернуться к эфиру (End)", az: "Canlıya qayıt (End)" },
  "lg.back10Tip": {
    en: "Open the replay page, 10 seconds back",
    ru: "Открыть повтор: 10 секунд назад",
    az: "Təkrar səhifəsini aç: 10 saniyə geri",
  },
  "lg.playback": { en: "Playback", ru: "Воспроизведение", az: "Oxutma" },
  "lg.back3": { en: "Back 3 seconds", ru: "Назад на 3 с", az: "3 san geri" },
  "lg.back3Tip": { en: "Back 3 seconds (←)", ru: "Назад на 3 с (←)", az: "3 san geri (←)" },
  "lg.fwd3": { en: "Forward 3 seconds", ru: "Вперёд на 3 с", az: "3 san irəli" },
  "lg.fwd3Tip": { en: "Forward 3 seconds (→)", ru: "Вперёд на 3 с (→)", az: "3 san irəli (→)" },
  "lg.playTip": { en: "Play (K)", ru: "Пуск (K)", az: "Oxut (K)" },
  "lg.pauseTip": { en: "Pause (K)", ru: "Пауза (K)", az: "Pauza (K)" },
  "lg.hint": {
    en: "Double-tap either side to skip 3 s",
    ru: "Двойное нажатие у края: ±3 с",
    az: "Kənara iki dəfə toxunun: ±3 san",
  },
  "lg.fullTip": {
    en: "Open this moment in the replay",
    ru: "Открыть этот момент в повторе",
    az: "Bu anı təkrarda aç",
  },
  "lg.expired": {
    en: "Press Play to continue from this frame in the replay.",
    ru: "Нажмите «Пуск», чтобы продолжить с этого кадра в повторе.",
    az: "Təkrarda bu kadrdan davam etmək üçün «Oxut» düyməsini basın.",
  },
  "lg.plus3": { en: "+3 s", ru: "+3 с", az: "+3 san" },
  "lg.minus3": { en: "−3 s", ru: "−3 с", az: "−3 san" },

  // ---- a tile's messages ----
  "lg.noHls": {
    en: "This browser cannot play the live stream.",
    ru: "Этот браузер не может воспроизвести прямой эфир.",
    az: "Bu brauzer canlı yayımı göstərə bilmir.",
  },
  "lg.notStreaming": {
    en: "This camera is not streaming right now.",
    ru: "Эта камера сейчас не в эфире.",
    az: "Bu kamera hazırda yayımda deyil.",
  },
  "lg.dropped": {
    en: "The live picture dropped. Reconnecting…",
    ru: "Эфир прервался. Переподключение…",
    az: "Canlı görüntü kəsildi. Yenidən qoşulur…",
  },
  "lg.reconnecting": { en: "Reconnecting…", ru: "Переподключение…", az: "Yenidən qoşulur…" },
  "lg.retry": {
    en: "Trying again every few seconds",
    ru: "Повторные попытки каждые несколько секунд",
    az: "Bir neçə saniyədən bir yenidən cəhd edilir",
  },
  // (cameras whose video format this browser cannot show, also on the replay page and where a saved clip plays: the
  // sentence once for all of them, the word in a tile beside others that do play: components/cannot-show.tsx)
  "lg.noPicture": { en: "No picture", ru: "Нет картинки", az: "Görüntü yoxdur" },
  "lg.cannotShow": {
    en: "This browser cannot show the camera's pictures. Open the page in Chrome, Edge or Safari, or on another device.",
    ru: "Этот браузер не может показать картинку с камеры. Откройте страницу в Chrome, Edge или Safari либо на другом устройстве.",
    az: "Bu brauzer kameranın görüntüsünü göstərə bilmir. Səhifəni Chrome, Edge və ya Safari brauzerində, yaxud başqa cihazda açın.",
  },

  // ---- the analytics drawn over a picture ----
  "ov.call": { en: "CALL", ru: "РЕШЕНИЕ", az: "QƏRAR" },
  "ov.lastCall": { en: "last call · {clock} · {n} s ago", ru: "последнее решение · {clock} · {n} сек назад", az: "son qərar · {clock} · {n} san əvvəl" },
  "ov.noAnalytics": { en: "No analytics at this moment", ru: "В этот момент аналитики нет", az: "Bu anda analitika yoxdur" },
  "ov.shots": { en: "{n} shots", ru: "Ударов: {n}", az: "Zərbə: {n}" },
  "ov.shot1": { en: "1 shot", ru: "Ударов: 1", az: "Zərbə: 1" },
  "ov.rallyS": { en: "Rally {s} s", ru: "Розыгрыш {s} с", az: "Epizod {s} san" },
  "ov.rally": { en: "Rally", ru: "Розыгрыш", az: "Epizod" },
  "ov.between": { en: "Between rallies", ru: "Между розыгрышами", az: "Epizodlar arası" },
  "ov.lastShot": { en: "Last shot {parts}", ru: "Последний удар {parts}", az: "Son zərbə {parts}" },

  // ---- the courts page, and a court whose cameras never connected (cr = control room) ----
  "cr.free": { en: "Free", ru: "Свободен", az: "Boşdur" },
  "cr.until": { en: "Playing until {at}", ru: "Игра до {at}", az: "Oyun gedir, bitmə vaxtı {at}" },
  "cr.playing": { en: "A game is on", ru: "Идёт игра", az: "Oyun gedir" },
  "cr.start": { en: "Start a game", ru: "Начать игру", az: "Oyuna başla" },
  "cr.openGame": { en: "Open game", ru: "Открыть игру", az: "Oyunu aç" },
  // free, and its computer still plays on another court (one computer, one game at a time)
  "cr.canAt": { en: "Can start at {at}", ru: "Начать можно в {at}", az: "Ən tez başlama vaxtı: {at}" },
  "cr.canAfter": { en: "Can start when {court} has finished", ru: "Начать можно после игры: {court}", az: "Bu oyundan sonra başlamaq olar: {court}" },
  "cr.after": { en: "when {court} has finished", ru: "когда закончится игра: {court}", az: "bu oyun bitəndən sonra: {court}" },
  "cr.here": { en: "you are here", ru: "вы здесь", az: "siz buradasınız" },
  "cr.camsWork": { en: "Cameras work", ru: "Камеры работают", az: "Kameralar işləyir" },
  "cr.camWorks": { en: "Camera works", ru: "Камера работает", az: "Kamera işləyir" },
  "cr.lost": { en: "No signal: {cams}", ru: "Нет сигнала: {cams}", az: "Siqnal yoxdur: {cams}" },
  "cr.noVideo": { en: "No picture from the courts right now", ru: "Сейчас нет видео с кортов", az: "Hazırda kortlardan görüntü gəlmir" },
  "cr.noPc": {
    en: "The court computer is not answering",
    ru: "Компьютер корта не отвечает",
    az: "Kortun kompüteri cavab vermir",
  },
  "cr.notConnected": {
    en: "{court} · cameras not connected yet",
    ru: "{court} · камеры ещё не подключены",
    az: "{court} · kameralar hələ qoşulmayıb",
  },
  "cr.notConnectedCard": {
    en: "Cameras not connected yet",
    ru: "Камеры ещё не подключены",
    az: "Kameralar hələ qoşulmayıb",
  },
  "cr.camNever": { en: "not connected", ru: "не подключена", az: "qoşulmayıb" },

  // ---- the error pages (app/error.tsx, app/global-error.tsx) and a share link that could not be loaded ----
  "er.title": { en: "Something went wrong", ru: "Что-то пошло не так", az: "Nəsə alınmadı" },
  "er.text": {
    en: "The page could not load. Try again in a minute.",
    ru: "Страница не загрузилась. Попробуйте ещё раз через минуту.",
    az: "Səhifə yüklənmədi. Bir dəqiqədən sonra yenidən cəhd edin.",
  },
  "er.retry": { en: "Try again", ru: "Повторить", az: "Yenidən cəhd et" },
  "er.clip": {
    en: "Can't load this clip right now, try again in a minute.",
    ru: "Сейчас клип не загружается, попробуйте через минуту.",
    az: "Klipi hazırda yükləmək olmur, bir dəqiqədən sonra yenidən cəhd edin.",
  },
} satisfies Record<string, Entry>;
