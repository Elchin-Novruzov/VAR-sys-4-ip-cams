import type { Entry } from "../translate";

/** What the UX round of 26 December 2026 added for people who see the site for the first time: the replay's five keys (components/easy-deck.tsx),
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
  "ez.earlier": { en: "Choose a point", ru: "Выберите розыгрыш", az: "Epizodu seçin" },
  "ez.more": { en: "More tools", ru: "Другие инструменты", az: "Digər alətlər" },
  "ez.moreWhat": { en: "frame by frame, drawing, go to a time", ru: "покадрово, рисование, переход ко времени", az: "kadr-kadr baxış, rəsm, vaxta keçid" },
  "ez.less": { en: "Simple buttons", ru: "Простые кнопки", az: "Sadə düymələr" },
  "ez.simpler": { en: "Simpler", ru: "Проще", az: "Daha sadə" },
  "ez.line": { en: "Where the picture is", ru: "Место в записи", az: "Çəkilişin yeri" },
  "ez.ago": { en: "{n} s ago", ru: "{n} сек назад", az: "{n} san əvvəl" },
  "ez.agoMin": { en: "{n} min ago", ru: "{n} мин назад", az: "{n} dəq əvvəl" },
  "ez.now": { en: "now", ru: "сейчас", az: "indi" },
  "ez.game": { en: "Game {score}", ru: "Гейм, {score}", az: "Geym, {score}" },
  "ez.set": { en: "Set {score}", ru: "Сет, {score}", az: "Set, {score}" },
  "ez.turn": { en: "Turn your phone", ru: "Поверните телефон", az: "Telefonu çevirin" },
  "ez.seconds": { en: "{n} s", ru: "{n} сек", az: "{n} san" },
  "ez.keptTill": { en: "We keep the clip, and its link works until {date}.", ru: "Клип хранится у нас, ссылка на него работает до {date}.", az: "Klip bizdə qalır, linki bu tarixə qədər işləyir: {date}." },
  "ez.openClip": { en: "Open the clip", ru: "Открыть клип", az: "Klipi aç" },
  // the court's name over the replay and the live picture (components/court-switch.tsx)
  "ct.others": { en: "Other courts", ru: "Другие корты", az: "Digər kortlar" },
  "ct.all": { en: "All courts", ru: "Все корты", az: "Bütün kortlar" },
  "ct.other": { en: "{court}. Other courts", ru: "{court}. Другие корты", az: "{court}. Digər kortlar" },
} satisfies Record<string, Entry>;
