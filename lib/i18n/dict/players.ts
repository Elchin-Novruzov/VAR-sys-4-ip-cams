import type { Entry } from "../translate";

/** The smaller parts the replay and live pages are built from: the save sheet, the score chip, the points strip,
 *  the drawn replay, the timeline bar, the zoom buttons. Wording rules: see shell.ts. */
export const PLAYERS = {
  // ---- "Save the moment" sheet ----
  "save.title": { en: "Save the moment", ru: "Сохранить момент", az: "Anı saxla" },
  "save.around": { en: "Around {clock}", ru: "Около {clock}", az: "Ətrafında: {clock}" },
  "save.aroundIncident": { en: "Around the incident at {clock}", ru: "Вокруг спорного момента в {clock}", az: "Mübahisəli an ətrafında: {clock}" },
  "save.close": { en: "close", ru: "закрыть", az: "bağla" },
  "save.label": { en: "Label", ru: "Название", az: "Ad" },
  "save.placeholder": { en: "What happened? (optional)", ru: "Что произошло? (необязательно)", az: "Nə baş verdi? (istəyə görə)" },
  "save.length": { en: "Clip length", ru: "Длина клипа", az: "Klipin uzunluğu" },
  "save.span": {
    en: "{before} s before and {after} s after, every camera.",
    ru: "За {before} с до и {after} с после, все камеры.",
    az: "{before} san əvvəl və {after} san sonra, bütün kameralar.",
  },
  "save.submit": { en: "Save moment", ru: "Сохранить момент", az: "Anı saxla" },

  // ---- the score chip and its sheet ----
  "score.title": { en: "Score", ru: "Счёт", az: "Hesab" },
  "score.tiebreak": { en: "Tie-break", ru: "Тай-брейк", az: "Tay-brek" },
  "score.matchTiebreak": { en: "Match tie-break", ru: "Матч тай-брейк", az: "Matç tay-breki" },
  "score.golden": { en: "Golden point", ru: "Золотое очко", az: "Qızıl xal" },
  "score.closeSheet": { en: "Close the score", ru: "Закрыть счёт", az: "Hesabı bağla" },
  "score.games": { en: "games", ru: "геймы", az: "geymlər" },
  "score.points": { en: "points", ru: "очки", az: "xallar" },
  "score.pointFor": { en: "Point for {team}", ru: "Очко: {team}", az: "Xal: {team}" },
  "score.wins": { en: "{team} wins", ru: "Победа: {team}", az: "Qalib: {team}" },
  "score.line": { en: "Games {a}–{b} · {x}–{y}", ru: "Геймы {a}–{b} · {x}–{y}", az: "Geymlər {a}–{b} · {x}–{y}" },
  "score.last": { en: "Last point: {team} ({why})", ru: "Последнее очко: {team} ({why})", az: "Son xal: {team} ({why})" },
  "score.why.out": { en: "out", ru: "аут", az: "aut" },
  "score.why.double": { en: "double bounce", ru: "двойной отскок", az: "ikiqat sıçrayış" },
  "score.why.tap": { en: "tapped", ru: "вручную", az: "əl ilə" },
  "score.pointTo": { en: "Point to {team} · {line}", ru: "Очко: {team} · {line}", az: "Xal: {team} · {line}" },
  "score.undone": { en: "The last point was taken back", ru: "Последнее очко отменено", az: "Son xal geri alındı" },
  "score.notTaken": { en: "Not taken.", ru: "Не принято.", az: "Qəbul edilmədi." },
  "score.courtRefused": { en: "The court computer did not take it.", ru: "Компьютер корта не принял.", az: "Kort kompüteri qəbul etmədi." },
  "score.gamePage": { en: "Game page", ru: "Страница игры", az: "Oyun səhifəsi" },
  "score.chipTip": { en: "The game's score: +1 and Undo", ru: "Счёт игры: +1 и «Отменить»", az: "Oyunun hesabı: +1 və «Geri al»" },
  "score.chipAria": {
    en: "Score: {a} {ga} games {pa}, {b} {gb} games {pb}",
    ru: "Счёт: {a} — геймы {ga}, очки {pa}; {b} — геймы {gb}, очки {pb}",
    az: "Hesab: {a} — geym {ga}, xal {pa}; {b} — geym {gb}, xal {pb}",
  },

  // ---- the points strip and the verdict of a call ----
  "ps.group": { en: "points", ru: "очки", az: "xallar" },
  "ps.onScreenTip": {
    en: "the point on screen, of the points on the bar",
    ru: "очко на экране из очков на шкале",
    az: "ekrandakı xal, şkaladakı xallardan",
  },
  "ps.prev": { en: "previous point", ru: "предыдущее очко", az: "əvvəlki xal" },
  "ps.prevTip": { en: "previous point (P)", ru: "предыдущее очко (P)", az: "əvvəlki xal (P)" },
  "ps.next": { en: "next point", ru: "следующее очко", az: "növbəti xal" },
  "ps.nextTip": { en: "next point (N)", ru: "следующее очко (N)", az: "növbəti xal (N)" },
  "ps.replayTip": {
    en: "replay point {n} from {s} s before its contact",
    ru: "повтор очка {n}: за {s} с до касания",
    az: "xal {n}: təmasdan {s} san əvvəldən təkrar",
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
  "ps.contactAria": { en: "go to the contact", ru: "перейти к касанию", az: "təmasa keç" },
  "ps.contactTip": {
    en: "Stop on the ball's contact with the glass or the floor (C)",
    ru: "Остановиться на касании мяча со стеклом или полом (C)",
    az: "Topun şüşəyə və ya yerə təmasında dayan (C)",
  },
  "ps.contact": { en: "Contact", ru: "Касание", az: "Təmas" },
  "ps.kind.in": { en: "floor bounce", ru: "отскок от пола", az: "yerə dəymə" },
  "ps.kind.wall": { en: "glass first", ru: "сначала стекло", az: "əvvəl şüşə" },
  "ps.kind.double": { en: "two bounces", ru: "два отскока", az: "iki sıçrayış" },
  "ps.agree": { en: "both cameras agree", ru: "обе камеры согласны", az: "hər iki kamera razıdır" },
  "ps.decided": { en: "{cam} decided", ru: "решение по камере {cam}", az: "qərarı {cam} verdi" },
  "ps.oneCam": { en: "one camera", ru: "одна камера", az: "bir kamera" },
  "ps.fixed": { en: "{how} · fixed by the players", ru: "{how} · исправлено игроками", az: "{how} · oyunçular düzəltdi" },
  "ps.tapped": { en: "tapped +1", ru: "вручную +1", az: "əl ilə +1" },
  "ps.side": { en: "side {n}", ru: "сторона {n}", az: "tərəf {n}" },

  // ---- the drawn replay panel ----
  "drawn.title": { en: "Drawn replay", ru: "Повтор с разметкой", az: "Çizgili təkrar" },
  "drawn.requesting": { en: "Requesting video…", ru: "Запрашиваем видео…", az: "Video sorğulanır…" },
  "drawn.choose": { en: "Choose a time range to draw.", ru: "Выберите отрезок времени для разметки.", az: "Çəkmək üçün vaxt aralığı seçin." },
  "drawn.failed": { en: "The drawing failed.", ru: "Не удалось нарисовать.", az: "Çəkmək alınmadı." },
  "drawn.offline": {
    en: "The court computer is not connected: the drawing starts when it is (it must be on, with the Court Control website running).",
    ru: "Компьютер корта не подключён: разметка начнётся, когда он подключится (он должен быть включён, с запущенным сайтом Court Control).",
    az: "Kort kompüteri qoşulmayıb: çəkmə o qoşulanda başlayacaq (kompüter açıq və Court Control saytı işləyir olmalıdır).",
  },
  "drawn.waiting": { en: "Waiting for the court computer…", ru: "Ожидание компьютера корта…", az: "Kort kompüteri gözlənilir…" },
  "drawn.drawing": { en: "Drawing… {a} of {b} ready", ru: "Рисуем… готово {a} из {b}", az: "Çəkilir… hazır: {a} / {b}" },
  "drawn.done": { en: "Drawn: {a}", ru: "Готово: {a}", az: "Çəkildi: {a}" },
  "drawn.last2": { en: "Last 2 min", ru: "Последние 2 мин", az: "Son 2 dəq" },
  "drawn.around": { en: "Around the replay's moment", ru: "Вокруг момента повтора", az: "Təkrarın anı ətrafında" },
  "drawn.aroundTip": {
    en: "The 60 seconds before the moment the replay shows, and 30 after",
    ru: "60 с до момента, который показывает повтор, и 30 с после",
    az: "Təkrarın göstərdiyi andan 60 san əvvəl və 30 san sonra",
  },
  "drawn.closeAria": { en: "close the drawn replay", ru: "закрыть повтор с разметкой", az: "çizgili təkrarı bağla" },
  "drawn.first5": {
    en: "The first 5 seconds appear here as soon as they are drawn.",
    ru: "Первые 5 секунд появятся здесь, как только будут нарисованы.",
    az: "İlk 5 saniyə çəkilən kimi burada görünəcək.",
  },
  "drawn.next5": { en: "Drawing the next 5 seconds…", ru: "Рисуем следующие 5 секунд…", az: "Növbəti 5 saniyə çəkilir…" },
  "drawn.prev5": { en: "previous 5 seconds", ru: "предыдущие 5 секунд", az: "əvvəlki 5 saniyə" },
  "drawn.nextAria": { en: "next 5 seconds", ru: "следующие 5 секунд", az: "növbəti 5 saniyə" },
  "drawn.piece": { en: "piece {i} of {n}", ru: "часть {i} из {n}", az: "hissə {i} / {n}" },

  // ---- the timeline bar ----
  "sb.all": { en: "All", ru: "Все", az: "Hamısı" },
  "sb.30m": { en: "30m", ru: "30 мин", az: "30 dəq" },
  "sb.5m": { en: "5m", ru: "5 мин", az: "5 dəq" },
  "sb.1m": { en: "1m", ru: "1 мин", az: "1 dəq" },
  "sb.30s": { en: "30s", ru: "30 с", az: "30 san" },
  "sb.position": { en: "replay position", ru: "позиция повтора", az: "təkrarın mövqeyi" },

  // ---- the live strip ----
  "lr.position": { en: "rewind position", ru: "позиция перемотки", az: "geri çəkmə mövqeyi" },
  "lr.live": { en: "live", ru: "эфир", az: "canlı" },
  "lr.behind": { en: "{n} seconds behind live", ru: "позади эфира: {n} с", az: "canlıdan geri: {n} san" },

  // ---- zoom buttons ----
  "zp.out": { en: "zoom out", ru: "уменьшить", az: "kiçilt" },
  "zp.reset": { en: "reset zoom", ru: "сбросить масштаб", az: "miqyası sıfırla" },
  "zp.in": { en: "zoom in", ru: "увеличить", az: "böyüt" },
} satisfies Record<string, Entry>;
