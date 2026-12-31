import type { Entry } from "../translate";

/** What the UX round of 26 December 2026 added for people who see the site for the first time: the replay's keys (components/easy-deck.tsx),
 *  the list of the courts, the front door. Words: padel_analytics inout/WORDS_RU_AZ.md; a rally one watches is a розыгрыш, an epizod. */
export const EASY = {
  "ez.again": { en: "Last rally again", ru: "Последний розыгрыш ещё раз", az: "Son epizodu yenidən göstər" },
  "ez.againThis": { en: "This rally again", ru: "Этот розыгрыш ещё раз", az: "Bu epizodu yenidən göstər" },
  "ez.slow": { en: "Slow", ru: "Медленно", az: "Yavaş" },
  "ez.slower": { en: "Very slow", ru: "Очень медленно", az: "Çox yavaş" },
  "ez.closer": { en: "Closer", ru: "Ближе", az: "Yaxından" },
  "ez.whole": { en: "Whole court", ru: "Весь корт", az: "Bütün kort" },
  "ez.where": { en: "Touch the place you want to see", ru: "Коснитесь места, которое хотите рассмотреть", az: "Baxmaq istədiyiniz yerə toxunun" },
  "ez.save": { en: "Save to my phone", ru: "Сохранить на телефон", az: "Telefonumda saxla" },
  "ez.toPhone": { en: "To my phone", ru: "На телефон", az: "Telefona" },
  "ez.moreShort": { en: "More", ru: "Ещё", az: "Daha çox" },
  "ez.earlier": { en: "Choose a point", ru: "Выберите розыгрыш", az: "Epizodu seçin" },
  "ez.more": { en: "More tools", ru: "Другие инструменты", az: "Digər alətlər" },
  "ez.moreWhat": { en: "frame by frame, drawing, go to a time", ru: "покадрово, рисование, переход ко времени", az: "kadr-kadr baxış, rəsm, vaxta keçid" },
  "ez.less": { en: "Simple buttons", ru: "Простые кнопки", az: "Sadə düymələr" },
  "ez.simpler": { en: "Simpler", ru: "Проще", az: "Daha sadə" },
  "ez.line": { en: "Where the picture is", ru: "Место в записи", az: "Çəkilişin yeri" },
  "ez.ago": { en: "{n} s ago", ru: "{n} сек назад", az: "{n} san əvvəl" },
  "ez.agoMin": { en: "{n} min ago", ru: "{n} мин назад", az: "{n} dəq əvvəl" },
  "ez.agoHour": { en: "{n} h ago", ru: "{n} ч назад", az: "{n} saat əvvəl" },
  "ez.turn3d": { en: "Turn the court with your finger", ru: "Поворачивайте корт пальцем", az: "Kortu barmağınızla çevirin" },
  "ez.now": { en: "now", ru: "сейчас", az: "indi" },
  "ez.game": { en: "Game {score}", ru: "Гейм, {score}", az: "Geym, {score}" },
  "ez.set": { en: "Set {score}", ru: "Сет, {score}", az: "Set, {score}" },
  // small, before the number, in the row of points one can choose
  "ez.gameWord": { en: "game", ru: "гейм", az: "geym" },
  "ez.setWord": { en: "set", ru: "сет", az: "set" },
  "ez.turn": { en: "Turn your phone", ru: "Поверните телефон", az: "Telefonu çevirin" },
  "ez.seconds": { en: "{n} s", ru: "{n} сек", az: "{n} san" },
  // under the four keys that step while the picture stands: how far (the sign says which way), and the whole of it for whoever does not see the sign
  "ez.frame": { en: "1 frame", ru: "1 кадр", az: "1 kadr" },
  "ez.secondBack": { en: "back one second", ru: "назад на одну секунду", az: "bir saniyə geri" },
  "ez.secondOn": { en: "forward one second", ru: "вперёд на одну секунду", az: "bir saniyə irəli" },
  "ez.keptTill": { en: "We keep the clip, and its link works until {date}.", ru: "Клип хранится у нас, ссылка на него работает до {date}.", az: "Klip bizdə qalır, linki bu tarixə qədər işləyir: {date}." },
  "ez.openClip": { en: "Open the clip", ru: "Открыть клип", az: "Klipi aç" },
  // the court's name over the replay and the live picture (components/court-switch.tsx)
  "ct.others": { en: "Other courts", ru: "Другие корты", az: "Digər kortlar" },
  "ct.all": { en: "All courts", ru: "Все корты", az: "Bütün kortlar" },
  "ct.other": { en: "{court}. Other courts", ru: "{court}. Другие корты", az: "{court}. Digər kortlar" },
} satisfies Record<string, Entry>;
