import type { Entry } from "../translate";

/** The page of a game's videos (app/game, 2026-12-26), what a player's phone opens after the game's QR code. Words:
 *  padel_analytics inout/WORDS_RU_AZ.md; a point that one watches is a розыгрыш, an xal in Azerbaijani. */
export const GAME = {
  "gm.title": { en: "Videos of your game", ru: "Видео вашей игры", az: "Oyununuzun videoları" },
  "gm.points": { en: "Points", ru: "Розыгрыши", az: "Xallar" },
  "gm.part": { en: "Choose a part", ru: "Выбрать отрывок", az: "Hissə seç" },
  "gm.each": {
    en: "Each video is 20 seconds: 10 before the point was scored and 10 after.",
    ru: "Каждое видео длится 20 секунд: 10 до очка и 10 после.",
    az: "Hər video 20 saniyədir: xaldan əvvəl 10, sonra 10 saniyə.",
  },
  "gm.all": { en: "All points in one video", ru: "Все розыгрыши одним видео", az: "Bütün xallar bir videoda" },
  "gm.size": { en: "{time} · about {size}", ru: "{time} · примерно {size}", az: "{time} · təxminən {size}" },
  "gm.until": {
    en: "The videos stay here until {day} at the latest. Download what you want to keep.",
    ru: "Видео хранятся здесь не дольше чем до {day}. Скачайте то, что хотите сохранить.",
    az: "Videolar burada ən geci {day} tarixinədək qalır. Saxlamaq istədiklərinizi yükləyin.",
  },
  "gm.download": { en: "Download", ru: "Скачать", az: "Yüklə" },
  "gm.share": { en: "Share", ru: "Поделиться", az: "Paylaş" },
  "gm.getting": { en: "Getting it ready: {p}%", ru: "Готовим к отправке: {p}%", az: "Paylaşmağa hazırlanır: {p}%" },
  "gm.tap": { en: "Ready. Tap to share", ru: "Готово. Нажмите, чтобы отправить", az: "Hazırdır. Paylaşmaq üçün toxunun" },
  "gm.photos": {
    en: "To keep a video in Photos: Share, then Save Video.",
    ru: "Чтобы видео было в «Фото»: «Поделиться», затем «Сохранить видео».",
    az: "Videonun «Foto»da qalması üçün: «Paylaş», sonra «Save Video».",
  },
  "gm.watch": { en: "Watch", ru: "Смотреть", az: "Bax" },
  "gm.watchPoint": { en: "Watch the point, {score}", ru: "Смотреть розыгрыш, {score}", az: "Xala bax, {score}" },
  "gm.set": { en: "Set {n}", ru: "Сет {n}", az: "Set {n}" },
  "gm.game": { en: "Game {n}", ru: "Гейм {n}", az: "Geym {n}" },
  "gm.wonGame": { en: "{team} won the game", ru: "{team}: победа в гейме", az: "{team} geymi qazandı" },
  "gm.wonSet": { en: "{team} won the set", ru: "{team}: победа в сете", az: "{team} seti qazandı" },
  "gm.wonMatch": { en: "{team} won the match", ru: "{team}: победа в матче", az: "{team} matçı qazandı" },
  // a pair that gave no names: the same words as on the court's screen
  "gm.teamA": { en: "Blue team", ru: "Синяя команда", az: "Mavi komanda" },
  "gm.teamB": { en: "Red team", ru: "Красная команда", az: "Qırmızı komanda" },
  "gm.noScore": {
    en: "No score was kept in this game. Choose any part of it.",
    ru: "В этой игре счёт не вели. Выберите любой отрывок.",
    az: "Bu oyunda hesab aparılmayıb. İstədiyiniz hissəni seçin.",
  },
  "gm.how": {
    en: "Tap the line where something happened, then set where the video starts and ends.",
    ru: "Нажмите на линию там, где был нужный момент, затем задайте начало и конец видео.",
    az: "Xətdə lazım olan ana toxunun, sonra videonun başlanğıcını və sonunu seçin.",
  },
  "gm.whole": { en: "The whole game", ru: "Вся игра", az: "Bütün oyun" },
  "gm.start": { en: "Start", ru: "Начало", az: "Başlanğıc" },
  "gm.end": { en: "End", ru: "Конец", az: "Son" },
  "gm.sec": { en: "{n} s", ru: "{n} сек", az: "{n} san" },
  "gm.about": { en: "about {size}", ru: "примерно {size}", az: "təxminən {size}" },
  "gm.gb": { en: "GB", ru: "ГБ", az: "GB" },
  "gm.max": { en: "10 minutes at most in one video.", ru: "В одном видео не больше 10 минут.", az: "Bir videoda ən çoxu 10 dəqiqə." },
  "gm.camera": { en: "Camera", ru: "Камера", az: "Kamera" },
  "gm.cannot": {
    en: "This browser cannot show the video. Download it: it opens in the phone's gallery.",
    ru: "Этот браузер не показывает такое видео. Скачайте его: оно откроется в галерее телефона.",
    az: "Bu brauzer videonu göstərə bilmir. Yükləyin: telefonun qalereyasında açılacaq.",
  },
  "gm.gone": { en: "These videos are no longer here.", ru: "Этих видео здесь больше нет.", az: "Bu videolar artıq burada yoxdur." },
  "gm.goneWhy": {
    en: "The videos of a game stay for a few days. Then they are deleted.",
    ru: "Видео игры хранятся несколько дней, потом удаляются.",
    az: "Oyunun videoları bir neçə gün qalır, sonra silinir.",
  },
  "gm.soon": {
    en: "The videos are not here at the moment. Try again in a few minutes.",
    ru: "Сейчас видео недоступны. Попробуйте через несколько минут.",
    az: "Videolar hazırda əlçatan deyil. Bir neçə dəqiqədən sonra yenidən cəhd edin.",
  },
} satisfies Record<string, Entry>;
