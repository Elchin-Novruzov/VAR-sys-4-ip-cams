import type { Entry } from "../translate";

/** The site's frame: page titles, the header, the words every page shares, sign-in, the courts page, the saved
 *  moments, the accounts and the public share page.
 *
 *  English is the source of truth. The wording follows the court website's tables (padel_analytics
 *  inout/court_web/static/i18n.js): replay = Повтор / Təkrar, live = Эфир / Canlı, call = решение / qərar,
 *  camera = камера / kamera, court = корт / kort, game = игра / oyun, point = очко / xal, clip = клип / klip,
 *  moment = момент / an.
 *  Rules: Azerbaijani never has a case suffix after a number or a placeholder; Russian never declines a team or
 *  player name (a name is a label: "Очко: {team}") and counts read "Решений: {n}", so no plural is needed. */
export const SHELL = {
  // ---- page titles and the install name ----
  // ({club} = the club whose computer this is, lib/own-club.ts. The "Any" sentences are the other clubs': their
  // names can be Russian words, and those would have to be declined inside the first club's sentences)
  "meta.title": { en: "VAR Replay · {club}", ru: "VAR-повтор · {club}", az: "VAR təkrarı · {club}" },
  "meta.desc": {
    en: "{club} court replay: rewind, slow motion, zoom, save a clip.",
    ru: "Повтор игры на кортах {club}: перемотка, замедление, увеличение, сохранение клипа.",
    az: "{club} kortlarında oyunun təkrarı: geri çəkin, yavaşladın, böyüdün, klip saxlayın.",
  },
  "meta.descAny": {
    en: "{club} court replay: rewind, slow motion, zoom, save a clip.",
    ru: "{club}: повтор игры — перемотка, замедление, увеличение, сохранение клипа.",
    az: "{club}: oyunun təkrarı — geri çəkin, yavaşladın, böyüdün, klip saxlayın.",
  },

  // ---- the words every page shares ----
  "c.live": { en: "Live", ru: "Эфир", az: "Canlı" },
  "c.replay": { en: "Replay", ru: "Повтор", az: "Təkrar" },
  "c.save": { en: "Save", ru: "Сохранить", az: "Saxla" },
  "c.tooOld": {
    en: "This browser is too old: the replay will not open here. iPhone and iPad need iOS 16.4 or newer.",
    ru: "Браузер слишком старый: повтор здесь не откроется. Для iPhone и iPad нужна iOS 16.4 или новее.",
    az: "Brauzer çox köhnədir: oyunun təkrarı burada açılmayacaq. iPhone və iPad üçün iOS 16.4 və ya daha yenisi lazımdır.",
  },
  "c.cancel": { en: "Cancel", ru: "Отмена", az: "Ləğv et" },
  "c.close": { en: "Close", ru: "Закрыть", az: "Bağla" },
  "c.open": { en: "Open", ru: "Открыть", az: "Aç" },
  "c.play": { en: "Play", ru: "Пуск", az: "Oxut" },
  "c.pause": { en: "Pause", ru: "Пауза", az: "Pauza" },
  "c.stop": { en: "Stop", ru: "Стоп", az: "Dayandır" },
  "c.undo": { en: "Undo", ru: "Отменить", az: "Geri al" },
  "c.loading": { en: "Loading", ru: "Загрузка", az: "Yüklənir" },
  "c.loadingDots": { en: "Loading…", ru: "Загрузка…", az: "Yüklənir…" },
  "c.connecting": { en: "Connecting", ru: "Подключение", az: "Qoşulur" },
  "c.tryAgain": { en: "Try again", ru: "Ещё раз", az: "Yenidən cəhd et" },
  "c.preview": { en: "Preview", ru: "Превью", az: "Önbaxış" },
  // the camera pickers' first option: short words in RU / AZ (they were cut: "Все камер", "Bütün kam")
  "c.allCameras": { en: "Cameras", ru: "Камеры", az: "Kameralar" }, // short: a phone's header has about 100 px for it
  "c.prevCamera": { en: "previous camera", ru: "предыдущая камера", az: "əvvəlki kamera" },
  "c.nextCamera": { en: "next camera", ru: "следующая камера", az: "növbəti kamera" },
  "c.prevCameraTip": { en: "Previous camera (,)", ru: "Предыдущая камера (,)", az: "Əvvəlki kamera (,)" },
  "c.nextCameraTip": { en: "Next camera (.)", ru: "Следующая камера (.)", az: "Növbəti kamera (.)" },
  "c.leaveFull": { en: "leave full screen", ru: "выйти из полноэкранного режима", az: "tam ekrandan çıx" },
  "c.fullOf": { en: "{label} full screen", ru: "{label}: во весь экран", az: "{label}: tam ekran" },
  "c.leaveFullTip": { en: "Leave full screen (Esc or F)", ru: "Выйти из полноэкранного режима (Esc или F)", az: "Tam ekrandan çıx (Esc və ya F)" },
  "c.fullTip": { en: "Full screen (F)", ru: "Во весь экран (F)", az: "Tam ekran (F)" },
  "c.back": { en: "Back", ru: "Назад", az: "Geri" },
  "c.backToCourts": { en: "back to courts", ru: "к кортам", az: "kortlara qayıt" },
  "c.hourUnit": { en: "h", ru: "ч", az: "saat" },
  "c.highSpeed": { en: "High-speed", ru: "Скоростные", az: "Sürətli" },

  // ---- units ----
  "u.s": { en: "s", ru: "с", az: "san" },
  "u.kb": { en: "KB", ru: "КБ", az: "KB" },
  "u.mb": { en: "MB", ru: "МБ", az: "MB" },
  "u.kmh": { en: "km/h", ru: "км/ч", az: "km/saat" },
  "u.m": { en: "m", ru: "м", az: "m" },

  // ---- language switch ----
  "lang.label": { en: "Language", ru: "Язык", az: "Dil" },

  // ---- the header menu (the same names and order as the court website's own bar); a menu word is its page's title ----
  "nav.control": { en: "Courts", ru: "Корты", az: "Kortlar" }, // the courts page's title (it was "Control room")
  "nav.courts": { en: "Courts", ru: "Корты", az: "Kortlar" },
  "nav.game": { en: "Live game", ru: "Игра", az: "Canlı oyun" },
  "nav.cameras": { en: "Cameras", ru: "Камеры", az: "Kameralar" },
  "nav.replay": { en: "Replay", ru: "Повтор", az: "Təkrar" },
  "nav.clips": { en: "Clips", ru: "Клипы", az: "Kliplər" },
  "nav.games": { en: "Results", ru: "Результаты", az: "Nəticələr" },
  "nav.highlights": { en: "Highlights", ru: "Моменты", az: "Anlar" },
  "nav.players": { en: "Players", ru: "Игроки", az: "Oyunçular" },
  "nav.admin": { en: "Admin", ru: "Админ", az: "Admin" },
  "nav.more": { en: "More", ru: "Ещё", az: "Digər" },
  "nav.menu": { en: "Menu", ru: "Меню", az: "Menyu" },
  "menu.you": { en: "Your account: {name}", ru: "Ваш профиль: {name}", az: "Profiliniz: {name}" },
  "menu.account": { en: "My account", ru: "Мой профиль", az: "Profilim" },
  "skip.content": { en: "Skip to content", ru: "К содержимому", az: "Məzmuna keç" },
  "skip.controls": { en: "Skip to player controls", ru: "Перейти к управлению видео", az: "Video idarəetməsinə keç" },
  "pick.title": { en: "Which court?", ru: "Какой корт?", az: "Hansı kort?" },
  "hdr.home": { en: "{club} VAR, courts", ru: "{club} VAR, корты", az: "{club} VAR, kortlar" },
  "hdr.accounts": { en: "Accounts", ru: "Учётные записи", az: "İstifadəçilər" },
  "session.ended": {
    en: "Your sign-in has ended, so the cameras stopped. Sign in again to carry on.",
    ru: "Сеанс завершён, поэтому камеры остановились. Войдите снова, чтобы продолжить.",
    az: "Sessiyanın vaxtı bitdi, ona görə kameralar dayandı. Davam etmək üçün yenidən daxil olun.",
  },
  "hdr.signOut": { en: "Sign out", ru: "Выйти", az: "Çıxış" },
  "hdr.signOutAsk": {
    en: "Sign out on this device? The name and password will be needed to come back.",
    ru: "Выйти на этом устройстве? Чтобы вернуться, понадобятся имя и пароль.",
    az: "Bu cihazda hesabdan çıxmaq istəyirsiniz? Qayıtmaq üçün ad və şifrə lazım olacaq.",
  },
  // on a court's own computer one sign-in serves both websites (lib/club-mode.ts), so signing out ends both
  "hdr.signOutAskClub": {
    en: "Sign out on this device? The court pages are signed out too.",
    ru: "Выйти на этом устройстве? Вы выйдете и со страниц корта.",
    az: "Bu cihazda hesabdan çıxmaq istəyirsiniz? Kort səhifələrindən də çıxacaqsınız.",
  },

  // ---- the court's touch screen (components/screen-bar.tsx): no menu, one way back ----
  "scr.back": { en: "Back to the game", ru: "Назад к игре", az: "Oyuna qayıt" },
  "scr.backIn": { en: "Back to the game in {n} s", ru: "Назад к игре через {n} с", az: "Oyuna qayıdış: {n} san" },
  "scr.stay": { en: "Touch the screen to stay", ru: "Коснитесь экрана, чтобы остаться", az: "Burada qalmaq üçün ekrana toxunun" },
  // nobody answers there: the network, or the court computer, is away
  "scr.noAnswer": {
    en: "The game page does not answer. It will open by itself.",
    ru: "Страница игры не отвечает. Она откроется сама.",
    az: "Oyun səhifəsi cavab vermir. Özü açılacaq.",
  },
  "scr.scan": { en: "Scan with your phone", ru: "Отсканируйте телефоном", az: "Telefonunuzla skan edin" },
  "scr.scanText": {
    en: "The clip opens on your phone. Save it there: the link ends on {date} at the latest.",
    ru: "Клип откроется на телефоне. Сохраните его: ссылка действует максимум до {date}.",
    az: "Klip telefonunuzda açılacaq. Onu telefonda saxlayın: link ən geci {date} tarixinədək işləyir.",
  },
  "scr.qrAlt": { en: "QR code of the clip", ru: "QR-код клипа", az: "Klipin QR kodu" },
  "scr.done": { en: "Done", ru: "Готово", az: "Hazır" },

  // ---- sign-in ----
  "login.play": { en: "I play here", ru: "Я здесь играю", az: "Mən burada oynayıram" },
  "login.playSub": { en: "My games, my level, my videos.", ru: "Мои игры, мой уровень, мои видео.", az: "Oyunlarım, səviyyəm, videolarım." },
  "login.mine": { en: "My page", ru: "Моя страница", az: "Səhifəm" }, // (the players' pages call it so: court_web club_i18n.js cl_mypage)
  "login.new": {
    en: "No page yet? The same button makes one.",
    ru: "Страницы ещё нет? Эта же кнопка её создаст.",
    az: "Hələ səhifəniz yoxdur? Elə bu düymə ilə yarada bilərsiniz.",
  },
  "login.work": { en: "I work here", ru: "Я здесь работаю", az: "Mən burada işləyirəm" },
  "login.workSub": {
    en: "With the name and password the club gave you.",
    ru: "С именем и паролем, которые дал клуб.",
    az: "Klubun verdiyi ad və şifrə ilə.",
  },
  "login.board": { en: "Leaderboard", ru: "Рейтинг", az: "Reytinq" },
  "login.screen": { en: "Connect a court's screen", ru: "Подключить экран корта", az: "Kort ekranını qoş" },
  "login.tv": { en: "Connect a TV", ru: "Подключить телевизор", az: "Televizoru qoş" },
  "login.title": { en: "Sign in", ru: "Войти", az: "Daxil ol" },
  "login.wait": {
    en: "Too many tries: wait five minutes, then try again.",
    ru: "Слишком много попыток: подождите пять минут, затем повторите.",
    az: "Həddən çox cəhd etdiniz: beş dəqiqə gözləyin, sonra yenidən yoxlayın.",
  },
  "login.wrong": {
    en: "Wrong name or password. If you play here, use “My page”.",
    ru: "Неверное имя или пароль. Если вы здесь играете, нажмите «Моя страница».",
    az: "Ad və ya şifrə yanlışdır. Burada oynayırsınızsa, «Səhifəm» düyməsinə toxunun.",
  },
  "login.id": { en: "Email or name", ru: "Email или имя", az: "E-poçt və ya ad" },
  "login.password": { en: "Password", ru: "Пароль", az: "Şifrə" },
  "login.remember": { en: "Keep me signed in for 30 days", ru: "Оставаться в системе 30 дней", az: "Məni 30 gün yadda saxla" },
  "login.rememberHint": {
    en: "Otherwise the session ends after 8 hours.",
    ru: "Иначе сеанс закончится через 8 часов.",
    az: "Əks halda sessiya 8 saat sonra bitəcək.",
  },
  "pw.hide": { en: "hide password", ru: "скрыть пароль", az: "şifrəni gizlət" },
  "pw.show": { en: "show password", ru: "показать пароль", az: "şifrəni göstər" },
  "pw.hideTip": { en: "Hide password", ru: "Скрыть пароль", az: "Şifrəni gizlət" },
  "pw.showTip": { en: "Show password", ru: "Показать пароль", az: "Şifrəni göstər" },
  // the ticket of the court website was old or already used (app/court-login)
  "again.title": { en: "Sign-in link expired", ru: "Ссылка для входа устарела", az: "Giriş linkinin vaxtı bitib" },
  "again.text": {
    en: "It works once, for a minute.",
    ru: "Она действует одну минуту и только один раз.",
    az: "Link birdəfəlikdir və cəmi bir dəqiqə işləyir.",
  },
  "again.button": { en: "Sign in again", ru: "Войти снова", az: "Yenidən daxil ol" },

  // ---- page not found ----
  "nf.title": { en: "Out of the court", ru: "Вне корта", az: "Kortdan kənarda" },
  "nf.text": {
    en: "This page does not exist, or the clip was removed.",
    ru: "Такой страницы нет, или клип удалён.",
    az: "Belə səhifə yoxdur və ya klip silinib.",
  },
  "nf.back": { en: "Back to the courts", ru: "Назад к кортам", az: "Kortlara qayıt" },

  // ---- the courts page (the control room) ----
  // the page's title is the menu's word ("Courts"; it was "Control room")
  "courts.h1a": { en: "Courts", ru: "Корты", az: "Kortlar" },
  "courts.h1b": { en: "", ru: "", az: "" },
  "courts.lead": {
    en: "Replay any moment of the last {hours} hours from both ends of the court, mark the incident, rock it back and forth, and save it for the players.",
    ru: "Запись хранится {hours} ч. Пересматривайте любой момент с обеих сторон корта, отмечайте спорные, перематывайте вперёд и назад и сохраняйте клипы для игроков.",
    az: "Çəkilişlər {hours} saat saxlanılır. İstənilən ana kortun hər iki tərəfindən baxın, mübahisəli anı işarələyin, irəli-geri çəkin və oyunçular üçün klip saxlayın.",
  },
  "courts.startGame": { en: "Start or follow a game", ru: "Начать игру или следить за ней", az: "Oyunu başlat və ya izlə" },
  "courts.clock": { en: "Court time · Baku", ru: "Время в Баку", az: "Bakı vaxtı" },
  "courts.mediaOk": { en: "Media server online", ru: "Медиасервер работает", az: "Media server işləyir" },
  "courts.mediaDown": { en: "Media server unreachable", ru: "Медиасервер недоступен", az: "Media server əlçatmazdır" },
  "courts.camsStreaming": { en: "{k}/{n} cameras streaming", ru: "Камеры в эфире: {k}/{n}", az: "Yayımda olan kameralar: {k}/{n}" },
  "courts.choose": { en: "Choose a court", ru: "Выберите корт", az: "Kortu seçin" },
  "courts.title": { en: "Courts", ru: "Корты", az: "Kortlar" },
  "courts.replayOf": { en: "{court} replay", ru: "Повтор: {court}", az: "Təkrar: {court}" },
  "courts.liveOf": { en: "{k} of {n} cameras live", ru: "Камер в эфире: {k} из {n}", az: "Canlı kameralar: {k} / {n}" },
  "courts.noStream": { en: "No camera streaming", ru: "Нет камер в эфире", az: "Heç bir kamera yayımda deyil" },
  "courts.hoursReplay": { en: "{h} h of recordings", ru: "Записи за {h} ч", az: "Təkrar: son {h} saat" },
  "courts.varCams": { en: "VAR cameras", ru: "Камеры VAR", az: "VAR kameraları" },
  "courts.detCams": { en: "Detector cameras", ru: "Камеры детектора", az: "Detektor kameraları" },
  "courts.streamingK": { en: "{k}/{n} streaming", ru: "В эфире: {k}/{n}", az: "Yayımda: {k}/{n}" },
  "courts.streaming": { en: "streaming", ru: "в эфире", az: "yayımda" },
  "courts.noSignal": { en: "no stream", ru: "нет сигнала", az: "siqnal yoxdur" },
  "courts.btnReplay": { en: "Replay", ru: "Повтор", az: "Təkrar" },
  "courts.btnLive": { en: "Live picture", ru: "Прямой эфир", az: "Canlı görüntü" },
  "courts.instant": { en: "Instant replay", ru: "Мгновенный повтор", az: "Ani təkrar" },
  "courts.statCams": { en: "Cameras streaming", ru: "Камеры в эфире", az: "Yayımda olan kameralar" },
  "courts.statHours": { en: "Hours of replay", ru: "Часов записи", az: "Təkrar saatları" },
  "courts.statSaved": { en: "Saved clips", ru: "Сохранённые клипы", az: "Saxlanmış kliplər" },
  "courts.statFps": { en: "Frames a second, top camera", ru: "Кадров в секунду, лучшая камера", az: "Saniyədə kadr, ən sürətli kamera" },
  "courts.howEyebrow": { en: "How a review works", ru: "Как проходит разбор", az: "Baxış necə keçir" },
  "courts.howTitle": { en: "Four taps to the truth", ru: "Четыре касания до истины", az: "Həqiqətə dörd toxunuş" },
  "courts.howNote": {
    en: "The players decide. The replay shows them what happened, from every angle.",
    ru: "Решают игроки. Повтор показывает, что произошло, со всех ракурсов.",
    az: "Qərarı oyunçular verir. Təkrar baş verənləri hər rakursdan göstərir.",
  },
  "courts.recentEyebrow": { en: "Clips", ru: "Клипы", az: "Kliplər" },
  "courts.recentTitle": { en: "Recently saved", ru: "Недавно сохранённые", az: "Son saxlananlar" },
  "courts.seeAll": { en: "See all", ru: "Все", az: "Hamısına bax" },
  "courts.deskEyebrow": { en: "At the desk", ru: "За компьютером", az: "Kompüter arxasında" },
  "courts.deskTitle": { en: "Pro controls", ru: "Клавиши", az: "Klavişlər" },
  "courts.k.play": { en: "Play or pause", ru: "Пуск или пауза", az: "Başlat və ya dayandır" },
  "courts.k.ten": { en: "Ten seconds back / on", ru: "Назад / вперёд на 10 с", az: "10 san geri / irəli" },
  "courts.k.frame": { en: "One frame", ru: "Один кадр", az: "Bir kadr" },
  "courts.k.mark": { en: "Mark the incident", ru: "Отметить спорный момент", az: "Mübahisəli anı işarələ" },
  "courts.k.rock": { en: "Rock it back and forth", ru: "Прокрутить туда-сюда", az: "İrəli-geri göstər" },
  "courts.k.loop": { en: "Loop it", ru: "Зациклить", az: "Təkrar-təkrar göstər" },
  "courts.k.prevNext": { en: "Previous / next incident", ru: "Предыдущий / следующий спорный момент", az: "Əvvəlki / növbəti mübahisəli an" },
  "courts.k.save": { en: "Save a clip", ru: "Сохранить клип", az: "Klip saxla" },
  "courts.k.live": { en: "Back to live", ru: "Вернуться к эфиру", az: "Canlıya qayıt" },
  "courts.tick1": { en: "Replay", ru: "Повтор", az: "Təkrar" },
  "courts.tick2": { en: "Mark the incident", ru: "Отметьте спорный момент", az: "Mübahisəli anı işarələyin" },
  "courts.tick3": { en: "Rock it back and forth", ru: "Прокрутите туда-сюда", az: "İrəli-geri baxın" },
  "courts.tick4": { en: "Slow motion", ru: "Замедление", az: "Yavaş hərəkət" },
  "courts.tick5": { en: "Every angle", ru: "Каждый ракурс", az: "Hər rakurs" },
  "courts.tick6": { en: "Save the clip", ru: "Сохраните клип", az: "Klipi saxlayın" },

  // ---- "How a review works": the four steps ----
  "ctl.s1.title": { en: "Point in doubt?", ru: "Спорное очко?", az: "Xal mübahisəlidir?" },
  "ctl.s1.text": {
    en: "Tap 10 s on the courtside tablet, or Instant replay on the live page. Both ends roll back together.",
    ru: "Нажмите «10 с» на планшете корта или «Мгновенный повтор» на странице эфира. Видео с обеих сторон перематывается вместе.",
    az: "Kort kənarındakı planşetdə «10 san», ya da canlı səhifədə «Ani təkrar» düyməsinə toxunun. Hər iki tərəf birlikdə geriyə qayıdır.",
  },
  "ctl.s2.title": { en: "Mark it, rock it", ru: "Отметьте, прокрутите", az: "İşarələyin və baxın" },
  "ctl.s2.text": {
    en: "Mark the incident, then loop it or rock it back and forth in slow motion, frame by frame.",
    ru: "Отметьте спорный момент, затем зациклите его или прокрутите туда-сюда в замедленном режиме, кадр за кадром.",
    az: "Mübahisəli anı işarələyin, sonra ona təkrar-təkrar və ya yavaş hərəkətlə, kadr-kadr irəli-geri baxın.",
  },
  "ctl.s3.title": { en: "Every angle, one clock", ru: "Все ракурсы синхронно", az: "Bütün rakurslar sinxron" },
  "ctl.s3.text": {
    en: "North and south ends, and the high-speed detector cameras when they run, all on the same moment. Pinch to zoom.",
    ru: "Камеры северной и южной сторон и скоростные камеры детектора, когда они работают, показывают один и тот же момент. Увеличивайте двумя пальцами.",
    az: "Kortun şimal və cənub tərəfləri, işlədikdə yüksək sürətli detektor kameraları da eyni anı göstərir. Böyütmək üçün iki barmağınızı aralayın.",
  },
  "ctl.s4.title": { en: "Save the clip", ru: "Сохраните клип", az: "Klipi saxlayın" },
  "ctl.s4.text": {
    en: "One tap keeps a clip from every camera, with a share link for the players.",
    ru: "Одно нажатие — и клип с каждой камеры сохранён, со ссылкой для игроков.",
    az: "Bir toxunuşla hər kameranın klipi saxlanılır, oyunçular üçün paylaşma linki yaranır.",
  },
  "ctl.saved": { en: "Saved", ru: "Сохранено", az: "Saxlanıldı" },
  "ctl.throw": { en: "Throw the ball", ru: "Бросьте мяч", az: "Topu atın" },

  // ---- the saved clips ("moment" is only the players' ★ videos on the court website) ----
  "clips.title": { en: "Clips", ru: "Клипы", az: "Kliplər" },
  "clips.noDb": {
    en: "No database configured. Set MONGODB_URI to keep saved clips; replay and live work without it.",
    ru: "База данных не настроена. Задайте MONGODB_URI, чтобы клипы сохранялись; повтор и эфир работают и без неё.",
    az: "Verilənlər bazası qurulmayıb. Klipləri saxlamaq üçün MONGODB_URI təyin edin; təkrar və canlı yayım onsuz da işləyir.",
  },
  "clips.dbDown": { en: "Database unreachable: {msg}", ru: "База данных недоступна: {msg}", az: "Verilənlər bazası əlçatmazdır: {msg}" },
  "clips.emptyTitle": { en: "Nothing saved yet", ru: "Пока ничего не сохранено", az: "Hələ heç nə saxlanmayıb" },
  "clips.emptyText": {
    en: "Press “Save” in a court replay to keep a clip here and share it.",
    ru: "Нажмите «Сохранить» на странице повтора: клип появится здесь, и им можно будет поделиться.",
    az: "Klipi burada saxlamaq və paylaşmaq üçün təkrar səhifəsində «Saxla» düyməsini basın.",
  },
  // how long clips stay on a court's own computer (CLIP_KEEP_DAYS; some go earlier when their room is full, CLIP_KEEP_GB)
  "clips.keep": {
    en: "Clips are kept here for up to {n} days, then deleted automatically.",
    ru: "Срок хранения клипов: до {n} дн. Потом они удаляются сами.",
    az: "Kliplər ən çoxu {n} gün saxlanılır, sonra avtomatik silinir.",
  },
  "clips.screenNone": { en: "No clips of this game yet", ru: "В этой игре клипов пока нет", az: "Bu oyunda hələ klip yoxdur" },
  "clips.screenNoneText": {
    en: "In the replay touch “Save to my phone”.",
    ru: "Нажмите в повторе «Сохранить на телефон».",
    az: "Təkrarda «Telefonumda saxla» düyməsinə toxunun.",
  },
  "clips.older": { en: "Older clips", ru: "Более ранние клипы", az: "Daha əvvəlki kliplər" },
  // also shown for a clip stored with the default label "Saved moment" (translate.ts translateKnown)
  "clip.default": { en: "Saved clip", ru: "Сохранённый клип", az: "Saxlanmış klip" },
  "clip.start": { en: "Start", ru: "В начало", az: "Əvvələ" },
  "clip.playBoth": { en: "Play both", ru: "Смотреть обе", az: "Hər ikisini oxut" },
  "clip.saveVideo": { en: "Save the video", ru: "Сохранить видео", az: "Videonu saxla" },
  "clip.copied": { en: "Link copied", ru: "Ссылка скопирована", az: "Link kopyalandı" },
  "clip.copy": { en: "Copy share link", ru: "Скопировать ссылку", az: "Linki kopyala" },
  "clip.linkUntil": { en: "This link works until {date}.", ru: "Ссылка работает до {date}.", az: "Link bu tarixə qədər işləyir: {date}." },
  "clip.copyPrompt": { en: "Copy this link", ru: "Скопируйте ссылку", az: "Linki kopyalayın" },
  "clip.anyone": {
    en: "Anyone with this link can watch the clip, until {date} at the latest: {url}",
    ru: "По этой ссылке клип может посмотреть любой, но не позже {date}: {url}",
    az: "Bu linki olan hər kəs klipə baxa bilər, ən geci {date} tarixinədək: {url}",
  },
  "clip.ended": {
    en: "The share link of this clip has ended. You can still download the clip here.",
    ru: "Ссылка на этот клип больше не действует. Сам клип можно скачать здесь.",
    az: "Bu klipin linkinin vaxtı bitib. Klipi buradan yükləmək olar.",
  },
  "clip.wifi": {
    // (with the hyphen that never ends a line: "Wi-" and "Fi" stood on two)
    en: "The link opens only on the club's Wi‑Fi.",
    ru: "Ссылка открывается только в сети Wi‑Fi клуба.",
    az: "Link yalnız klubun Wi‑Fi şəbəkəsində açılır.",
  },
  "clip.cams": { en: "{n} cameras", ru: "Камеры: {n}", az: "{n} kamera" },
  // what of it was not recorded (components/clip-missing.tsx): one short line, on the court's screen too
  "clip.short": { en: "Only {n} of {m} s were recorded.", ru: "Записано только {n} из {m} с.", az: "Yalnız {n} / {m} san yazılıb." },
  "clip.noMoment": {
    en: "The moment itself was not recorded, only {n} of {m} s around it.",
    ru: "Сам момент не записан, есть только {n} из {m} с вокруг него.",
    az: "Anın özü yazılmayıb, ətrafından yalnız {n} / {m} san var.",
  },
  "clip.camShort": { en: "{camera}: only {n} of {m} s.", ru: "{camera}: только {n} из {m} с.", az: "{camera}: yalnız {n} / {m} san." },
  "clip.camNone": { en: "{camera}: no recording.", ru: "{camera}: записи нет.", az: "{camera}: çəkiliş yoxdur." },
  "clip.camsShort": {
    en: "Cameras that did not record all of it: {n} of {m}.",
    ru: "Камеры, записавшие не всё: {n} из {m}.",
    az: "Tam yazmayan kameralar: {n} / {m}.",
  },
  "clip.goes": { en: "will be deleted by {date}", ru: "удалится не позже {date}", az: "ən geci {date} tarixində silinəcək" },
  "clip.delete": { en: "Delete clip", ru: "Удалить клип", az: "Klipi sil" },
  "clip.deleteOf": { en: "Delete clip: {label}", ru: "Удалить клип: {label}", az: "Klipi sil: {label}" },
  "clip.deleteAsk": { en: "Delete this clip?", ru: "Удалить этот клип?", az: "Bu klip silinsin?" },
  "clip.deleteText": {
    en: "Its videos are deleted for good, and its share link stops working.",
    ru: "Видео исчезнут навсегда, и ссылка на клип перестанет работать.",
    az: "Videolar həmişəlik silinəcək və klipin linki işləməyəcək.",
  },
  "clip.deleteYes": { en: "Delete", ru: "Удалить", az: "Sil" },
  "clip.deleting": { en: "Deleting…", ru: "Удаляется…", az: "Silinir…" },
  "clip.deleteFailed": { en: "Not deleted: {msg}", ru: "Не удалено: {msg}", az: "Silinmədi: {msg}" },

  // ---- the quick labels of a saved moment (they fill the label, which is then the club's data) ----
  "tag.double": { en: "Double bounce", ru: "Два отскока", az: "İki dəfə yerə dəydi" },
  "tag.glass": { en: "Glass first", ru: "Сначала стекло", az: "Əvvəl şüşəyə dəydi" },
  "tag.net": { en: "Net touch", ru: "Касание сетки", az: "Tora toxunma" },
  "tag.mesh": { en: "Ball on the mesh", ru: "Мяч в решётку", az: "Tor hasara dəydi" },
  "tag.let": { en: "Let", ru: "Переигровка", az: "Let" },
  "tag.potm": { en: "Point of the match", ru: "Лучший розыгрыш", az: "Ən yaxşı xal" },

  // ---- the accounts ----
  "acc.title": { en: "Accounts", ru: "Учётные записи", az: "İstifadəçilər" },
  "acc.noDb": {
    en: "Accounts need the database; this test site has none.",
    ru: "Для учётных записей нужна база данных, а на этом тестовом сайте её нет.",
    az: "Hesablar üçün verilənlər bazası lazımdır, bu sınaq saytında isə yoxdur.",
  },
  "acc.lead": {
    en: "Who can sign in to this website: the replay and the courts (START / STOP, the games, the calls). Staff are the referees. A player without an email signs in with the name. A screen that stays at a court gets an account of its own: Court screen.",
    ru: "Кто может входить на этот сайт: повтор и корты (СТАРТ / СТОП, игры, решения). Сотрудники — это судьи. Игрок без email входит по имени. Экрану, который стоит у корта, нужна своя учётная запись: «Экран корта».",
    az: "Bu sayta kimlər daxil ola bilər: təkrar və kortlar (START / STOP, oyunlar, qərarlar). Hakimlər üçün rol: «Əməkdaş». E-poçtu olmayan oyunçu adı ilə daxil olur. Kortun yanında duran ekranın öz hesabı olur: «Kort ekranı».",
  },
  "acc.adminOnly": { en: "Only an admin can see the accounts.", ru: "Учётные записи видит только админ.", az: "Hesabları yalnız admin görə bilər." },
  "acc.role.admin": { en: "Admin", ru: "Админ", az: "Admin" },
  "acc.role.staff": { en: "Staff", ru: "Сотрудник", az: "Əməkdaş" },
  "acc.role.player": { en: "Player", ru: "Игрок", az: "Oyunçu" },
  "acc.role.court": { en: "Court screen", ru: "Экран корта", az: "Kort ekranı" },
  "acc.hint.court": {
    en: "for the screen that stands at a court: it opens only its own court",
    ru: "для экрана, который стоит у корта: он открывает только свой корт",
    az: "kortun yanındakı ekran üçün: yalnız öz kortunu açır",
  },
  "acc.whichCourt": { en: "Which court does the screen stand at?", ru: "У какого корта стоит экран?", az: "Ekran hansı kortun yanındadır?" },
  "acc.screenOf": { en: "the screen of {court}", ru: "экран корта: {court}", az: "kort ekranı: {court}" },
  "acc.screenReady": {
    en: "Ready. Sign in as {name} on the screen, and it opens {court} only.",
    ru: "Готово. Войдите на экране под именем {name}: он будет открывать только корт «{court}».",
    az: "Hazırdır. Ekranda {name} adı ilə daxil olun: o, yalnız «{court}» kortunu açacaq.",
  },
  "acc.hint.admin": {
    en: "everything, the court's admin pages, this page",
    ru: "всё, админ-страницы корта, эта страница",
    az: "hər şey, kortun admin səhifələri, bu səhifə",
  },
  "acc.hint.staff": {
    en: "referees: replay, clips, the courts, the calls",
    ru: "судьи: повтор, клипы, корты, решения",
    az: "hakimlər: təkrar, kliplər, kortlar, qərarlar",
  },
  "acc.hint.player": {
    en: "replay, clips, START / STOP, the games",
    ru: "повтор, клипы, СТАРТ / СТОП, игры",
    az: "təkrar, kliplər, START / STOP, oyunlar",
  },
  "acc.failed": { en: "failed ({status})", ru: "ошибка ({status})", az: "xəta ({status})" },
  "acc.roleOf": { en: "role of {name}", ru: "роль: {name}", az: "rol: {name}" },
  "acc.newAccount": { en: "the new account", ru: "новая учётная запись", az: "yeni hesab" },
  "acc.canSignIn": { en: "{name} can sign in now.", ru: "Учётная запись готова: {name}.", az: "İndi daxil ola bilər: {name}." },
  "acc.addTitle": { en: "Add an account", ru: "Добавить учётную запись", az: "Hesab əlavə et" },
  "acc.fName": { en: "Name (signs in with it)", ru: "Имя (по нему входят)", az: "Ad (bu adla daxil olur)" },
  "acc.fEmail": { en: "Email (if they have one)", ru: "Email (если есть)", az: "E-poçt (varsa)" },
  "acc.fPassword": { en: "Password (8 characters or more)", ru: "Пароль (8 символов или больше)", az: "Şifrə (8 simvol və ya daha çox)" },
  "acc.add": { en: "Add", ru: "Добавить", az: "Əlavə et" },
  "acc.list": { en: "Accounts", ru: "Учётные записи", az: "İstifadəçilər" },
  "acc.you": { en: "you", ru: "вы", az: "siz" },
  "acc.noEmail": { en: "no email: signs in with the name", ru: "без email: вход по имени", az: "e-poçt yoxdur: ad ilə daxil olur" },
  "acc.removeLabel": { en: "remove {name}", ru: "удалить: {name}", az: "sil: {name}" },
  "acc.removeTip": { en: "Remove this account", ru: "Удалить эту учётную запись", az: "Bu hesabı sil" },
  "acc.confirmRemove": {
    en: "Remove {name}? They will not be able to sign in.",
    ru: "Удалить учётную запись: {name}? Войти с ней больше не получится.",
    az: "Hesab silinsin: {name}? Artıq daxil ola bilməyəcək.",
  },
  "acc.removed": { en: "{name} removed.", ru: "Удалено: {name}.", az: "Silindi: {name}." },
  "acc.roleNow": { en: "{name} is {role} now.", ru: "Новая роль: {name} — {role}.", az: "Yeni rol: {name} — {role}." },
  "acc.newPwFor": { en: "New password for {name}.", ru: "Новый пароль установлен: {name}.", az: "Yeni şifrə təyin edildi: {name}." },
  "acc.newPwLabel": { en: "new password for {name}", ru: "новый пароль: {name}", az: "yeni şifrə: {name}" },
  "acc.newPw": { en: "New password", ru: "Новый пароль", az: "Yeni şifrə" },

  // ---- messages of the server that reach a person (matched on the English text, see translateKnown) ----
  "err.unauthorized": { en: "unauthorized", ru: "Нужно войти в систему", az: "Daxil olmaq lazımdır" },
  "err.staffOnly": { en: "staff only", ru: "Только для сотрудников", az: "Yalnız klubun əməkdaşları üçün" },
  "err.adminsOnly": { en: "admins only", ru: "Только для админов", az: "Yalnız adminlər üçün" },
  "err.forbidden": { en: "forbidden", ru: "Доступ запрещён", az: "İcazə yoxdur" },
  "err.jsonOnly": { en: "JSON only", ru: "Только JSON", az: "Yalnız JSON" },
  "err.notFound": { en: "not found", ru: "Не найдено", az: "Tapılmadı" },
  "err.unknownCourt": { en: "unknown court", ru: "Неизвестный корт", az: "Naməlum kort" },
  "err.unknownCourtCamera": { en: "unknown court or camera", ru: "Неизвестный корт или камера", az: "Naməlum kort və ya kamera" },
  "err.badStart": { en: "bad start or duration", ru: "Неверное начало или длительность", az: "Başlanğıc və ya müddət yanlışdır" },
  "err.nothingRecorded": {
    en: "nothing recorded at that time",
    ru: "В это время запись не велась",
    az: "Həmin vaxt çəkiliş olmayıb",
  },
  "err.diskFull": { en: "the disk is full", ru: "Диск заполнен", az: "Disk doludur" },
  "err.recorder": { en: "the recorder does not answer", ru: "Сервер записи не отвечает", az: "Çəkiliş serveri cavab vermir" },
  "err.clipNotSaved": { en: "the clip could not be saved", ru: "Клип не удалось сохранить", az: "Klipi saxlamaq alınmadı" },
  "err.tooManyClips": {
    en: "too many clips this hour",
    ru: "Слишком много клипов за этот час",
    az: "Bu saat ərzində həddən çox klip saxlanılıb",
  },
  "err.ownCourtOnly": {
    en: "this screen is for its own court only",
    ru: "Этот экран работает только со своим кортом",
    az: "Bu ekran yalnız öz kortu üçündür",
  },
  "err.notFromScreen": {
    en: "not from the court's screen",
    ru: "Недоступно с экрана корта",
    az: "Kort ekranından mümkün deyil",
  },
  "err.noDb": {
    en: "MONGODB_URI is not set: saved clips need a database",
    ru: "MONGODB_URI не задан: для сохранённых клипов нужна база данных",
    az: "MONGODB_URI təyin edilməyib: saxlanmış kliplər üçün verilənlər bazası lazımdır",
  },
  "err.offset": {
    en: "offset must be within ±{n} s",
    ru: "Сдвиг должен быть в пределах ±{n} с",
    az: "Sürüşmə ±{n} san daxilində olmalıdır",
  },
  "err.seconds": { en: "seconds: 5 to 600", ru: "Секунды: от 5 до 600", az: "Saniyə sayı 5 ilə 600 arasında olmalıdır" },
  "err.notDetector": {
    en: "not a detector camera of this court",
    ru: "Это не камера детектора этого корта",
    az: "Bu, həmin kortun detektor kamerası deyil",
  },
  "err.atRange": {
    en: "at: a moment of the last 6 hours (ms)",
    ru: "Момент должен быть в пределах последних 6 часов",
    az: "An son 6 saat ərzində olmalıdır",
  },
  "err.accName": { en: "A name of 2 to 60 characters.", ru: "Имя от 2 до 60 символов.", az: "Ad 2 ilə 60 simvol arasında olmalıdır." },
  "err.accAt": {
    en: "A name without @ (that is how an email is told apart).",
    ru: "Имя без @ (так отличают email).",
    az: "Adda @ işarəsi olmamalıdır (e-poçt addan belə fərqləndirilir).",
  },
  "err.accEmail": { en: "That email does not look right.", ru: "Похоже, в этом email ошибка.", az: "E-poçt ünvanı düzgün yazılmayıb." },
  "err.accPassword": {
    en: "A password of at least 8 characters.",
    ru: "Пароль не короче 8 символов.",
    az: "Şifrə ən azı 8 simvol olmalıdır.",
  },
  "err.accRole": {
    en: "The role is admin, staff, player or court.",
    ru: "Роль: админ, сотрудник или игрок.",
    az: "Rol admin, əməkdaş və ya oyunçu olmalıdır.",
  },
  "err.accNameTaken": {
    en: "Another account has that name.",
    ru: "Это имя уже занято другой учётной записью.",
    az: "Bu adı başqa hesab istifadə edir.",
  },
  "err.accEmailTaken": {
    en: "Another account has that email.",
    ru: "Этот email уже занят другой учётной записью.",
    az: "Bu e-poçtu başqa hesab istifadə edir.",
  },
  "err.accNone": { en: "No such account.", ru: "Такой учётной записи нет.", az: "Belə hesab yoxdur." },
  "err.accKeepEmail": {
    en: "An account that has an email keeps one (change it instead).",
    ru: "Убрать email нельзя, можно только заменить его другим.",
    az: "E-poçtu olan hesab e-poçtsuz qala bilməz (onu dəyişin).",
  },
  "err.accCourt": { en: "Choose the court of this screen.", ru: "Выберите корт этого экрана.", az: "Bu ekranın kortunu seçin." },
  "err.accLastAdminRole": {
    en: "The last admin stays an admin.",
    ru: "Последнему админу нельзя сменить роль.",
    az: "Sonuncu adminin rolunu dəyişmək olmaz.",
  },
  "err.accOwnRole": {
    en: "Ask another admin to change your own role.",
    ru: "Попросите другого админа изменить вашу роль.",
    az: "Rolunuzu dəyişmək üçün başqa admindən xahiş edin.",
  },
  "err.accOwnRemove": {
    en: "You cannot remove your own account.",
    ru: "Нельзя удалить свою учётную запись.",
    az: "Öz hesabınızı silə bilməzsiniz.",
  },
  "err.accLastAdmin": { en: "The last admin stays.", ru: "Последнего админа удалить нельзя.", az: "Sonuncu admini silmək olmaz." },

  // ---- the public share page ----
  "share.title": { en: "Shared clip", ru: "Клип по ссылке", az: "Paylaşılan klip" },
  "share.footer": {
    en: "Recorded at {club} · court replay",
    ru: "Записано в {club} · повтор игры",
    az: "Çəkiliş yeri: {club} · oyunun təkrarı",
  },
  "share.footerAny": {
    en: "Recorded at {club} · court replay",
    ru: "Записано: {club} · повтор игры",
    az: "Çəkiliş yeri: {club} · oyunun təkrarı",
  },
} satisfies Record<string, Entry>;
