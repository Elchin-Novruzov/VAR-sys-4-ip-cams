import type { Entry } from "../translate";

/** The smaller parts the replay and live pages are built from: the save sheet, the score chip, the points strip,
 *  the drawn replay, the timeline bar, the zoom buttons. Wording rules: see shell.ts. */
export const PLAYERS = {
  // ---- the save sheet (a clip; "moment" is only the players' ★ videos) ----
  "save.title": { en: "Save a clip", ru: "Сохранить клип", az: "Klip saxla" },
  "save.around": { en: "Around {clock}", ru: "Около {clock}", az: "An: {clock}" },
  "save.aroundIncident": { en: "Around the incident at {clock}", ru: "Спорный момент в {clock}", az: "Mübahisəli an: {clock}" },
  "save.close": { en: "close", ru: "закрыть", az: "bağla" },
  "save.label": { en: "Label", ru: "Название", az: "Ad" },
  "save.placeholder": { en: "What happened? (optional)", ru: "Что произошло? (необязательно)", az: "Nə baş verdi? (istəyə görə)" },
  "save.inked": { en: "The drawing is not in the clip.", ru: "Рисунка в клипе не будет.", az: "Çəkdiyiniz rəsm klipdə olmayacaq." },
  "save.length": { en: "Clip length", ru: "Длина клипа", az: "Klipin uzunluğu" },
  "save.span": {
    en: "{before} s before and {after} s after, every camera.",
    ru: "{before} с до момента и {after} с после, со всех камер.",
    az: "Bu andan {before} san əvvəl və {after} san sonra, bütün kameralar.",
  },
  "save.span1": { en: "{before} s before and {after} s after.", ru: "{before} с до момента и {after} с после.", az: "Bu andan {before} san əvvəl və {after} san sonra." },
  // what the replay was opened for, offered first: a point's rally, or the last seconds
  "save.rally": { en: "This rally", ru: "Этот розыгрыш", az: "Bu epizod" },
  "save.last": { en: "The last {n} s", ru: "Последние {n} с", az: "Son {n} san" },
  "save.submit": { en: "Save clip", ru: "Сохранить клип", az: "Klipi saxla" },

  // ---- the score chip and its sheet ----
  "score.title": { en: "Score", ru: "Счёт", az: "Hesab" },
  "score.tiebreak": { en: "Tie-break", ru: "Тай-брейк", az: "Tay-breyk" },
  "score.matchTiebreak": { en: "Match tie-break", ru: "Решающий тай-брейк", az: "Həlledici tay-breyk" },
  "score.golden": { en: "Golden point", ru: "Золотое очко", az: "Qızıl xal" },
  // a team nobody named (lib/team-name.ts)
  "team.blue": { en: "Blue team", ru: "Синяя команда", az: "Mavi komanda" },
  "team.red": { en: "Red team", ru: "Красная команда", az: "Qırmızı komanda" },
  "team.blueShort": { en: "Blue", ru: "Синие", az: "Mavilər" },
  "team.redShort": { en: "Red", ru: "Красные", az: "Qırmızılar" },
  "score.closeSheet": { en: "Close the score", ru: "Скрыть счёт", az: "Hesab pəncərəsini bağla" },
  "score.sets": { en: "sets", ru: "сеты", az: "setlər" },
  // (the same sentence as on the court website's game page: padel_analytics court_web static/playing_i18n.js pl_watching)
  "score.onlyLook": {
    en: "You are only watching this game. To keep its score on this phone, touch “Score from a phone” on the court's screen and scan the code.",
    ru: "Вы только смотрите эту игру. Чтобы вести счёт с этого телефона, нажмите на экране корта «Счёт с телефона» и отсканируйте код.",
    az: "Siz bu oyuna yalnız baxırsınız. Hesabı bu telefonla aparmaq üçün kortun ekranında «Hesabı telefonla aparın» düyməsinə toxunun və kodu skan edin.",
  },
  "score.games": { en: "games", ru: "геймы", az: "geymlər" },
  "score.points": { en: "points", ru: "очки", az: "xallar" },
  "score.pointFor": { en: "Point for {team}", ru: "Очко: {team}", az: "Xal: {team}" },
  "score.wins": { en: "{team} wins", ru: "Победа: {team}", az: "Qalib: {team}" },
  "score.line": { en: "Games {a}–{b} · {x}–{y}", ru: "Геймы {a}–{b} · {x}–{y}", az: "Geymlər {a}–{b} · {x}–{y}" },
  "score.last": { en: "Last point: {team} ({why})", ru: "Последнее очко: {team} ({why})", az: "Son xal: {team} ({why})" },
  "score.why.out": { en: "out", ru: "аут", az: "aut" },
  "score.why.double": { en: "double bounce", ru: "два отскока", az: "top iki dəfə yerə dəydi" },
  "score.why.tap": { en: "by hand", ru: "вручную", az: "əl ilə" },
  "score.pointTo": { en: "Point to {team} · {line}", ru: "Очко: {team} · {line}", az: "Xal: {team} · {line}" },
  "score.undone": { en: "The last point was taken back", ru: "Последнее очко отменено", az: "Son xal geri alındı" },
  "score.undoNone": {
    en: "That tap had not counted, so there was nothing to take back.",
    ru: "Это нажатие не было засчитано, отменять нечего.",
    az: "Həmin toxunuş sayılmamışdı, geri alınacaq xal yoxdur.",
  },
  "score.noAnswer": { en: "No answer from the court computer. Tap again.", ru: "Компьютер корта не ответил. Нажмите ещё раз.", az: "Kortun kompüteri cavab vermədi. Yenidən toxunun." },
  // the game page's own words for the same (court_web/static/i18n.js dbl_*): no second point for one rally
  "score.counted": {
    en: "Your last tap counted: {team}. Only the reply did not arrive.",
    ru: "Предыдущее нажатие засчитано: {team}. Просто ответ не дошёл.",
    az: "Əvvəlki toxunuş sayılıb: {team}. Sadəcə təsdiqi gəlib çatmayıb.",
  },
  "score.byItself": {
    en: "This point is already counted automatically: {team} ({why}).",
    ru: "Это очко уже засчитано автоматически: {team} ({why}).",
    az: "Bu xal artıq avtomatik sayılıb: {team} ({why}).",
  },
  "score.otherDevice": {
    en: "Another device gave {team} this point a moment ago.",
    ru: "Это очко только что добавили с другого устройства: {team}.",
    az: "Bu xal indicə başqa cihazdan yazılıb: {team}.",
  },
  "score.notTaken": { en: "The tap did not count.", ru: "Нажатие не засчитано.", az: "Qəbul edilmədi." },
  "score.courtRefused": { en: "The court computer did not accept the tap.", ru: "Компьютер корта не принял нажатие.", az: "Kortun kompüteri qəbul etmədi." },
  "score.gamePage": { en: "Game page", ru: "Страница игры", az: "Oyun səhifəsi" },
  "score.chipTip": { en: "The game's score: +1 and Undo", ru: "Счёт игры: +1 и «Отменить»", az: "Oyunun hesabı: +1 və «Geri al»" },
  "score.chipAria": {
    en: "Score: {a} {ga} games {pa}, {b} {gb} games {pb}",
    ru: "Счёт: {a} — геймы {ga}, очки {pa}; {b} — геймы {gb}, очки {pb}",
    az: "Hesab: {a} — geym {ga}, xal {pa}; {b} — geym {gb}, xal {pb}",
  },
  // the replay shows a moment of before: the chip's score is not the one of that moment
  "score.now": { en: "now", ru: "сейчас", az: "indi" },
  "score.nowTip": {
    en: "The score now, not at the moment on screen: +1 and Undo",
    ru: "Счёт сейчас, а не в момент на экране: +1 и «Отменить»",
    az: "İndiki hesab, ekrandakı anın hesabı deyil: +1 və «Geri al»",
  },

  // ---- the points strip and the verdict of a call ----
  "ps.group": { en: "points", ru: "очки", az: "xallar" },
  "ps.onScreenTip": {
    en: "point on screen / points on the bar",
    ru: "очко на экране / всего на шкале",
    az: "ekrandakı xalın nömrəsi və şkaladakı xalların sayı",
  },
  "ps.prev": { en: "previous point", ru: "предыдущее очко", az: "əvvəlki xal" },
  "ps.prevTip": { en: "previous point (P)", ru: "предыдущее очко (P)", az: "əvvəlki xal (P)" },
  "ps.next": { en: "next point", ru: "следующее очко", az: "növbəti xal" },
  "ps.nextTip": { en: "next point (N)", ru: "следующее очко (N)", az: "növbəti xal (N)" },
  "ps.replayTip": {
    en: "replay point {n} from {s} s before its contact",
    ru: "повтор очка {n}: за {s} с до касания",
    az: "xal {n}: topun dəydiyi andan {s} san əvvəldən göstər",
  },
  "ps.pointAria": { en: "point {n}: {team}, {how}, {score}", ru: "очко {n}: {team}, {how}, {score}", az: "xal {n}: {team}, {how}, {score}" },
  "ps.none": { en: "no point yet", ru: "очков ещё нет", az: "hələ xal yoxdur" },
  "ps.before": { en: "before the first point", ru: "до первого очка", az: "ilk xaldan əvvəl" },
  "ps.in3dAria": { en: "point {n} in 3D", ru: "очко {n} в 3D", az: "xal {n}: 3D" },
  "ps.in3dTip": {
    en: "Point {n} in 3D (the court system's page, a new tab)",
    ru: "Очко {n} в 3D (страница системы корта, новая вкладка)",
    az: "Xal {n}: 3D (kort sisteminin səhifəsi, yeni vərəq)",
  },
  "ps.contactAria": { en: "go to the contact", ru: "перейти к касанию", az: "toxunma anına keç" },
  "ps.contactTip": {
    en: "Stop on the ball's contact with the glass or the floor (C)",
    ru: "Остановить в момент, когда мяч касается стекла или пола (C)",
    az: "Topun şüşəyə və ya yerə toxunduğu anda dayan (C)",
  },
  "ps.contact": { en: "Contact", ru: "Касание", az: "Toxunma" },
  "ps.kind.in": { en: "floor bounce", ru: "отскок от пола", az: "yerə dəydi" },
  "ps.kind.wall": { en: "glass first", ru: "сначала стекло", az: "əvvəl şüşəyə dəydi" },
  "ps.kind.double": { en: "two bounces", ru: "два отскока", az: "iki dəfə yerə dəydi" },
  "ps.agree": { en: "both cameras agree", ru: "решения обеих камер совпали", az: "iki kamerada eyni qərar" },
  "ps.decided": { en: "{cam} decided", ru: "решение по камере {cam}", az: "qərarı {cam} kamerası verdi" },
  "ps.oneCam": { en: "one camera", ru: "одна камера", az: "bir kamera" },
  "ps.fixed": { en: "{how} · fixed by the players", ru: "{how} · исправлено игроками", az: "{how} · oyunçular düzəltdi" },
  "ps.tapped": { en: "+1 by hand", ru: "+1 вручную", az: "əl ilə +1" },
  "ps.side": { en: "side {n}", ru: "сторона {n}", az: "tərəf {n}" },
  "ps.north": { en: "North", ru: "Север", az: "Şimal" },
  "ps.south": { en: "South", ru: "Юг", az: "Cənub" },
  // the words of the court's own screen (WORDS_RU_AZ.md), as lib/i18n/translate.ts camLabel has them for the cameras
  "ps.glassLeft": { en: "Left glass", ru: "Левое стекло", az: "Sol şüşə" },
  "ps.glassRight": { en: "Right glass", ru: "Правое стекло", az: "Sağ şüşə" },

  // ---- the drawn replay panel ----
  "drawn.title": { en: "Drawn replay", ru: "Повтор с графикой", az: "Cizgilərlə təkrar" },
  "drawn.requesting": { en: "Requesting video…", ru: "Запрашиваем видео…", az: "Sorğu göndərilir…" },
  "drawn.choose": { en: "Choose a time range to draw.", ru: "Выберите отрезок времени для графики.", az: "Cizgilər üçün vaxt aralığı seçin." },
  "drawn.failed": { en: "The drawing failed.", ru: "Не удалось нарисовать.", az: "Cizgiləri hazırlamaq alınmadı." },
  // (one person has six waiting at most, lib/drawn.ts: the seventh ends the first)
  "drawn.givenUp": {
    en: "Not drawn: too many were waiting. Choose the time again.",
    ru: "Не нарисовано: слишком много в очереди. Выберите время снова.",
    az: "Hazırlanmadı: növbədə çox sorğu var idi. Vaxtı yenidən seçin.",
  },
  "drawn.offline": {
    en: "The court computer is not connected: the drawing starts when it is (it must be on, with the Court Control website running).",
    ru: "Компьютер корта не подключён: графика начнёт рисоваться, когда он подключится (он должен быть включён, с запущенным сайтом «Управление кортом»).",
    az: "Kortun kompüteri qoşulmayıb: cizgilər o qoşulanda hazırlanacaq (kompüter açıq olmalı, «Kort Paneli» saytı işləməlidir).",
  },
  "drawn.waiting": { en: "Waiting for the court computer…", ru: "Ждём компьютер корта…", az: "Kortun kompüteri gözlənilir…" },
  "drawn.drawing": { en: "Drawing… {a} of {b} ready", ru: "Рисуем… готово {a} из {b}", az: "Cizilir… hazır: {a} / {b}" },
  "drawn.done": { en: "Drawn: {a}", ru: "Готово: {a}", az: "Hazırdır: {a}" },
  "drawn.last2": { en: "Last 2 min", ru: "Последние 2 мин", az: "Son 2 dəq" },
  "drawn.around": { en: "Around the moment on screen", ru: "Текущий момент повтора", az: "Ekrandakı anın ətrafı" },
  "drawn.aroundTip": {
    en: "The 60 seconds before the moment the replay shows, and 30 after",
    ru: "60 с до момента, который показывает повтор, и 30 с после",
    az: "Təkrarın göstərdiyi andan 60 san əvvəl və 30 san sonra",
  },
  "drawn.closeAria": { en: "close the drawn replay", ru: "закрыть повтор с графикой", az: "cizgilərlə təkrarı bağla" },
  "drawn.first5": {
    en: "The first 5 seconds appear here as soon as they are drawn.",
    ru: "Первые 5 секунд появятся здесь, как только будут нарисованы.",
    az: "İlk 5 saniyə hazır olan kimi burada görünəcək.",
  },
  "drawn.next5": { en: "Drawing the next 5 seconds…", ru: "Рисуем следующие 5 секунд…", az: "Növbəti 5 saniyə hazırlanır…" },
  "drawn.prev5": { en: "previous 5 seconds", ru: "предыдущие 5 секунд", az: "əvvəlki 5 saniyə" },
  "drawn.nextAria": { en: "next 5 seconds", ru: "следующие 5 секунд", az: "növbəti 5 saniyə" },
  "drawn.piece": { en: "piece {i} of {n}", ru: "часть {i} из {n}", az: "hissə {i} / {n}" },

  // ---- the timeline bar ----
  "sb.all": { en: "All", ru: "Всё", az: "Hamısı" },
  "sb.30m": { en: "30m", ru: "30 мин", az: "30 dəq" },
  "sb.5m": { en: "5m", ru: "5 мин", az: "5 dəq" },
  "sb.1m": { en: "1m", ru: "1 мин", az: "1 dəq" },
  "sb.30s": { en: "30s", ru: "30 с", az: "30 san" },
  "sb.position": { en: "replay position", ru: "позиция повтора", az: "təkrarın mövqeyi" },

  // ---- the live strip ----
  "lr.position": { en: "rewind position", ru: "позиция перемотки", az: "geri çəkmə mövqeyi" },
  "lr.live": { en: "live", ru: "эфир", az: "canlı" },
  "lr.behind": { en: "{n} seconds behind live", ru: "отставание от эфира: {n} с", az: "canlı yayımdan {n} san geri" },

  // ---- zoom buttons ----
  "zp.out": { en: "zoom out", ru: "уменьшить", az: "kiçilt" },
  "zp.reset": { en: "reset zoom", ru: "сбросить масштаб", az: "miqyası sıfırla" },
  "zp.in": { en: "zoom in", ru: "увеличить", az: "böyüt" },
} satisfies Record<string, Entry>;
