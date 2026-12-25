import type { Entry } from "../translate";

/** What a visitor outside the club sees more (lib/entrance.ts): one or two cameras at a time, through the club's own
 *  internet line. Wording rules: see shell.ts. */
export const OUTSIDE = {
  "out.why": {
    en: "Outside the club, one or two at a time: every picture goes out through the club's own internet line.",
    ru: "Вне клуба можно смотреть одну-две камеры сразу: картинка идёт через интернет самого клуба.",
    az: "Klubdan kənarda eyni vaxtda bir və ya iki kameraya baxmaq olar: hər görüntü klubun öz internet xətti ilə gəlir.",
  },
  "out.choose": { en: "Choose cameras: {k} of {n}", ru: "Выбрать камеры: {k} из {n}", az: "Kameraları seç: {k} / {n}" },
  "out.change": { en: "{label}: choose another camera", ru: "{label}: выбрать другую камеру", az: "{label}: başqa kamera seç" },
  "out.noStill": { en: "No picture", ru: "Нет картинки", az: "Görüntü yoxdur" },
  "out.slow": {
    en: "The internet line is too slow for this picture. It goes on by itself.",
    ru: "Интернет слишком медленный для этого видео. Оно продолжится само.",
    az: "İnternet bu görüntü üçün çox zəifdir. Görüntü özü davam edəcək.",
  },
  "out.half": { en: "One camera uses half as much.", ru: "Одна камера займёт вдвое меньше.", az: "Bir kamera üçün yarısı qədər internet bəs edir." },
  "out.keepOne": { en: "Keep one camera", ru: "Оставить одну камеру", az: "Bir kamera qalsın" },
} satisfies Record<string, Entry>;
