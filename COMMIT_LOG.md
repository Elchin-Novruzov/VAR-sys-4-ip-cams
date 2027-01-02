# Commit log: Padel VAR (var-replay)

2026-12-13 · Implemented and documented by Codex · Project credit **Codex 6.3 Astra Ultra mode**

## 2027-01-02 — (NOT LIVE) Both replay pages on the court's own screen as they were, and the bar of the detailed one can no longer disappear

The founder, half an hour after the entry below went live, with a photo of the page of 31 December: "You know, we had a button when we click, we had the detailed overview, but currently we don't have. I want those old version of detailed overview and the controls inside." And: "Make the simplified view as like before too." What they had missed was the bar IN the detailed page. Making one page out of them was the wrong answer.

- **Both pages are those of before (public 167ce86):** the players' six keys with "More", the line of the last rally, the steps while the picture stands; behind "More" the whole deck, for this visit only.
- **New: the bar over the whole recording is always there** in the detailed page (not on a phone on its side), and the strip with the ranges, marks and calls too. Only on a low tablet held sideways (`SHORT_TOUCH`) can the strip be put away, and only there is the "Timeline" key. Elsewhere one touch on it took away what one goes back with, and the screen kept that for the game.
- **Three repairs of the entry below stay:** Annotate no longer switches Drawings on (Play then waited for them, up to eight seconds); a picture in full, then Closer, then the whole court shows every camera again; and so does the 3D closed while a picture is in full.
- **Repaired, found by a check that failed every other time:** a finger that held a picture key and slid off it left that hold behind, and the next press of a KEYBOARD on a picture key did nothing (`Hold.counts`, `lib/easy-keys.ts`; there since 27 December; a touch was never lost).
- **Gone again:** the line over the whole game, seven keys, Live and ten seconds on the players' page (`lineOf`, `gameAt`, `scaleOf` in commit b1cd13f, if somebody wants them one day). `t_end` in the court website's `/court/api/points` stays; nothing reads it now.

Way back once it is live: `replay_site.py back 75851d7`.

## 2027-01-02 — (deployed 2 January 2027, 18:30; public 75851d7, build kX4dQZ3rtVu3u2XGbk8Sm) The court's own screen has one replay page, and the whole game is the line under its pictures

The founder at the court's screen (2 January, three photos): "Why are there like 3 different replay pages, and why in the detailed page don't we have roll back, you know, the YouTube kind we had before? Now I can't see it." The three were Live (September), the referees' replay (September) and the players' replay (27 December), one behind the other. The bar of the referees' page was there: somebody had touched **Timeline** during that game, and the screen keeps that for one game. On tablets held sideways it was off from the first visit, since 22 December.

- **One page on the court's own screen** (`easy` in `components/replay-console.tsx`): no "More", no arrow to Live. Seven round keys (`lib/easy-keys.ts`, `ONE_RUNS` / `ONE_STANDS`): Closer, 3D, Slow, Play, To my phone, **Drawings**, **Annotate**. When the picture stands only the two beside Play change: one picture back, one on. So 3D and Drawings can be touched on a standing picture too; before they could not.
- **The line under the pictures is the whole game** (`EasyLine`, `lineOf`, `gameAt`, `scaleOf`), on phones too. It was the last rally with a little round it. From START to now; for a game that is over, to its STOP (the court website says it: `t_end` in `/court/api/points`, new the same day. Where it does not, to a minute after the last point); with no game known, the last hour. Near "now" it is finer: the last minute has an eighth of it, because on a straight line over an hour a rally is two points wide. Beside it ten seconds back and on (one while the picture stands), at its end **Live**, the time over the finger.
- **Whose game it is:** the court website's running or last game where the picture is in it, else the one of the line cameras' marks. An older moment while the next game is on does not get that game's beginning, and a game of this morning is not taken for the one that has just begun.
- **Under a finger the line stays as it is**, whatever is heard of the game meanwhile. Let go in another rally, and "This rally again" is that one. An answer that does not come (the court computer is away for a moment) takes nothing away.
- **On tablets and computers with a staff login the whole deck stays**, and its thin bar over the whole recording is always there. Only the strip with small pictures can still be put away, and only on a low tablet held sideways.
- **Nothing moves for a word:** what the drawings wait for lies on the picture on the players' page. In the referees' deck it is a row above, as before. The pen's undo key lies on the camera's tile now, so that it is in reach when the picture is looked at closer.
- **The pen asks for none of the court computer's drawings any more**, in the referees' deck too: it switched **Drawings** on, and Play then stood for up to eight seconds to wait for them (`club-mode-check.mjs` part 20 had said so since the picture waits for its drawings).
- **Repaired on the way:** a picture in full, then Closer, then Whole court left that one camera alone on the page, and only More and Simpler brought the others back. After **Live** the large key still said "This rally again".
- **Checks:** `easy-replay-check.ts` (the row, whose game, the line, its scale), `club-mode-check.mjs` parts 16, 21, 22, 24 and 25 (the court's screen has no other page; pull, let go at the end, Live, ten and one second, the pen, the undo key, all cameras again).

Only on staff tablets and computers now: Mark, Calls, Stats, the list of cameras, Go to time, 2× and 0.1×, a clip's name and length. Way back: `replay_site.py back 167ce86`.

## 2027-01-02 — (deployed 2 January 2027, 15:03; public 167ce86, build O8AiPxBSCWDgN5fKdljNq) The first tap on 3D finds the 3D ready

On the court's own screen the first tap took 10.7 s and 4.7 s in the founder's first two games (2 January): the seconds were ready, then this page fetched the 3D's program, then it built the court. Why, what was measured and what the court website's part is: `padel_analytics/inout/COMMIT_LOG.md`, entry 123. On this site:

- **`soon()`** (`useCallReview`, `components/review-desk.tsx`), once a minute while a picture of the court is there: fetches the 3D's program in a spare moment. On the court's own screen (`useCallReview(!!screen)`), and where a 3D was open before on this device (`padel_3d_used`), it also has the empty court built (`window.courtsideWarm`). The console calls it, not only `follow()`: at a call, or with a game's own drawings on, no other seconds are asked for, and nothing was made ahead there.
- **Beside a game's own drawings the seconds of the 3D are asked for too** while nobody has tapped (`followNow`). Those drawings answer a tap on Drawings, not one on 3D: on a court with line cameras every moment outside a rally had to be made at the tap.
- **The 3D's place on the page says whether somebody waits** (`pane`, set by `CourtModel`): while it is there, the rest of the court comes without air between the steps. When it goes (closed, full screen, another page), it takes its time again.
- **While somebody waits, the program is asked for again whenever nothing was heard of it for a while** (`loadModel(true)`: after 1.5 s, then 3 s), beside the first request and with `cache: "reload"`: a request that was made on a dead line hangs although the line is back, and Chrome lets the next one for the same file wait for it. One from before the tap that failed gets another try too. Where it never comes, "No connection to the court computer" stands there after 10 s, as before.
- **`data_ms`** goes to the court's computer with `tap_ms`. `tap_ms` ends when the 3D is seen: one of an older moment may stand there first, under the waiting picture. `data_ms` is taken from when the shown one came to the page (`Review.since`).
- **`scripts/checks/model-check.mjs`:** the stand-in 3D takes four times as long while nobody waits. New parts `first` (eleven cases) and `real` (`STATIC=<court website's static folder> GPU=1`: the real 3D on a processor six times slower, in the quality of the court's screen and in one with reflections; the picture beside it may lose two pictures, and lost none).
- **`scripts/checks/evenings`:** its made-up page knows the 3D's program now.

Needs the court website of entry 123 (live since 15:01 that day). With an older one it works as before: the first tap is no quicker. Way back: `replay_site.py back 0229316`.

## 2027-01-01 — (deployed 2 January 2027, 08:43; public 0229316, build GnmawkMP8DglV7qoLiH9k) The 3D in the replay: there much sooner, seen until the end, and even on the court's screen

The founder at the court's screen: the 3D took half a minute, the video had played past it by then, and "create a new 3D" was offered without one having been seen; it ran unevenly, and the waiting picture was broken there. What was wrong and how the 3D is made now: `padel_analytics/inout/COMMIT_LOG.md`, entry 117. On this site:

- **The picture stands until its 3D is there** (`lib/scene-shelf.ts`, `Patience`): at most 30 s and only while the court's computer says that it is on its way, or for 8 s when it says nothing. Then both go on together. Before, the page waited 10 s, played on, and asked anew every 5 s for seconds that were over when they came.
- **One 3D that grows.** New seconds go into the one on the screen (`view.extend`); people, view and clock stay. The next seconds are asked for in good time, and only once.
- **The waiting picture** is four finished pictures of one court over each other (`public/court-wait/`, drawn by `scripts/court-wait.mjs`), each coming with a slow light: the faint court, its floor, net and glass, the players. Only their opacity changes, so the graphics chip does it alone while the page builds the 3D. The drawing with the flying ball (`court-flight`) is gone: the court's
  screen left black holes and squares in it.
- **Plain sentences** for everything that can happen, in three languages: what is being done, who is before you, that there is no 3D of these seconds, that this device cannot open it.
- **How it went is told to the court's computer** (`POST /court/api/3d/seen`): from the tap to the first picture, pictures a second, the quality, the graphics chip's name. Nothing about the person.

- **What an independent reader found before it went out** (each repaired, each with a check that failed before): the picture stood for 30 s 6.5 s after an OUT in a running game, because it waited for seconds that nobody was making; a waiting picture lay for ever over a 3D that was there, on a picture that stands; it stood for 30 s at the end of a call's 3D; a device that cannot draw it, or whose
  graphics chip was taken away, kept it waiting (now after 3 s one sentence and "Try again"); a 3D program that does not come (10 s) and comes at the next touch; "No 3D for these seconds" where there was one. The page now fetches a call's further seconds itself in every case (`useGrowing`), and lets a place that was left go at once (`letGo`).
- **The last round (2 January):** on a standing picture the 3D of the place where a finger had rested on the line never came (the page looked whether the place was in the list of 3Ds only when the finger moved), and a picture put back by a few seconds while its 3D was still growing waited for seconds that nobody was making, or got "No 3D for these seconds". The page looks again when the finger is
  lifted and when it comes back to the front (`replay-console.tsx`), and the court computer says with every answer from which second on a 3D will be there soon (`Stretch.from`): the picture waits only for those, everything before them is asked for anew. "The 3D begins later" comes a third of a second late, so it no longer flashes between "it is being made" and "it is there".
- **With the drawings alone** the sentence "The next seconds are on their way" lies over the picture. It had a line of its own, and every picture became smaller twice.

- **Ten small waits** (2 January), found with a bench that plays made-up evenings: a 3D that has not begun is not waited for longer than making it takes (`forThem`, `FIRST_S`), "somebody waits now" is said again until it is heard, and not asked while the same question is open; a failure of another second no longer silences a new question; two places a hundredth of a second apart are one
  (`TENTH_S`). And at a hole of one camera the page hears at once that a stretch cannot be made.
- **The bench is a check now** (`scripts/checks/evenings-check.ts`, 14 s; needs the court website's Python, `PYTHON=...`): this page's real hook against the court computer's real 3D program (`quick3d.py`), 1,110 evenings in made-up time. Nobody may wait for ever, nothing may be asked at every look. Its made-up 3D program waits for a recording as the real one does, and a
  second check plays a minute right behind the live picture (`evenings/live.mts`): once the 3D is there the picture may not stand for two seconds.

Needs the court website of the same day (the other way round works too: the new court website with this site as it was). Checked: `scene-shelf-check.ts` (19), `evenings-check.ts`, the new `model-check.mjs` (the page with a stand-in 3D in a real browser, 20 parts, 93 points), all offline checks, types, eslint.

## 2027-01-01 — (deployed with it, 2 January 2027, 08:43) A court's own account stays signed in for good

The founder: "make the courts accounts sessions never expire so no one has to login to tablets every 30 days." A court's account (the role "screen") now gets a sign-in of 400 days instead of 30, the longest a browser keeps a cookie (`lib/session-age.ts`, asked by `auth.ts` every time a page renews it).
Every page renews it, the court website's open pages too, so only a screen that stood unused for more than a year asks again. It still ends within a minute when the account is deleted or gets a new password or another court. People's sign-ins are as before: 8 hours, or 30 days with "remember me".
A sign-in given before this change becomes a long one by itself at the screen's next page. Checked: `session-age-check.ts` (new, with the login library itself), types, eslint.

## 2026-12-31 — DEPLOYED 22:35 (public 6fd94ad, build L5tnR4vHTb5ksm2mnaLXi): Replay on the court's screen and on phones, the two court cameras as large as they can be

The founder at the court's screen: "The replay videos are kinda small. Maybe we can make them bigger, but only if we can without breaking anything." Since Premium Court has line cameras, its Replay page shows four pictures: four equal ones, two and two, and under them nearly half of the upright screen was empty.

**In the players' replay** (`easy-deck.css`, `[data-inset]`), with exactly two security cameras and at least one line camera, the two that show the court lie one above the other over the whole width, just as on a court without line cameras; on a wide screen beside each other. Each line camera lies small in the upper corner
of the picture of its own end, with its name, and a touch anywhere on it opens it in full. (Where nobody has said which side is left, its name there is only "Glass", not "Glass · North end": the picture under it says the rest.)

| One court picture, wide x high | before | now |
|---|---|---|
| the court's upright screen, 720 x 1280 | 345 x 194 | 714 x 402 |
| a phone, 412 x 839 | 205 x 115 | 412 x 232 |
| a phone with the browser's bars, 390 x 664 | 194 x 109 | 261 x 147 |
| a phone on its side, 844 x 390 | 238 x 134 | 421 x 237 |
| a tablet that is a court's screen, 1180 x 820 | 395 x 222 | 589 x 332 |
| the same, standing | 409 x 230 | 700 x 394 |

- **Which line camera lies where** (`spotsOf`, `lib/glass.ts`): the court's computer says which glass each camera stands at, and the end of that side has the name of a security camera ("North end"). Before the first of that is known, each goes to the half that has none yet. Two at one end take its two corners and are a fifth smaller.
- **How small:** 25 % of the picture's width on large screens, 28 % on phones. Measured on Premium Court's two cameras: so no part of the court lies under it. At a third of the width it hid whoever stood on the far side of the net beside the glass.
- The line cameras begin some seconds after START. The two large pictures, the line and the keys do not move when they come.
- The one that made the call has a white name; the words for it have no room there and stand on it in full. Without a picture its small one says why, under the name ("This camera stopped at ...").

**As before:** a picture in full, Closer, the 3D, everything behind "More", tablets and computers with the whole deck, every other number of cameras (one; two; one security camera with line cameras; three security cameras; three line cameras at one glass), and a phone held upright with 600 px of height or less, where the two would hardly be larger.

**The last point in the row was cut off at the edge of the screen ("GAM...").** For a game with line cameras the court's computer sends its own English line for a point, "GAME [1]-0". The row now says "geym 1–0" / "гейм 1–0" / "game 1–0", the word small before the number (`plainScore`, `rallyName` in `lib/touched-points.ts`),
and a saved clip is called "Geym, 1–0", not "Geym, GAME [1]-0". The gaps between the points may shrink to 8 px, so four of them fit down to a width of 320.

Checked: types, eslint, eight offline checks (100 tests; new in them: where each picture lies in `glass-names-check.ts`, the words of a point in `easy-replay-check.ts`), and a production build (fNgbNAgpapo1ty1o1xw9J) on the practice site with the game kept from 29 December:
the upright screen in three languages, also with the browser's bars, four phones, a phone on its side, tablets, a laptop; one to six cameras; a finger at three places of each small picture at four sizes (it opens in full, and afterwards every picture is back in its place to the pixel);
the end of a game, when only the security cameras go on. Not tried: the court's own touch screen, a real phone, Safari.

**A line camera opened in full on the court's screen** left black at both sides, its arrows hung half outside the picture, and the switch "120 fps" lay on one of them. It fills the whole width now (648 x 405 before, 720 x 450 now: its picture is higher than a security camera's; `data-one`), and with the players' keys the switch is not there any more
(the finer picture comes by itself as before); behind "More" it is. Parts 22 and 25 of the browser check once more on that build (tyHVXUj2GAuJa5Y3TG6LD): 172 checks, none failed.

**What a fresh reader found in it, repaired** (four things; a second one could not disprove any):
- Both security cameras away from this moment (it happened in the founder's game of this morning): the two large places were black, and the game was only in the two small pictures. When neither of them has anything for a minute around the moment, or the browser cannot show them, the four share the room evenly again (`showsNothing` in `lib/glass.ts`, with its test in `glass-names-check.ts`).
- Two line cameras at one end, on a phone: a small picture without a recording of this moment showed its last one, bright and without a word. It is dark now; the words are there when it is opened.
- Two line cameras at one end had the same name ("Glass" twice, or cut off on a phone). They are "Glass 1" and "Glass 2" / "Стекло 1" / "Şüşə 1" (`smallName`).
- On a very low phone, where the four are of one size, the line cameras had the short name and no words. There they have the whole name and the words again.

Seen on the way: with all the buttons, a point of a game with line cameras was called "GAME [1]-0" in every language. It is "Game 1–0" / "Гейм, 1–0" / "Geym, 1–0" there too, as on the players' keys (`pointScore`).

Looked at with six cameras, with a gap, with both security cameras stopped, and with both off for three minutes and back again. Parts 22 and 25 of the browser check on the last build (PSyEzMwY-M8yEzaTd69Sv, with the score of a point in the visitor's language): 172 checks, none failed.

`club-mode-check.mjs`, all 25 parts on that build: 999 checks, none failed (each part's last run; the parts ran one by one, between other work on the computer).
New in part 25: two court cameras and two line cameras on the court's screen, a tablet and four phone sizes: the two large, the others in their corners, each in full at a touch and everything back in its place; behind "More" four of one size.
The check had last run on 30 December and did not know what this morning's version (live since 11:13) does. The pages are right, the check was repaired: the line "The cameras stopped sending video" comes two seconds after the page, and the picture makes room for it (part 25);
a camera without a recording stands in the list but cannot be chosen (22), and outside the club it is not offered at all (12, 22).
The one step of part 12 that failed now and then since 30 December compared the lengths of two pages. Next cuts a page into pieces by the moment and sends the title with the head or after it; the check compares what the page is drawn from now, and passed eight times in a row.

## 2026-12-31 — DEPLOYED 22:35 with it: the front door says how somebody new gets a page

Under "My page": "No page yet? The same button makes one." A new player looked for "register" and found only a login for the staff. A wrong password in the staff's fields now adds "If you play here, use My page".

## 2026-12-31 — DEPLOYED 11:13 (public 36e0a39, build j7xxjUtDziFC5Ubcqd-59): the Replay page right after START, and names for the line cameras

On the founder's word, together with the court website of the same day (it sends the names). Way back: `padel_analytics/inout/ops/golive/replay_site.py back 44c108d`.

The founder started a test game on the court's screen and opened Replay at once: "I pressed start, but I see this". The page showed two security cameras "no recordings in the last 4 hours" and nothing of the game. Three causes, all of them also there on a real evening when a security camera is off:

- **A page opened right after START never learned of the line cameras.** They begin some seconds later, and the list of cameras came with the page only. `/api/replay/state` names every camera; when it names one that records and the page does not have, the page gets a new copy of itself (`router.refresh()`, at most every 10 s;
  the pictures that play go on).
- **Security cameras that are off kept the upper half.** A camera with recordings is here; one without any only while no camera of the court has one (`isHere`, `lib/replay-opening.ts`). In the list of cameras the others stand as "no recordings".
- **In the first minute it said "tell the staff".** Now: "The game has just begun. The first pictures will be here in a moment."

**A line camera goes by the glass it stands at:** Left glass, Right glass (Левое / Правое стекло, Sol / Sağ şüşə; two at one glass get a number), on the live page, the replay, the list of cameras, in saved clips and in the line of a call, instead of "Detector · cam1". The court computer says it with the game's calls
(`left`, `glass` in `PUT /api/overlay/agent/marks`, `lib/glass.ts`); a court computer that does not say it yet leaves the names as they were, and where nobody has said which side is left it is "Glass · North end". On the replay page the name comes with the calls, on the live page within 6 s of them.
Also: the call row said "North" in Azerbaijani; "This camera made the call" lay over the camera's name on the upright screen and is in the name's own label now; in full screen a line camera's rate stood there twice.

New check, a second: `node --import tsx scripts/checks/glass-names-check.ts`.

**After a review the same morning** (a reader and a checker, AI helpers; all seven faults hold and are repaired):

- "The game has just begun" could not come while the game was still starting, which is just when it is needed: the page asked for the score, heard "starting" and looked again after 15 s. It takes the game's beginning from that answer now, and asks every 3 s until the cameras are ready (`court-score.tsx`).
- It came on courts without line cameras too, where no camera begins with a game (`plain`).
- **A second game within four hours:** the page opened on the last 15 s of the game before and stood there. Now the line says that the new one has just begun, and the picture goes on with it as soon as the cameras record (`ranOut`, `goesOnAt` in `lib/replay-opening.ts`). Not when somebody stopped the picture or opened a certain moment.
- Somebody who had opened a dead security camera alone got two tiles "Loading..." for good when the line cameras came.
- One of two security cameras off: nothing on the page said so any more. The list of cameras is there then too, with "no recordings" behind the name.
- "Drawn replay" and the list for visitors kept "Detector · cam1"; Court 1's line cameras had one name live and another in the replay.

**Looked at in a browser** (the practice site on this PC, a game of 29 December played again and again; Premium Court with both security cameras off, then with one of them on; production build YKoA6u1i2ByEUmOvxowZl), and a second review of these repairs. What they found is repaired too:

- The second line camera came 10 s after the first: a page asks for one more camera at once now, and only for the same ones every 10 s. "No recordings" in red stood on the page for a third of a second before "The game has just begun": the red lines wait two seconds.
- **Whoever touches the picture keeps it.** A picture that ran out by itself goes on with the next game (13 s after START in the test). It also did so when somebody had gone a second back, dragged the line, chosen a camera, started a review or opened the 3D meanwhile. Now only a picture nobody has touched since goes on.
- **A security camera records all day, and that is no new game.** Whoever chose all cameras at the end of a game to see the last ball was thrown to live. Now it stays at the ball, and Play goes on from there with the camera that has it. The same for one of two cameras that stopped: the clock goes on with the other one, without a leap.
- **Rock and Loop at the end of a recording** (an old fault): the window reaches one second past the mark, the recording ended before that, and the review stood still; with a next game behind it, Rock stood on that one's first picture for as long as the pause had been. The window ends with the recording now (`reviewSpan`).
- A picture that stood at the very end of a game showed the first one of the next game once that began (the new player opens at the border of two recordings, and the browser takes the later picture).
- Going on with a new game also puts back what belonged to the old one: the slow speed of a touched ball, and the point that was chosen ("This rally again" led into the old game).

Tried: a page opened right after START (three pages: only looked at, a dead camera opened alone, one chosen in the list), a second game right after the first with six pages (untouched, a second back, Rock, Loop, one camera alone, Play), one security camera on; EN / RU / AZ on the upright screen, phone, tablet, laptop.
Checked: types, eslint, `easy-replay-check` 14, `opening-check`, `glass-names-check`. Not tried: a phone's own player (Safari), the court's real cameras.

## 2026-12-31 — DEPLOYED 07:08 (public 44c108d, build Vj_1_NXt3hrySQF-gSI6G): the reason under IN / OUT in the visitor's language

In the drawings a call has its reason under the word. The court's computer sends it in English ("GLASS FIRST", "fixed by the players (was OUT)"), and everybody got it so, also with the site in Russian or Azerbaijani. `reasonWords` in `lib/overlay-draw.ts` now says it in the words both websites
use (`padel_analytics/inout/WORDS_RU_AZ.md`): сначала стекло, əvvəl şüşəyə dəydi. What is not in its list stays as it came. It is on both canvases (the live / replay page and the review desk) and on the card of a line camera's last call.
New check, a second: `node --import tsx scripts/checks/call-words-check.ts`. It reads the court program's own list, so a new reason there without words here fails. The burned-in video of a call stays English: OpenCV cannot write these letters.
Checked: types, eslint, the new check.
Way back: `padel_analytics/inout/ops/golive/replay_site.py back 6173b5e` (about a minute). The images `before-…` that the entries below name are no way back for longer than a day: the server clears unused images every night at 04:02.

## 2026-12-30 — DEPLOYED 19:06 (public 6173b5e, build MBFx2ZIoz7vVnxA8VmAT2): the players' replay steps by a second and by a picture while the picture stands

The founder: people should be able to move back and to the next seconds. In the players' replay (`easy-deck.tsx`) the row had no steps; only the staff's console had them.
**While the picture stands** the row is Closer, « 1 s, ‹ 1 frame, Play, 1 frame ›, 1 s ». A frame key held down goes on, about eight pictures a second. With two cameras both go along. Play brings back the usual row: Closer, Slow, 3D, Pause, Save, More.
**Play has moved from the first to the fourth place**, so that it stands between the steps and stays under the finger that has just stopped the picture. Slow, Save, 3D and More need one touch on Play first while the picture stands; with the 3D open its six keys stay, because its key is the only way to close it.
Only a stop by hand changes the row: a jump that loads, or a finger that pulls the line while it plays, does not. Which key stands where is decided in `lib/easy-keys.ts`.
Checked: types, eslint, `easy-replay-check` 12 of 12, `transport-check` 44 of 44, `club-mode-check` part 25 52 of 52 (nine sizes, three languages), all parts 989 of 990. The one that failed is in part 12 ("without club mode nobody is outside", it compares the sizes of two pages); it fails without this change too, each time on another page.
Not tried on the court's own touch screen, on a real phone, or with a security camera's large pictures.

## 2026-12-29, evening — DEPLOYED 20:56 (public bb629bb, build Btf5wouBdxMBTlex6qZEk): no "Stats" on a court without line cameras

The founder on the court's screen: "what is that even statistics for in the game, when I click nothing happens". On Premium Court it opened a heading, "Match stats", and one button, "Analytics", for a card that exists only after the night's analysis (`panel` in the drawings;
what the court computer sends during a game has none). The Drawings switch turns the same card on anyway, the score is in the row below, and the figures of a game are on its own page. So the tab is there only where the cameras make calls (`makesCalls` in `components/replay-console.tsx`), where it has the
number of points and calls and the drawn video. `club-mode-check.mjs`: a court with no line camera and no call yet offers 2 of the 4, not 3.
With two tabs left they moved up beside the clock on the court's standing screen, and the list of cameras stood alone: they take half a row at least now (`upright-replay.css`), so both share one.
Checked: types, eslint, the 49 small checks, a production build at five sizes in three languages, `club-mode-check`.

## 2026-12-29, afternoon (3) — DEPLOYED (16:22): /tv leads to the TV page

`next.config.ts`: `/tv` goes to `/court/tv` (307), before `proxy.ts` asks who is there: whoever is not signed in connects the TV on that page. Until now `/tv` asked for the login and then found no page, and a court's own account landed on START.
The rest is in `padel_analytics/inout/COMMIT_LOG.md`, entry 78. Checked: a production build, `/tv` signed out and with a court's account.

## 2026-12-29, afternoon (2) — DEPLOYED (15:40): at the end of a piece the page asks once

`components/review-desk.tsx`: the court computer now makes a 3D up to the last second of a recording (`padel_analytics/inout/COMMIT_LOG.md`, entry 76). While a picture plays towards that end, the page asked for "the next seconds" on every
look and got the same ones each time. Now such an answer lets the asking ahead rest for 6 s; a moment that nothing shows is still asked for at once.

## 2026-12-29, afternoon — DEPLOYED: a 3D key for the players, a 3D as wide as the court's screen, no false "no recording"

Public `1e2adf6`, build `NuxwBBChDnVGVczd1qf9L`, 15:15; only `web` was replaced (85 s); the way back on the server: the image `infra-web:before-20261229e`.

Why, and what the founder saw: `padel_analytics/inout/COMMIT_LOG.md`, entry 75. In this project:

- `components/replay-console.tsx`: the leading camera's gap mark is cleared with every step of the clock (it was only ever set and cleared for the ones that follow). A gap is said before "Loading". `open3d()` takes a camera that has this
  moment: one with a hole took the page 21 s further. `before3d` remembers what was on the screen, and closing the 3D brings it back. `Ui.late`: when no camera sends any more, how long ago the newest picture is. New notes `rc.camsStopped`,
  `rc.camsSilent`; new tile words `rc.tile.stopped` and `rc.tile.none` with the hours.
- `lib/replay-player.ts`: `setOldest()`. A finished playlist is never asked for again, so it went on naming pieces the server had deleted.
- `components/easy-deck.tsx` / `.css`: the sixth key; five where no security camera sees the court. `components/review-desk.tsx`: `plain` = the 3D without its bar and buttons.
- `components/upright-replay.css`, `easy-deck.css`: the 3D's rows on the court's screen, on phones (never lower than 260 px, where there is room: `court3d.js` draws no lower) and on their side.
- `public/court-flight.webp` in the place of the drawn svg.
- Checks: `easy-replay-check.ts` has the deleted minutes, `club-mode-check.mjs` part 25 counts six keys.

## 2026-12-29, morning (2) — DEPLOYED: drawings that keep up with a playing picture

Public `f47252c`, build `QnLMbfd3gP-PXVcdFlIm7`, 13:49; only `web` was replaced (83 s); the way back on the server: the image `infra-web:before-20261229d`.

The founder: the picture went on while the drawings were made, so they were always about seconds that had passed. The figures are in `padel_analytics/inout/COMMIT_LOG.md`, entry 74. In this project:

- `lib/scene-shelf.ts` (new, with `scripts/checks/scene-shelf-check.ts`): the page keeps several stretches of drawings, not one. It asks for the next one 11 s before the present one ends, and knows when the picture has to wait.
- `components/replay-console.tsx`: Drawings begin at the tapped second. Until they are there all pictures wait together (the same gate as a jump), and then play on by themselves; the button still says "playing". While somebody
  watches, the next seconds are asked for before the tap (`soon`), for two minutes after the last touch.
- `components/review-desk.tsx`: `useCallReview()` has `follow` and `holds`; an open 3D takes new stretches without being built anew. A word about the wait comes only after 0.35 s.
- It needs the court website of the same day (`"on"` in `/api/calls/3d`): with an older one it does what it did before.

Checked: scene-shelf-check 5, transport-check 44, easy-replay-check 9, opening-check 4, live-sync-check (28 ms), tablet-check on eight tablets, tsc, eslint.

## 2026-12-29, morning — DEPLOYED: live, recordings, 3D and drawings open faster

Public `cbf203c`, build `_9jPIoWQw1jzUzXV0FU_o`; only `web` was replaced (87 s); the way back on the server: the image `infra-web:before-20261229c`.
No camera was sending at that time (branch 2's computer was off), so with real video over the real line it is still to be seen.

The founder: "all of them should be 30x faster". The figures are in `padel_analytics/inout/COMMIT_LOG.md`, entry 73. In this project:

- **Live** (`lib/live-opening.ts`, `lib/live-opening-client.ts`, new): this server reads the cameras' lists beside the media server and writes them into the page; the page's first script asks for the header and the
  pieces at once, before the page's own scripts are here. Before, seven to ten questions went out one after the other. Only over HTTP/2 and up, never on a slow or saving line. What misses is asked for as before.
- **Recordings** (`lib/replay-preload.ts`): the lists of all cameras shown and the second camera's first piece come with the page too, not only the leading camera's.
- **Likely jumps** (`lib/replay-ahead.ts`, new): the last rally, the points on the list and ten seconds back are fetched while nothing else loads, one piece at a time, at the lowest priority; not on a phone's own data.
- **3D and drawings** (`components/review-desk.tsx`, `replay-console.tsx`): 0.35 s after the picture stands still the page asks for them, so a tap only shows them.
- `scripts/checks/opening-check.ts` (new). `live-sync-check.mjs` found that the tiles stood 0.7-1.4 s apart with the first version: hls.js needs the WHOLE address of a list handed to it, or it stops asking the server to
  say when the next piece is there. Now within 0.035 s.

Checked: transport-check 44, easy-replay-check 9, opening-check 4, live-sync-check, tablet-check on four tablets, tsc, eslint.

## 2026-12-29, 03:42 — DEPLOYED: the replay without Compare, Focus and Close-up

Public `f90543d` = padel-full `69a531b`, build `Ic7zWRuPRj0sU24fevUFH`; only `web` was replaced (98 s); the way back on the server: the image `infra-web:before-20261229b`.
(`/api/health` showed no recordings right after it. Not from this: branch 2's computer went off on 28 December at 22:36:45, all four cameras in the same second, and the server keeps 4 hours.)

The founder, in front of the court's screen: "We don't need separate tabs for compare, focus and close: when we want to compare or focus on one camera we can just choose it on the right side, and when we want it close we can just zoom in or out."

- **The line above the pictures** is now `All 2 · 3D · Stats` at the left and the list of cameras at the right. The three tabs are gone, with their code, words and styles. On a court with one camera and no calls that line has no views at all.
- **The list says what one gets:** "Both cameras" (with more than two: "All cameras") instead of "Cameras", then each camera; pairs are offered only where a court has more than two. Its names are no longer cut ("Cənub tərə…"): it has the room of the three tabs.
- **Closer** is + and − on the picture, two fingers, or a double tap, as before. "Closer" among the players' five keys stays.
- **A phone held sideways had no list**, the tabs were its only way to one camera: the list stands in its top line now.
- **Upright phones, tablets and the court's screen:** the court and the clock in one line, the views and the list in the next, in all three languages and whatever the length of the court's name (it was three lines on a phone: the pictures got that line back). The key that changed the camera beside the list is gone, the list does it.
- The camera that made a call is still named on its picture.
- Looked at on 18 sizes from 320 to 1440 px, upright and sideways, in EN / RU / AZ, on courts with two and with four cameras. (With four the list offers pairs and is wide: on a low phone it had slid into a third row and pushed the last row of keys off the screen; `club-mode-check` found it.)
- `club-mode-check`: all 25 parts pass. Its steps for one camera and for several look for the list, the picture brought closer with +, and one camera and back from the list.
- `tablet-check` (8 tablets), `fullscreen-check`, `review-check` and `responsive-audit` (the replay page on 18 phones and tablets): all pass.

## 2026-12-28, 23:45 — Every page in the look of the START page (DEPLOYED 2026-12-29, 02:13)
Public `817aeae` = padel-full `e203367`, build `4ej4lwRpLsr8UvNjgw7_p`; only `web` was replaced (65 s); the way back on the server: the image `infra-web:before-20261229`.


The founder: "Did you make every page in the new design? If not, do it." This is the replay site's half; the court website's is in `padel_analytics/inout/COMMIT_LOG.md`, entry 69.

- **One set of values** (`app/globals.css :root`, the same as the court website's `app.css`): near-black ground, three strengths of white, white is what is chosen or best, lime is only what one came for (START, the replay on Live, the last rally again), red and blue
  are the two teams. Inter everywhere: Bebas and Fira are no longer loaded. No cards, frames or gradients: room and hairlines.
- **The menu** is words, on both websites; the globe beside the language is gone. **The front door**: one picture (the court), "I play here" large, who works here signs in beside it. **The courts, the choice of a camera, the clips, a game's videos, the accounts** are lists.
- **Live and the whole replay desk**: pictures from edge to edge, the views as words, one white play key, one lime key, speeds as words. On the court's upright screen and on a tablet on its side the views and the list of cameras stand in one line in all three languages.
- **The waiting picture of the 3D** has the drawn court's colours (`court-flight.svg`, the same file on both websites).
- Repaired on the way: a clip's bin lay on the court's name on phones; "VAR" beside the club's name on a shared clip; the last view cut on a phone 320 px wide. `proxy.ts` lets `.webp` files of the site through without a login, as it does the other pictures.
- Checks: type check, lint; `tablet-check` (8 tablets), `responsive-audit` (15 devices, every page), `fullscreen-check`, `review-check`: all pass. (With video on the graphics card the hidden test browser dies now and then on a clip's page; it does on the live version too, and not with `--disable-gpu`.)
- **What `club-mode-check` found in it, repaired the same night** (the first run had been started without the page scripts beside the build, so its browser parts said nothing; `scripts/checks/README.md` has the right way): on the court's standing screen in Russian and Azerbaijani the views and the list of cameras
  needed two rows and pushed the picture down (the key that changes the camera is hidden there: the list beside it does the same); the title of the list of calls was 12 px there; the menu's last word was cut at 360, 375 and 701 px; a clip of one camera was 2 px too small on a laptop. On a phone 320 px wide the full-screen key
  hung over the edge of its picture.
- `club-mode-check`: all of its parts pass, none failed. One step looked for a lime line where the time has played; it looks for the white one now, and that what has not played is not white.


## 2026-12-28, 14:42 — DEPLOYED: the players' five keys in the look of the START page

Public `1130c64` = padel-full `fc65db5`, build `rzwWK4htjhY2aTX7zP7H4`; only `web` was replaced (82 s); the way back on the server: the image `infra-web:before-20261228c`.

The founder: the simple control panel should be minimalistic, modern and expensive, like the court website's START page.

- **One accent:** "Last rally again" is the only lime thing. Under it five round keys with a word each: Pause, Slow, Closer, To my phone (on a phone: Save), More. What is on is white.
- **The touched points are plain figures**, in the order they were played (before: boxes, the newest first); the one that is shown is white. The time line is one thin line with "2 min ago" and "now" at its ends.
- **Both pictures go from edge to edge** on the court's screen, and "Closer" fills the whole place of the two (`components/zoom-pan.tsx`: the picture's edges count, not the place's, so no black bars come into view).
- **Around them, the same look:** the way back, the large time, the notes (a dot and words, no box), the code for the phone as a page of its own, the sheet of a saved clip, the phone's menu over the replay.
- The referees' whole deck behind "More" is as it was, and tablets and computers without a court's login open with it, as before.
- `components/easy-deck.css` is 340 lines shorter than it was. New words: `ez.toPhone`, `ez.moreShort`.
- Checks: type check, lint, build; `club-mode-check.mjs` parts 14, 16-19, 21, 22, 24 and 25 (347 steps, none failed). Part 25 knows the new order of the points and looks at a phone on its side too. Looked at with today's recording of Kort 2 and a practice score: the court's screen, three phone sizes, a tablet lying and upright, EN / RU / AZ. One camera made large, and the whole deck behind "More", were tried by the script only. **Not yet used on the real screen.**

## 2026-12-28, 11:34 — The relay can leave the sound out (`SOUND=off`), and branch 2's does

On the founder's words. `infra/club-relay/relay.ps1` and `pi/padel-var-cam`: with `SOUND=off` in `relay.env` only the picture is sent (`-c copy -an`); without the line nothing changes. Running on branch 2's computer since 11:34; every recording of its four cameras since then
has no sound. The site needs no change and was not deployed: its index reads the pictures only, and the change is one ordinary break in the timeline.

## 2026-12-28, 10:13 — DEPLOYED: Back on every page

Public `090bbb4` = padel-full `d328b75`; only `web` was replaced (92 s); the way back on the server: the image `infra-web:before-20261228b`.

The founder's wish. `components/page-back.tsx`, drawn by `app/(dashboard)/layout.tsx` on Clips, a clip, Cameras, Accounts and the choice of a camera in Replay: to the page one came from, else to the start. The live page is the first page and has none; a court in Replay has its own way back.
Words `c.back` in EN / RU / AZ. Type check and build pass.

## 2026-12-28, 07:24 — DEPLOYED: the entry below

On the founder's yes. Public `5070ab3` = padel-full `9bedadd`, build `2bPDNUpH2fvt6FcEY1XC8`. Only `web` was replaced; the way back on the server: the image `infra-web:before-20261228`. The court website was started again first
(its old code did not know the role "court"). From outside: the front doors open, and the first court's account signs in, sees only its court and signs out.

## 2026-12-28 — A court has an account of its own

The founder's wish: the screen at a court signs in with that court's account and then shows nothing else. Until now a screen here was signed in with a player's account, and only its browser said which court it stood at.

- **Role "court" with its court** (`lib/accounts.ts`, `UserDoc.court`), made on the Accounts page: "Court screen", then the court. Its session has the role "screen" that a court's own computer has used since 23 December, so the
  same list says what it may open (`lib/screen-rules.ts`), now on our server too (`proxy.ts`): its court's replay and live cameras, and the clips it saved itself. Everything else leads to its game's page, `/court/`.
- **It stays signed in** (30 days, renewed in use), and "Sign out" asks for its password (`app/logout`).
- **A new password, another court or a deleted account counts at the next request** (`screenNow`; the films too, `lib/media-auth.ts`). On other roles nothing changes.
- **Court3 is "Padel Center Premium Court"** (`config/courts.json`).

## 2026-12-27, 21:10 — DEPLOYED: the entry below

On the founder's yes. Public `297e597` = padel-full `368d64f`, build `LFZ6C7NZBaFYW_OIGmK8-`. Only `web` was replaced; the way back on the server: the image `infra-web:before-20261227b`. The connection to the
server broke while it was building; the build went on there by itself and the old site answered until the new one stood. From outside: the front doors open, `/api/health` counts `court3-south`, and its small
pictures are being made. The replay page itself, behind the login, was not opened.

## 2026-12-27 — Kort 2 has two cameras

`config/courts.json`: `court3-south`, a new camera at Kort 2's other end. With two ends the labels are "North end" and "South end", as on court 1. The media server took the path already and records it
since 20:38; the page shows it after a deploy. The two pictures are 0.05 s apart, so no Align is needed.

## 2026-12-27, 12:20 — DEPLOYED: the entry below

On the founder's yes. Public `1542473` = padel-full `a4da574`, build `1XangJQyyxXjS8gsIcjzc`. Only `web` was replaced (70 s), the media server went on recording. The way back on the server: the image `infra-web:before-20261227`.
Looked at from outside without a login: the front door in Russian and Azerbaijani, and the videos of yesterday's test game. No page errors.

## 2026-12-27 — The replay site for players: five keys, a way back, who plays where

The founder said yes to the UX review of 26 December. This is the replay site's half; the court website's is in `padel_analytics/inout/COMMIT_LOG.md`, entries 49 to 52.

- **Five keys instead of about forty** (`components/easy-deck.tsx`): Last rally again, Pause, Slow, Closer, Save to my phone. On phones and on a court's own screen; "More tools" opens the whole deck, "Simpler" goes back. Tablets and computers keep the referees' deck.
- **"Last rally again" knows the touched points** (`lib/touched-points.ts`): it asks the court website at the same address. Without points it plays the stretch the page was opened on.
- **A court's own screen on our server is a screen, not a player's phone** (`lib/court-screen.ts`): "Back to the game" stands where the menu and "Sign out" were. The court website keeps which court it is in the browser; this site keeps the same word as a cookie. It decides
  only what is drawn and which clips are listed: whoever writes it by hand sees less, never more.
- **A clip saved there is a QR code**, and its list shows this game's clips only (else the last 3 hours). On a phone Save opens Download and Share. Every clip card has a picture (`lib/clip-still.ts`, one ffmpeg at a time, lowest priority).
- **The courts page says who plays** (`lib/court-state.ts`): Free, Playing until 17:53, or "Can start at 17:53, when Kort 2 has finished", because one computer plays one game at a time. Red is only for a fault. The lines about servers and line cameras are for admins.
- **The front door** has two doors: "I play here" (my page) and "I work here" (the form), and small links for the leaderboard, a court's screen and a TV. "Who is playing now?" is left out: it would show strangers who is on court, that is the founder's to decide.
- **One menu**: the same words and order as the court website; the court's name in live and replay opens the other courts; the logo leads to the court page.
- **The score only to look at** where the court website says `may: false`: no +1, no Undo, and how to score from a phone.
- **The videos of a game**: a point that was touched begins 25 s before the touch, not earlier than 10 s before the touch before it, and ends 5 s after it. Points given by cameras stay 10 + 10 s. Old games stay valid.
- **Checks:** `club-mode-check.mjs` 976 checks, 0 failed (new part 25: the five keys; the older parts press "More tools" first; its Firefox part was skipped, not installed here), new `easy-replay-check.ts` 9 passed, `game-film-check.ts` 6, `clip-film-check.ts` 14,
  `transport` 44; `tablet-check.mjs`, `own-club-check.mjs` and `fullscreen-check.mjs` OK; `responsive-audit.mjs` 42 checks on 6 devices without a problem.
- **Not tried yet:** the founder's real screen, a real phone, a real game. Left out: a word of its own on the zoom keys, and "own clip, then live again" (U053, U060). If the court computer is off, the logo leads to a page that does not answer.

## 2026-12-26, 15:53 — DEPLOYED: the entry below

On the founder's yes. Public `c314d5a` = padel-full `a223334`, build `vcyfnqCgnTVcqyhFlPVdh`. Only `web` was replaced (`up -d --build --no-deps web`, with `--env-file .env` from `/root/padel-var`: without it compose stops and changes nothing); the
media server went on recording, no gap at branch 2's three cameras. The way back on the server: the image `infra-web:before-20261226`. Tried from outside with a test game on Kort 2: the page, one point, all points in one, a part of 45 s
(`padel_analytics/inout/COMMIT_LOG.md`, entry 47).

## 2026-12-26 — The videos of a game, for the players' phones

The founder: "they should be able to download all score points, like 20 sec video, 10 sec before and 10 sec after the score, and they can choose the clip download, let's say from there to there in the game, and they should be able to scan and
download it. Also when the game finishes it asks the player if they want to get the clips." This is the replay site's half: the page behind the QR code. The question on the court's screen is the court website's (`court_web/game_videos.py`).

- **The page `/game/<token>`** (`components/game-videos.tsx`, `.css`): every point as a 20 s video with its picture, score, pair and time, under its set and game; Download and Share on each; all points in one video; and **Choose a part**: the whole
  game as a line with the points on it, a finger puts the part anywhere, two handles pull its ends, a picture of the first and the last moment, steps of 1 and 10 seconds, 3 s to 10 min. English, Russian, Azerbaijani. No login: the token is the only
  key, search engines are kept out, and the page knows nothing but this one game.
- **The recordings go after about four hours, so the game is copied out of them** (`lib/games.ts`, `lib/game-film.ts`): the pictures of each security camera back to back, without the sound, with an index, in `CLIPS_DIR/_games/<token>/`. Half an hour
  of one camera is 716 MB and is copied within a minute, slowly on purpose. Until it is there the videos come from the recordings, so the page works at once. Kept 7 days (`GAME_KEEP_DAYS`), all games together 40 GB (`GAME_KEEP_GB`, the oldest go
  first), and never into the last 15 GB of the disk (`GAME_LEAVE_GB`).
- **A video is never made, only answered:** the head of the mp4 is written in memory and the pictures are read from the film where they lie (`partOf`), in the camera's full quality. 20 s = 8.4 MB, ready in 0.1 s; Range, If-Range and a proper file name.
  Nothing is encoded, nothing is stored twice, and a hundred phones cost no more than their reading.
- The court PC's own route: `POST | GET | DELETE /api/overlay/agent/games/<court>/<run>` (Bearer, as for the marks). A point's time is put on this site's clock (`now` in the body).
- `lib/clip-film.ts` gave away its parts for this (`planFilm`, `headOf`, `lumpsOf`, `endOf`); a saved clip is written as before.
- A pair that gave no name is "Blue team" / "Red team", as on the court's screen.
- **Checks:** `scripts/checks/game-film-check.ts` (13 s): 6 passed; `clip-film-check.ts`: 14 passed. Looked at with a real half hour of Kort 2 (18 December): 360, 390, 720 x 1280 and 1366 wide, three languages; a finger pulling both ends, a part saved.
- **Known limit:** the cameras film in H.265. iPhones, new Androids and Chrome play it; an old Android or a PC without the codec may save a video it cannot open.

## 2026-12-25, 16:14 — DEPLOYED: the three entries below

On the founder's yes. Public `dd183f7` = padel-full `3d8a831`, build `zCivz85nYb-MqGgUZUGX9`. Only `web` was replaced; the media server went on recording, no gap at branch 2's three cameras. The way back on the server: the image
`infra-web:before-20261225b`. Looked at from outside: health, sign-in and the missing page at 720 x 1280.

## 2026-12-25 — Every other page for the court's standing screen

The same screen, the same question to the browser as in the entry below, for the rest of this website: the menu, sign-in, courts, cameras, live with one to six cameras, clips, one clip and its shared page, the QR window, the page that is missing,
and the bar of the court's own locked screen.

- **`app/globals.css`** (the last blocks) and **`components/live-station.css`**. The menu's words stand under their signs, the seven of a referee in one row; it is as high as the court website's (77), so nothing jumps between the two.
- The menu is 21 points higher than before, and the replay page gives them: the keys under two pictures and under the 3D are 52 high there (19 mm) instead of 58.
- **The statistics line** of the replay went on behind the right edge in Russian: it takes a second row there, and the stretches of the film make room. The check looks for that too now.
- **The zoom keys** on the replay show only + until a picture is enlarged, as on Live.
- `club-mode-check.mjs` whole: 947 checks, 0 failed (part 24 is 45 of them); `own-club-check.mjs` good. The replay page compared with the live version at six other sizes: every part where it was.

## 2026-12-25 — The replay page for the court's standing screen

The founder measured the screen the players will use: 21.5" upright, Full HD, 720 x 1280 to the page (about 720 x 1152 with a browser's bars). There the picture stood in the middle of 360 empty
points, over keys with words of 11 to 14 points. "Make everything specifically responsive for that screen."

- **`components/upright-replay.css`** (new): one question to the browser, `(min-width: 700px) and (min-height: 1100px) and (max-aspect-ratio: 5/8)`, which no iPad, phone or computer answers with yes. **One picture**
  is as wide as the screen, right under the title, and all the height that is left belongs to the keys: Play, the steps, the speeds, the last 10 / 30 / 60 seconds, Save, each in a row as wide as the screen.
  **Two pictures, or the picture and the 3D:** both as wide as they fit, the keys as low as a tablet's. Four and six cameras two in a row. The way back is an arrow, the title one row. No word under 16.
- `data-panes` on the console says how many pictures share the page; the layout asks for that instead of counting tiles, of which some are hidden.
- The windows over it (a time, a clip, the score) are sized for somebody who stands: `court-score.css` has the score from the bottom edge with keys 104 high.
- **Less is painted while a video plays:** the mark on the film is moved by `transform` as one finished piece, and the bar of the whole match goes on once a second (at once under a finger).
- "10san" is "10 san" there; elsewhere the room is as tight as before.
- **The check:** `club-mode-check.mjs`, part 24 (`ONLY=24`, 26 s): one, two, four and six cameras, a game with calls and points, full screen, the list of calls, statistics, the 3D, the locked court screen, the three windows; Azerbaijani, Russian,
  English; 720 x 1280, 720 x 1152, 1080 x 1920. Nothing cut, off the screen, under 47 points high or in letters too small, and no empty stripe. `SHOTS=<folder>` keeps its pictures. 45 checks, 0 failed.
- On other devices nothing moved: every part's place, size, letters and colours compared with the live version at six sizes (iPad, iPad mini, iPad Pro, phone both ways, computer).
- Looked at with branch 2's real recording as well. Not yet seen on the screen itself. Staff who line cameras up do it at a computer: that key is not on this screen.

## 2026-12-25 — The loading court no longer leaves squares on the screen

The founder's photo of the 21.5" upright screen (Full HD; the website sees 720 x 1280 at 1.5): small black and coloured squares, about 4 x 4 screen points each, all over the panel while a 3D is being made.

- **Why:** the ball flew inside `public/court-flight.svg`. A browser never hands the movement inside a picture to the graphics chip; it paints the layer again for every frame. Measured on the real page at that size:
  369 pieces of the page painted again in 4.5 s, 585 with the video playing. That the damage comes from this constant painting fits everything seen, but it is proven only when that screen has been looked at again.
- **Now:** the court is a still picture. The ball, its line, its shadow and the ring are pieces of their own (`CourtFlight` in `review-desk.tsx`, `rd-fl-*` in `review-desk.css`) that only move, grow and fade. 4 paints in
  4.5 s: the seconds counted under the words, in a small layer of their own. Same look, same 2.48 s round.
- Compared at seven moments and four sizes in Chrome, Firefox and Safari's engine: the ball is on its curve to within half a unit of 320. The pieces are as large as the picture because Safari rounds a piece's size to whole
  pixels: small ones landed up to 13 units beside the ring.
- `court-flight-still.svg` is gone: without the movement (less motion on the device) the same pieces stand still.
- The court website has the same panel and got the same repair (inout log, entry 41).

## 2026-12-25, 12:37 — DEPLOYED: everything below down to 23 December

On the founder's yes ("commit push and deploy the new version to make it alive"). Public `aa1c095` = padel-full `58303d2`, build `QUpgPLJoJtQRQuw66-i0y`. The first real Docker build with the repaired
line of React (`patches/`): two and a half minutes. Only `web` was replaced; the media server went on recording and the three cameras of branch 2 have no gap. Looked at from outside afterwards: health, version,
the sign-in page in three languages, the manifest. Club mode stays off there (our server has the database). `HANDOVER.md` has the way back.

## 2026-12-25 — Drawings and the 3D: what their review found (branch `club-video`, NOT live)

A reader tried the entry below in a real Chrome. Repaired:

- **On a phone the 3D had become a strip 32 px wide.** It is as wide as before (115 px at 390x664, 252 at 390x844).
- **The drawings stopped for good when the 3D was left by another button** (Close-up, Stats, full screen, or 3D closed before it was ready), under a note that said more was coming.
  One place decides now who fetches the next seconds (`useGrowing` in `review-desk.tsx`): the open 3D, or the drawings.
- **After some seconds without the court computer the note promised more for ever**, with no button. It tries for about twelve seconds, then says that the drawings end, with "Draw the next 30 s".
- **While the picture plays nothing is missing in between any more.** A playing picture asks 6.5 s ahead (13 s at 2x; 4.5 s near the newest moment, which has to be recorded first; on our own
  server 8 s and 16 s, because the court computer fetches the video from there first), and the
  seconds after the moment are made before those before it (`MOMENT_EXTEND`): on the trial court drawn without a gap at normal speed, also when the court computer has to start its programs for it
  first, and to the end at 2x, where nothing was ever drawn.
- **A third security camera got the north camera's lines and frames.** The court computer draws on the two at the ends of the court; on the others the page says that there are none.
- A whole analysed game's drawings and a moment's no longer lie over each other, and a moment outside that game has its players' frames too.
- Close-up on a still picture draws the lines sharp again. Switched off or left within a second, nobody is asked. "The drawings end here", once closed, comes back with the next switch.
- A dash left on from a guessed ball made the court's lines and the players' frames dashed for an instant.
- `screen-bar.tsx`: "Back to the game" was dead where the court website runs at port 80.

Checked: types, lint, a production build; the reader's own cases again in Chrome on the trial court, with the real court computer and with a stand-in.

## 2026-12-25 — Drawings and the ball in 3D on a court without line cameras (branch `club-video`, NOT live)

The founder on Kort 2 (one security camera, no line cameras), with a photo of the page: "I don't see the ball on 3D neither the drawings, why? Fix it too." The switch
drew only what a whole game's analysis had left there, and such a court never has one.

- **Drawings, anywhere.** Switched on where nothing is drawn yet, the page asks the court computer for the moment, as for the 3D (`replay-console.tsx`, `drawMoment`),
  and draws the court's lines, a frame with its position's name round each player, the ball with its trail and a ring at each bounce (`review-desk.tsx`, `Flight`
  with `frames`). First drawing after about 5 s; it follows the growing 3D for 23 s more. With a playing picture it begins 3 s ahead, so the drawn seconds are the
  ones still to come. At the end a line says so, with "Draw the next 30 s". One without a ball says that too.
- **The 3D is seen from the camera's end.** `sync3d.js` found the camera menu by its English name: in Russian and Azerbaijani, and on every court with one camera, the 3D
  opened from the far end. The page now says which camera is shown (`data-camera` on the 3D's box).
- **An upright tablet has the 3D under the picture**, not beside it: the picture is half as wide again (the founder's photo showed two 400 px pictures and
  much black). The 3D is drawn at its true size: shrunk to fit, the ball and the names were half as big as meant.
- The 3D's head is one row (in Russian "To this moment" lay over the title). "Contact" is gone from a moment without a call.
- With one camera the note says: an estimate, not always found.

The ball itself is `padel_analytics/match_analytics/ball1.py`. Checked: types and lint clean, a production build, and the page in a real Chrome on the trial court with the
founder's own rally: tablet upright and on its side, phone, laptop, in three languages.

## 2026-12-25 — Nobody leaves the court's screen, and Chrome installs this site as an app every time (branch `club-video`, NOT live)

The founder wants an upright touch screen by the court that shows only our websites (`padel_analytics/inout/COMMIT_LOG.md`, entry 31).

- **On the court's screen** (role "screen", `components/screen-bar.tsx`): no link to anywhere but this site and the game's, no window, no download, no menu at a long press, no marked words, no zoom of the page (a picture's own zoom stays). In a browser's window a touch takes the whole screen, and making a camera large no longer ends it
  (`replay-console.tsx`, `live-grid.tsx`). Installed as an app from here, it is the game's website.
- **The page's head goes out whole** (`next.config.ts`, `htmlLimitedBots: /.*/`, Next's own way to say so). A page whose title depends on the visitor (nearly all here) was sent before its title and app link were ready, and those came at the end of the body. Chrome looks for the app link in the head only: when the server was the slower of the two, it
  offered no "Install", only a shortcut with the address bar. The pages of today's live version are made the same way. The replay page takes as long as before (41 ms against 40).

Checked: types and lint clean, a production build, `club-mode-check` with a new part 23 (the court's screen in a real Chrome, and whether Chrome would install the site). That check also found a mistake of this change before it went anywhere: the way back to a game's website under another name of the same computer was blocked.

## 2026-12-25 — The score sheet on a phone held sideways, and bigger "+1" buttons on phones (branch `club-video`, NOT live)

A reviewer read only the entry below and tried it on more phones. Held sideways, a phone's browser leaves 290 to 340 px, and the sheet with its message on top needs 351 to 374: the message stood above the screen's edge. After a tap whose answer was lost nobody saw "Tap again", so the point was easily missed for good.

- Below 400 px of height the message lies over the sheet's title, beside the X (`components/court-score.css`). Nothing moves, all of it can be read, and a sheet that is still too tall can be scrolled.
- **The line about the last point has a line of its own on tablets too.** Between the buttons a long name pushed "Game page" down by 27 px under the finger. Today's live version does it as well.
- **"+1" is 52 px high on phones, as it was meant to be.** The rule for a phone's other buttons had made it 40, and 36 on its side.

Checked: the real sheet in Chrome on twenty sizes from 320 x 568 to 1366 x 650, in three languages, with a point and with a long refusal: 120 looks, all right (before, the message was off the screen on seven of these sizes, in every language). `club-mode-check` looks at the message's place on a phone upright, on two held sideways and on a tablet.

## 2026-12-25 — The score sheet's message stands on its upper edge, and its Undo rests at first (branch `club-video`, NOT live)

A reviewer read only the entry below. On a phone the message stood between the head and the rows. The rows stood still, but the head with its X moved up by 66 px, and the message's "Undo" came to lie exactly where the X had been: "+1", X, and the point was gone (5 of 5 tries with real touches, 0 of 5 before that entry).

- The message stands on the sheet's upper edge, above the head (`components/court-score.css`). Neither the X nor a row moves.
- Its Undo hears nothing while the buttons rest and in the message's first half second (`components/court-score.tsx`), on every screen: nobody can have read it yet.

Checked: with the reviewer's own script the X shuts the sheet and the point stays, 6 of 6. Types and lint clean, a production build, `club-mode-check` whole (new: the X stays too, the Undo pressed at once does nothing and pressed later takes the point back) and `own-club-check`, all good.

## 2026-12-25 — The score sheet stands still on a phone; folding phones, and Russian words on an iPad (branch `club-video`, NOT live)

Two reviewers read only the entry below, a checker tried what they had found.

- **The score sheet on a phone** (`components/court-score.css`): it stands at the bottom edge and grew upwards when its message came, so every row moved up by 72 px. The next tap on A's +1 was B's, and one on B's left the replay for the game's page. The message stands above the rows now, and the line below them always has the same height: the
  rows move by 0 px on six sizes in three languages. Today's live version has the same fault.
- **An open folding phone** (`app/globals.css`): the last row of buttons lay under the screen's edge, upright (673 to 701 px wide) and on its side (841 x 590). The pictures give way there. On its side the replay has the screen to itself, as on every other phone, and its buttons stand in two rows as on a tablet.
- **An iPad held upright, in Russian:** "Отметить" stood up to 13 px over the edges of its button. In Azerbaijani the menu's last word ran under the language button at 701 px.

Checked: types and lint clean, `transport-check` 44 of 44, `clip-film-check` 14 of 14, a production build, `club-mode-check` whole 881 checks (new: the sheet's rows while its message comes, words inside their buttons on tablets, and eight more sizes) and `own-club-check`, all good.

## 2026-12-25 — The score sheet once more, phones 480 px wide, and the server's build with the pnpm it was tested with (branch `club-video`, NOT live)

Two reviewers read only the entry below.

- **The score sheet after "Tap again"** (`lib/score-taps.ts`, `components/court-score.tsx`): when the sheet has said by itself that the lost tap counted, the next rally's +1 counts (it was taken for the same one for 20 seconds, and the same words came again). A tap for the next rally that went out with the old number was confirmed as
  "Point to ..." when the feed was faster than the answer: it says "Your last tap counted" now. And two quick taps are one there as well: the buttons rest after "already counted" too, and longer after a tap that had to be repeated.
- **Upright phones from 480 px:** "Save" was 12 px off the edge in Russian, and the last row under the screen in Azerbaijani, by 50 px with a marked moment. The rows are the narrow phones' up to 499 px, and the picture gives way up to 639 px (`app/globals.css`).
- **`packageManager` in `package.json`:** the server's build took the newest pnpm there is, meanwhile another major version (12.30). It takes 11.12.0 now, the one everything was tested with. The newest was tried too: it installs from our lock file and puts the repair of React in, byte for byte.

Checked: types and lint clean, `transport-check` 44 of 44 (the new part fails on the rules of before), a production build, `club-mode-check` whole 839 checks (new sizes: 480 x 760 and 540 x 800) and `own-club-check`, all good.

## 2026-12-25 — Save on wide phones, "Go to time" at a match's beginning, and "Tap again" on the score sheet (branch `club-video`, NOT live)

Two reviewers read what the three entries below had changed. What they found:

- **On an upright phone 440 to 479 px wide (iPhone 16 and 17 Pro Max, Pixel 8 Pro) the Save button ran off the screen,** in Russian it read "Сохра". The two rules for narrow phones go up to 479 px now (`app/globals.css`). On 412 x 732 with a marked moment the last row lay four pixels under the screen.
- **The red "No answer. Tap again." stayed beside a point that the second tap had just counted,** and whoever obeyed it once more gave the rally two points. The message knows now that such a tap has the time of its first press (`components/court-score.tsx`, `ScoreTaps.first`).
- **An impatient finger on the sheet:** the buttons no longer go dead while a tap is on its way; they are pale, and a press on them is remembered (`lib/score-taps.ts tooSoon`, `hasty`). Whoever presses once more right after a slow answer is told that the point had counted instead of giving a second one.
- **Undo without an answer, and Undo again,** still means the +1 that nobody had heard about, not the rally before.
- **"Go to time" keeps the bar it was opened on.** When the picture played into a match behind the window, a time of the day was taken for minutes of the match (`components/review-desk.tsx GoToTime`).
- **An account's new address:** its older clips are moved before the address is written (`lib/accounts.ts`). When the database was lost between the two, they belonged to whoever got the old address next.
- "This browser is too old" says in Azerbaijani that the replay will not open, not that something "will not open again".

Checked: types and lint clean, `transport-check` 43 of 43, `clip-film-check` 14 of 14, a production build, `club-mode-check` whole 833 checks (new: "Go to time" while a match begins, and the phones 412 x 732, 430 x 739 and 440 x 760) and `own-club-check`, all good.

## 2026-12-25 — The score sheet: an impatient finger on a slow line (branch `club-video`, NOT live)

- After a slow answer the sheet's buttons rest 0.6 seconds instead of 0.35 (`components/court-score.tsx rest`): the finger is on its way again, and nobody can have seen the new score yet.
- A point given more than eight seconds before a tap (the system's own: twenty) is not that tap's point (`lib/score-taps.ts came`). The page was only behind, said "Point to ..." and the rally was lost. The sheet's own message asks the same rule now.

Why, and the numbers: `padel_analytics/inout/COMMIT_LOG.md` (24).

Checked: types, lint, `transport-check` 42 of 42 (the new part fails on the rules of before), `clip-film-check` 14 of 14, a production build, `club-mode-check` whole 823 checks and `own-club-check`, all good.

## 2026-12-25 — The last review of the replay on phones (branch `club-video`, NOT live)

Five reviewers and a tester went over the entry below. What they found, with a check for each in part 22 of `club-mode-check.mjs`:

- **A phone turned while a finger holds the timeline left the replay dead:** Play did nothing any more, because nobody heard the finger let go. What goes away in somebody's hand is finished now (`useWhenGone`, `components/page-hooks.ts`).
- **"Go to time" and the score sheet stay open when the page changes its shape.** On small phones the keyboard makes the page wider than high; it was taken for a phone on its side, and the window with the time went away while somebody typed. A phone on its side is at least 480 px wide now, and both windows stand by themselves
  (`GoToTime`, `useScoreSheet`). The phone's Back closes them too.
- **A quick second +1 on the score sheet counts** (`lib/score-taps.ts`: the point's number is taken from the answer as well; the live feed is nearly always there first). Undo right after a +1 without an answer means that +1.
- Loading the page again shows the same picture on cameras with 120 pictures a second too: the moment in the address is rounded up. It showed the one before. The first Back after the menu's own Replay closes what lies over the page.
- **An iPhone or iPad older than iOS 16.4 cannot run the site's programs** and stood at "Loading…" for ever. It is told so in three languages (`app/layout.tsx`).
- **The timeline stands still while the video plays, and the playhead walks along it.** It moved with every picture, so its strip of small pictures never came to load: plain green bars on every older moment (`components/scrubber.tsx viewFor`).
- **On an upright phone no button of the row is narrower than 33 px** (one picture back or on was 25, the flag 21), and the rows use the whole width. In Azerbaijani the menu's "OYUNÇULAR" ran under the language button.
- A clip belongs to an account, not to its name (`session.user.id`), and on our own server too a save that failed leaves no files behind.

Checked: types and lint clean, `transport-check` 42 of 42, a production build, part 22 of `club-mode-check.mjs` 60 of 60. The whole check follows on the committed state.

## 2026-12-25 — Saving the whole rally, the replay on phones, one picture is one picture, a line that is too slow (branch `club-video`, NOT live)

The second round of what the live test at the courts found, made by three builders side by side (parts 20, 21 and 22 of `club-mode-check.mjs` hold it).

**Saving, and the saved clips**
- **Saving from a point's replay offers this rally first**, from its beginning to its end; before, the clip usually missed the end. Everybody can save up to a minute, staff two (`components/save-sheet.tsx`, `lib/replay-opening.ts inStretch`).
- **A player finds the clips he saved again**, in the menu under Clips, and only his own; staff see all. **On our own server too:** a player who opened `/clips` there saw everybody's clips until now (`lib/clips.ts clipsOf`). On a court's own computer the live cameras are for the staff (`proxy.ts`); on our server players keep them.
- One save is one clip, also when weak Wi-Fi loses the answer and Save is pressed again. The note with the link stays until it is closed.
- A clip of one camera is large on a phone on its side and never higher than the window. The day is in words, the button says "Save the video", the file is named in the club's letters, and the link is copied on plain http too.
- **On our own server a clip's card and page said a time four hours early (UTC)**; now it is the club's time. And the public page of a clip no longer carries in its data the name of who saved it (nobody saw it on the page).

**On phones, and the ways through the pages**
- **Every button of the replay can be reached on a phone, Save too**, also with Safari's bars open. A phone on its side shows the picture as large as the screen allows: 72 to 76 % of its height, 34 to 44 before.
- **The phone's Back closes a sheet, the calls, 3D or full screen instead of leaving the replay** (`components/page-hooks.ts`). The address carries the moment, so that a reload or a new sign-in comes back to the same picture (`lib/moment-address.ts`). Whoever is signed out is led to the sign-in page at once.
- The court's touch screen goes back to the results of the game that was watched, waits 15 minutes while a recording plays (3 after a pause), and forgets one group's marks and switches with the next game (`lib/kept.ts`).
- A court with one camera no longer offers All, Focus, a camera list or Align; Close-up is a switch there.

**The player and the score**
- **One picture forward or back is exactly one picture in every browser**, and a drawn line stays with its picture. In Firefox it jumped by two or not at all. The time bar can be dragged in Firefox and Safari too, and the space bar and arrow keys work right after it was touched.
- **A few seconds without internet are waited out:** the video plays on and nobody sees a red line. Before, the player was thrown away. A line that is too slow is said in plain words at the foot of the picture, also when the video only stops and goes (`lib/stand-still.ts`).
- **The score sheet shows the new score at once after a tap**, and takes "Tap again" away when the tap did count (`components/court-score.tsx`, `lib/score-taps.ts`). Wrong points in 1,000 rallies on made-up weak Wi-Fi: 68 before, 31 now.
- The screen of a tablet or phone stays on while a video plays, and five minutes longer (`lib/stay-awake.ts`; only over https, a browser's rule).

**Checked** on the joined work of all builders: types and lint clean; `transport-check` 42 of 42, `clip-film-check` 14 of 14; a production build; `club-mode-check.mjs` whole, 815 checks, none failed (Chrome, Firefox and WebKit, 22 parts, eight minutes; two parts ran a second time, because Node 24.15 on Windows can end by itself), and
part 22 once more on the last build, 53 checks; `own-club-check.mjs` whole. The other half's tests stand in the entry (22) of `padel_analytics/inout/COMMIT_LOG.md`.

**Not tried:** a real iPhone, iPad or Android phone; Safari with pictures that play; our own server's player clips with a real MongoDB.

## 2026-12-24 — The replay site's Russian and Azerbaijani, read from the first word to the last (branch `club-video`, NOT live)

Two editors per language read every text of `lib/i18n/dict/`; what they disagreed on was decided by hand. The words are written down in `padel_analytics/inout/WORDS_RU_AZ.md`, the same for the court website, the watch and this site. Examples: "Ball path" instead of "Track shot"
(траектория мяча / topun yolu), "Other end" (другая сторона / o biri tərəf), a won game is a sentence. Names and numbers never get an ending. Types and lint clean; the browser check finds buttons by their English names, which it needs as they are (`Play`, `Pause`, `10s`, `back one frame`).

## 2026-12-24 — What the live test at the courts found: the replay page, the live page and saved clips (branch `club-video`, NOT live)

The new replay ran beside the live website for nine hours with the real security cameras of branch 2 (nothing of it was live), and testers used it like players, staff and people at home. Every row holds for our own server too, once it is deployed.

- **A saved clip carries no sound any more.** The cameras' microphones hear what people say on court, and a clip can be shared. The site now copies the pictures of every camera out of its own recordings (`lib/clip-film.ts`), without ffmpeg and without asking the media
  server; a sound track cannot be forgotten, because the site's index knows only pictures. Clips saved before today keep theirs.
- **A clip around a cut of the network holds everything that was recorded.** Before, it ended at the first hole, or was refused, or missed the point. When the moment, a camera or more than a tenth is missing, one short sentence says so to whoever saves it and on the
  clip's page and link. Two cameras side by side stay on one clock (`lib/clip-clock.ts`, `components/clip-missing.tsx`).
- **An open live page gets its picture back** 3 to 9 seconds after the camera, the media server or the computer was away. Before, 9 of 11 open pages stayed black until somebody loaded them again: after a camera's return the first playlist is six gaps and one real piece,
  and the library waited for a gap for ever (`lib/live-transport.ts`, `components/live-grid.tsx`). Today's live site has this fault.
- **After a jump, or one second back, the picture on screen is the one that was asked for** (`lib/replay-player.ts`). Of 60 jumps up to 14 showed a picture up to two seconds off, about every 85 minutes of recording, where the recorder lets one picture stand for a second. Now none.
- **A browser that cannot show the cameras' format says so** in one sentence, on the live page, the replay, a clip and a shared link (`lib/video-format.ts`, `components/cannot-show.tsx`). It said "No signal", or nothing.
- **The replay page tells the truth at the edges of the recording** (`lib/replay-opening.ts`, `components/replay-console.tsx`). A moment that is deleted while somebody looks at it: the oldest picture there is, and a line that says so (it jumped to the present without a word).
  A moment nobody recorded: the next picture, and a line. Ten seconds back gets over a hole. A hole that is played over is named for six seconds. If another camera recorded meanwhile, the page goes on with that one.
- **"Go to time" asks for hour, minute and second** when there is no match on the bar, and the long bar goes by the clock too. It asked for minutes since the oldest video, which began anew whenever an old video went.
- The score chip says "now" over an old moment: people took it for the score of then. "Live" and the number beside the clock no longer flicker. When nobody answers there is one plain sentence in three languages, never the browser's words ("Failed to fetch").
- A clip's pages call the court by its own name, not "court1". The court's touch screen goes back to the game only when somebody answers there; a cut of the network left it on the browser's error page with no way back.

**Checked:** the types, eslint, 29 offline tests, the films' test, the build, and the whole `club-mode-check.mjs` on it: 658 checks, 0 failed, 267 s (parts 14 to 19 in Chrome). Four builders made this side by side; the parts have their own numbers in the check, and it refuses to start when two are the same.

**Not tried:** an iPhone or iPad, Safari itself (its engine was), an installed Firefox, an old clip with sound being cleaned of it.

---

## 2026-12-24 — The second review: the page that never came, the server's memory, one rally is one point (branch `club-video`, NOT live)

**On our own server too, once it is deployed**
- **A new language, or a deleted clip, often did not show on the saved-clips page, and a tapped link could do nothing.** The React inside Next.js 16.2 loses the wake-up of a waiting update when it comes while React draws
  ([react#37805](https://github.com/react/react/issues/37805), repaired in React by [#36134](https://github.com/react/react/pull/36134), in no 16.2 release). `patches/next@16.2.10.patch` puts React's own line into our version, pnpm applies it, and
  `scripts/check-react-repair.mjs` stops a build without it: **run `pnpm install` once in every copy of this folder.** Measured in Chrome with 40 clips: 2 of 9 language changes showed before, 15 of 15 after. HANDOVER "The page that never came".
- **Questions that are never finished cannot fill the server's memory any more.** Next keeps up to 10 MB of every question for `proxy.ts`, before anybody has asked who sends it. Now 100 kB (`next.config.ts`, `proxyClientMaxBodySize`), and the login address takes
  at most 100 kB (`app/api/auth/[...nextauth]/route.ts`). The court computers' uploads stay outside the proxy: they show their own password first.
- **A point tapped on the replay page counts once** (`lib/score-taps.ts`, `components/court-score.tsx`): the tap has a number and eight seconds, and says when it was pressed; what arrives later is refused. Without an answer the sheet says so; the next tap on the same score,
  within twenty seconds of the first press, is the same tap, and once the point shows, the sheet says that it counted. Undo means the point the sheet shows. The rules are the court website's (`COURT_WEB.md`, "One rally is one point, also on weak Wi-Fi").
- A post that a browser sends from another website's page gets 403 (`proxy.ts`). To a browser every name under sslip.io is one site.
- Drawings are made in turn: the next one is the oldest of whoever has the fewest waiting, and one person has at most six waiting for a court (`lib/drawn.ts`). With one person asking it is as before.
- "Nothing was recorded at 05:47:46. This is 05:53:32." and "No picture since 05:58:34" on the replay page, when what is on screen is not what was asked for. "Live" is then not said.
- "Older clips" on the clips page: it showed the newest 200 and nothing led to the others.
- When the site was away for some seconds, an open page goes on where it was (`lib/replay-opening.ts nextClock`), and one touch on the time bar meanwhile no longer throws it to the end of the last game.
- The age of an answer goes by `performance.now()`: a clock that Windows puts back no longer stops the replay (`lib/recordings.ts`, `lib/courts.ts`, `lib/mediamtx.ts`).
- The numbers beside the score no longer lie over each other on a tablet in Russian (`components/review-desk.css`).

**On a court's own computer (club mode)**
- When all saved clips together take more than their share, the oldest clip of whoever holds the most goes, so nobody can push out somebody else's (`lib/clip-files.ts`).
- A court's screen goes back to the address it came from (`home` in its ticket), also from the score's sheet: port 3000 answers only while the replay runs there (`components/site-mode.tsx useGamePage`).
- A court without line cameras (`"calls": false` in the courts file) shows no 3D, Stats, Calls and Drawings, and when no court has calls the menu has no Highlights.
- Long clips come in pieces of 1 MB (`lib/http.ts`): six cameras of a 30-second clip held all six connections a browser opens, and the rest of the page waited 14 seconds. A clip that is saved to the phone comes whole.
- Outside the club, where the drawings are on a camera that is not chosen, the page says where they are; the button that shows the line cameras changes the picture on screen too.

**Checked:** the types, eslint on the changed files, the 13 offline checks, and parts 14 and 15 of `scripts/checks/club-mode-check.mjs` on this state's own build. The whole browser check (578 checks) and `own-club-check.mjs` passed this morning, before the
last repairs of the score sheet; they run again after the repairs from the live test, and the result stands in the next entry.

---

## 2026-12-23 — Club mode: this site on a court's own computer, without our database (branch `club-video`, NOT live)

The founder's decision of that day: the replay videos stay on each court's own computer, our server keeps only data. So this site has to run there, without our
database and our accounts. Switched on by `COURT_TICKET_SECRET` (32 characters or more) with no `MONGODB_URI`. How it works, and every setting: HANDOVER, "On a court's own computer".

**In club mode**
- **Signing in:** the court website sends a visitor over with a signed ticket (`/court-login`, `lib/ticket.ts`): good for a minute, once, and the session ends 12 hours after it. No login page and no accounts here; Sign out ends both websites.
- **The court's touch screen** (role `screen`) opens the replay and the live cameras of its own court and nothing else. `lib/screen-rules.ts` is the one list; `proxy.ts`, `mediaRefused` and the routes that save or draw ask it. Its pages have one large "Back to the game", and go there by themselves after 3 minutes without a touch. It saves at most a minute a clip, 30 an hour, and shows the clip's link as a QR code (`lib/qr.ts`, made here, no library).
- **Files instead of the database:** a clip is its folder with a `clip.json` written last (`lib/clip-files.ts`), the camera corrections are one JSON file. A failed save leaves nothing, a crash's rest goes at the next start, clips go by themselves after `CLIP_KEEP_DAYS`, and the oldest of them earlier when all together take more than `CLIP_KEEP_GB` (a quarter of the replay's folder; looked at after every save): without that limit a busy court's clips pushed the replay's videos out. A recorder that hangs is given up instead of holding the save for ever.
- **Share links** begin with `PUBLIC_URL`, else with the address in the browser, and then say that they open on the club's Wi-Fi only.
- **Outside the club one or two cameras at a time.** A picture seen outside goes out through the club's own internet line, and one camera is about 5 Mbit/s of it. The front has a second door for our server's link and says so on every request that came through it (`X-Padel-Entrance`, `lib/entrance.ts`). Such a visitor gets the court's two ends or the two chosen before: the server decides it (`?cams=`, then a cookie, `lib/chosen-cameras.ts`), so no page starts a third player. The chooser ("2 / 8", or a tap on a picture's name; `components/camera-choice.tsx`) shows a still of every camera, and the camera that stays plays on; a court with one camera has none. The clip page and the share page show two angles and load another when it is tapped; a saved clip still holds every camera. When the pictures have stood still for six seconds for want of data, one line says why and offers to keep one camera (`lib/stand-still.ts`, `components/slow-line.tsx`).
- **Logins that end before their 12 hours.** The court website writes down which accounts it deleted or changed and which tablets it removed (`COURT_ENDED_FILE`, `lib/ended.ts`); within two seconds they are signed out here too, on the pages, in the API and in a video that is playing. A login made after that works; a missing or broken file ends nobody.

**On our own server too, once it is deployed**
- Admins and staff can delete a clip, after a question. There was no way before.
- A session that does not say its role is a player's; it used to be staff's. Every session of the live site says its role.
- `<court>-cam3` to `-cam9` are security cameras like the two ends. **`infra/mediamtx.yml` changed: this deploy needs the `--force-recreate mediamtx` step of HANDOVER §7.** The courts page's lamps count all of them, Compare can choose among all, and more than six cameras at once share the replay page (at 1194x834 the old grid gave ten cameras tiles 2 px high; now 162).
- The replay's top bar stays one row on a tablet on its side in Russian and Azerbaijani too (from 1080 px; it needed 1326). There the tabs have words and no little pictures. English is as it was.
- `lib/marks.ts` can write on Windows while somebody reads the file (`lib/atomic.ts`, shared with `lib/overlay.ts`). `mediaAuthorized(req)` became `mediaRefused(req, camera)`: a video route now names the camera it is asked for.

**Node before 24.16 ends by itself on Windows.** The check for all this died now and then without a word, exit code 0xC0000409. A small debugger showed where: libuv asks Windows for its version with a record whose size it never fills in, on any new connection, and sometimes Windows then writes past its end. The site has it too: on this PC's Node 24.15 it ended in 58 of 80 starts within 2,000 new connections to the media server, on 24.19 in none of 40. The repair is in Node 24.16; Node 22 has none. The court computer's package needs a newer `node.exe`; the site names an old one in its log (`lib/node-version.ts`). Our server is Linux and not affected.

**Checked:** typecheck, lint and the build; `scripts/checks/club-mode-check.mjs` (new, 498 checks in two minutes, no camera or browser needed): 0 failed, on Node 24.15 (it runs a part again that Node ended) and on 24.19; `transport-check.ts` 8 of 8. With the switch off, 392 questions to this build and to the one before it: 380 answers the same, 4 login pages that differ only in the form's build number, and 8 times the manifest without one cache header (it is made at each request now, for the club's own name). `tablet-check.mjs` (24 of 24, eight tablets), `fullscreen-check.mjs`, `review-check.mjs` and `live-sync-check.mjs` on the build before, on this one and in club mode, with the same outcome; `review-check.mjs` looked for two names the page no longer has, that is repaired. In Chrome with looped test pictures through a real MediaMTX, ten cameras: 390x844, 834x1112, 1194x834, 1920x1080 and 1080x1920 in EN / RU / AZ. The same sizes and 360x800 and 844x390, as a visitor from outside with eight cameras: the chooser, the line about the slow internet (after 5 to 6 seconds on a clip, 5 to 7 on the live page, 22 to 27 in the replay, whose pictures have that much in store) and both clip pages. Thirty-two deliberate breaks of the new parts, one at a time: `club-mode-check.mjs` noticed 31, three of them only after it had been extended; the last one (the stills of the chooser are club mode's only) shows with real recordings, and was seen there. With the made package and the three real programs, started by the court website's own supervisor (`padel_analytics/tests/test_local_replay.py TestReal`), and the same as a whole in Chrome with the real court website: coming in from outside and in the club, an account removed and a password changed while somebody watches, a tablet removed, signing out on either website.

**Not tried:** a visitor over a club's real internet line, real security cameras, a real touch screen, tablet or phone, a phone reading the QR code from the screen (a program did), and the parts for our server with a real database.

---

## 2026-12-23 — The last opened court has a cookie name of its own (branch `ssd-recording`, NOT deployed)

`lib/last-court.ts`: `padel_last_court` instead of `padel_court`, which is the court website's session cookie: under `/court` the browser sent both and a paired tablet was signed out.

---

## 2026-12-23 — Handover: the server's real size

`HANDOVER.md` said 8 GB. Read on the server on 23 December: 4 cores, 16 GB, 208 GB of disk with 153 GB free. By its host's list it may move 16 TB a month, then it is slowed to 10 Mbit/s until the next month. What that means for more courts:
`padel_analytics/inout/OPTO_PRICE_LIST_2026-12-22.md`, section 6. No code changed.

---

## 2026-12-22 — A share link ends 30 days after the save (DEPLOYED 17:07, public 4454059)

A `/share/<token>` link worked for ever. Now `getClipByToken` (`lib/clips.ts`, `SHARE_DAYS`) answers nothing after 30 days, for the page and for the video files, as
the court website's player links already do. The clip stays for the staff; its page shows the end date beside the link, or says that the link has ended. Read-only
check against the real list: of 4 clips, 1 link still works and 3 end at the deploy. Nothing deletes old clips yet. `tsc` and eslint pass; not looked at in a browser.

---

## 2026-12-22 — Highlights in the shared menu (DEPLOYED 17:07, public 4454059)

The court website has a Highlights page (`padel_analytics/inout/COURT_WEB.md`, "Highlights"); the two sites keep one menu, so the item is here too. Deploy it
only after the court website has the page, or the item opens the court page instead. `tsc --noEmit` and eslint pass; not looked at in a browser yet.

---

## 2026-12-22 — UX swarm fixes: one menu, calmer look, clearer replay (DEPLOYED 06:50, public f6d5163)

From `padel_analytics/inout/ux_swarm_2026-12-22/REPORT.md`; record in its `fix_round/FIX_ROUND.md`.
- Header: the same items, words and order as the court website; three items plus More on phones; players get Live game,
  Results and Players; skip links; Sign out asks first.
- Courts is the control room: one status line, Replay / Live / last 10-30-60 s per court; courts with no camera are quiet
  cards; `/cameras` and `/replay` ask which court instead of redirecting; branded error pages.
- Replay: the camera that made the call is taken and tagged; the verdict no longer covers the landing spot; the skip
  buttons carry their unit; Frame and Timeline are labelled; an expired `?at=` says so.
- Look: the separate blue-grey palettes removed, decorative animations and glows removed, narrower Russian and Azerbaijani
  face, fewer spaced capitals.
- Checks: `tsc --noEmit`, eslint on the changed files, staged build, `tablet-check.mjs` 24 of 24, screenshots EN / RU / AZ.
  Not tried with real cameras.

---

## 2026-12-21 — The replay bar's picture strip shows while the video plays (not deployed)

The owner: the preview strip under the bar showed only when the video was paused ("I need to see it when a video is playing too").
- `components/replay-console.tsx` gave the scrubber a film camera only when `!ui.playing` ("paused only, to give seeks and frame stepping
  priority"). Now it always does, plus `filmHold={ui.playing}`. `components/scrubber.tsx`: playing, the 30 s / 1 m window pages along with
  the playhead, so the strip on screen STAYS until the next window's pictures are in (preloaded at low priority, swapped in whole, or after
  1.5 s with what has come; 120 ms debounce instead of 380) instead of blanking at each page turn. A drag still hides it, the data-saver
  opt-out is kept, paused behaves as before. The pictures are the same small immutable keyframe JPEGs the server already makes.
- Checked in Chrome on the simulation: 129 samples over 14 s of playback (two page turns): the strip was never missing, 13 of 13 pictures
  loaded at every sample; the hover preview bubble works while playing ("PREVIEW -1.0 s"); paused unchanged; typecheck and lint clean.

## 2026-12-21 — The live page's "Replay last 10 s" opens the replay page (not deployed)

The owner, looking at the live page in the simulation: "when I click Replay last 10 s it should navigate me to the replay page". It used to
rewind the live tiles in place (a "REPLAY · -10 s" strip with Back to live); only the "Full replay" link opened the replay page.
- `components/live-grid.tsx`: **Replay last 10 s** and **-30 s** now call `replayBack(back)` = the existing `handOff(moving(), back, false)`: the
  replay page `back` s before the frame on screen (`?ago=` = the tile's latency + back, on the court clock), playing. The J key, the strip and
  the double-tap skips still rewind in place (and still hand off to the replay page when the picture cannot hold the moment).
- The two tooltips (they said "Back 10 seconds on these pictures (J)") reworded in EN / RU / AZ: "Open the replay page, 10 seconds back".
- Checked in Chrome on the simulation's VAR site: the click went to `/courts/court1?ago=13.089` (3.1 s of delay + 10), not paused; the replay
  clock advanced 3 s in 3 s with both pictures playing; -30 s went to `?ago=33.089`; typecheck and lint clean. **Not deployed:** the VPS has
  the previous version (build qJksf72Dn24rgRhkTAIfu); it needs an export and a deploy.

## 2026-12-21 — Deployed: the site in English, Russian and Azerbaijani, and the walk-through fixes (public 87b6cc6, build qJksf72Dn24rgRhkTAIfu)

On the owner's "push all changes and deploy". Exported to the public repository (50 files: lib/i18n, the language switch, the session
banner, the header's court memory; nothing deleted; the secret scan found placeholders only), on the server `git fetch` + `reset --hard
origin/main` + `up -d --build web` (99 s; infra unchanged, so MediaMTX was not touched). Checked: `/api/health` ok with 8 cameras listed, the
new build id, the login page in RU / AZ / EN from the server itself, the public address 200, no errors in the web log. Previous: 615ab4c.

## 2026-12-21 — A walk-through of the VAR site as a referee and a player: the header opens the right court, a banner when the sign-in ends (not deployed)

Both users (a referee on a tablet, a player on a phone) from the sign-in page to the last page, in the simulator's local
VAR copy (`padel_analytics/inout/VAR_WALKTHROUGH_2026-12-21.md`). Found and fixed:
- **Replay and Cameras in the header never opened a court.** `app/(dashboard)/layout.tsx` assumed one court ("the club
  today"); the club has four since 17 Dec, so both tabs went to the court list from every page, even from Court 1's own
  replay (Cameras -> list, not Court 1 live). Now: on a court page they open that court; elsewhere the court last opened
  (cookie `padel_court`, `lib/last-court.ts`; `components/nav-links.tsx` writes it and reads it again on every render, the
  layout reads it for the first paint); `/replay` and `/cameras` (the court website's menu uses them) do the same and take
  `?court=`; the court website writes the cookie from its tablet's VAR court (app.js `rememberVarCourt`). A first visit
  still gets the list. Tested in a clean browser: first visit -> list, then the last court from Clips, Accounts, the
  court website, a full load and a client-side tap.
- **The header on a phone or an upright tablet** gave the menu one and a half tabs: the language switch (three buttons,
  100 px) came with yesterday's translation. Below 1024 px it is one small button (globe + the language's letters, the
  system's own picker behind it); 640 px 3 tabs, 820 px 6 (was 1 and 5). A first version showed twice on tablets
  (`.btn`'s own `display` beats `sm:hidden`: a wrapper hides it; CLAUDE.md already warns that unlayered classes win).
- The menu strip fades at its right edge when more tabs wait behind a swipe (Cameras and Replay were two swipes away on
  a phone's Control room with nothing to say so).
- **A session that ends while the replay or the cameras are open** showed "Recorder unreachable: HTTP 401" / "reconnecting"
  for ever: the referee took the cameras for broken. `components/session-watch.tsx` (dashboard layout) asks
  `/api/auth/session` every 30 s and when the tablet wakes; when it is gone a banner says so with a Sign in button that
  comes back to the same page (tested on the live page, tablet and phone, in Russian); the replay's own message says
  the same. It also rolls the session on while somebody watches.
- The court website's links into the VAR part opened a new tab inside the one website; now the same tab (a tablet kept
  as an app got a stray window; Back returns to the point page: tested).
- Checks: `pnpm typecheck`, `pnpm lint`; `scripts/checks/tablet-check.mjs` OK on iPad Mini / Mini landscape / gen 7
  landscape / Galaxy Tab S4 and the full eight with one pre-existing 2 px (iPad Pro 11 landscape, console 2 px taller
  than its box, the deck itself fully visible); `responsive-audit.mjs` 18 profiles: 19 FAIL lines, every one of them also
  FAIL on the code as it was before the translation (built from `a45eb4a` in a scratch folder, same recordings): the
  iPhone SE control room and replay Stats tab, "Save" cut off on tall phones, landscape phones 8-21 px too tall with a
  mark. They are old (the phone deck keeps its second row behind a sideways scroll by design); not touched.
- Not deployed: needs the owner's OK (export to the public repo, then the server). Not testable here: saving a clip and
  the share page (they need the database), the court names ("Kortlar" for the third court of branch 2 is the club's own
  data in `config/courts.json`).

## 2026-12-21 — The VAR site in English, Russian and Azerbaijani (not deployed)

From a translation check of every page (`padel_analytics/inout/TRANSLATION_CHECK_2026-12-21.md`): this site had no
translation at all, and its sign-in page is the first thing every player passes. Built by a subagent from a brief,
then run in the simulator's local VAR copy in all three languages on a tablet and a phone (9 pages + sign-in: no script
error, no English left but data, nothing cut off after two fixes below).
- `lib/i18n/` (new): `dict/{shell,players,replay,live}.ts` (520 texts, one `{ en, ru, az }` each, `{name}` placeholders,
  English is the fallback), `translate.ts` (`translate`, `makeT`, `translateKnown` for the English messages other systems
  send, `camLabel` for the generic camera words of `config/courts.json`: "North end", "Court camera", "Pi 5 cam 1"),
  `server.ts` (`getLang`, `getT` from `cookies()` / Accept-Language), `client.tsx` (`I18nProvider`, `useT`, `useLang`),
  `store.ts` (the cookie and `localStorage`). `t("key")` is type-checked against the dictionary.
- The language is the cookie `padel_lang` (the court website writes the same cookie, so one choice applies to both:
  tested both ways), else the first of en / ru / az in Accept-Language (a Russian phone opens in Russian), else English.
  `components/lang-switch.tsx` (EN RU AZ) in the header, on the sign-in card and on the share page.
- Every page and component with text now reads the dictionary (login, header, courts, clips, accounts, not-found, share,
  replay console, live grid, review desk, save sheet, drawn panel, scoreboard, points strip, loader ...); the analytics
  card drawn on the video canvas too (`lib/overlay-draw.ts`). `components/ball-loader.tsx` split out of `brand.tsx`
  (client, its word follows the language). `CLAUDE.md`: a rule under "Invariants" (new text = a dictionary entry in all
  three; the two grammar rules).
- Fixed after the first run in the browser: the Stats tab of the replay console ("Статистика") ran off a phone's edge, now
  "Цифры" / "Rəqəmlər"; the camera labels came from the config in English, now `camLabel`; the header's "Games" tab is
  "История" / "Tarixçə" as on the court website's menu.
- Left on purpose: court names ("Court 1", "Kort 1": the club's own names), brand and technical words (VAR, IN, OUT,
  fps, 3D), the installed-app name in `app/manifest.ts`, `scripts/checks/*` (find buttons by English names; a browser with no
  cookie gets English). Fonts: the `.display` headings use Bebas Neue, which has no Cyrillic: Russian headings use the
  fallback font (looked right in Chrome here; look at the club's tablets).
- Checks: `pnpm typecheck`, `pnpm lint`. Not deployed: needs the owner's OK (export to the public repo, then the VPS).

## 2026-12-20 — Every header tab has its name; the home page starts a game (not deployed)

From a walk-through as a player (`padel_analytics/inout/PLAYER_WALKTHROUGH_2026-12-20.md`):
- `components/nav-links.tsx`: below 1280 px the tabs were bare icons (only the open one named). The name now sits
  under each icon, so the header keeps its height and the replay screen's layout is unchanged
  (`tablet-check.mjs` passes on iPad Mini both ways and iPad 7 landscape).
- `app/(dashboard)/courts/page.tsx`: the home page is the review room and offered no way to play. A "Start or follow
  a game" button goes to `/court/#/`.
Typecheck and lint pass. **Not exported or deployed**: waits for the owner's OK.

## 2026-12-19 (4) — Deployed: the score chip and the 3D of any moment (public `615ab4c` = padel-full `f3e6e07`)

On the owner's "commit, push, and deploy this":
- **Exported** as a normal commit on top of public `e862bf0`. No commits came from the Mac in between. The scan of the
  added lines found no secret and no address.
- **On the server:** `git fetch` + `reset --hard` and `up -d --build web` (59 s). MediaMTX was not recreated
  (`infra/` and `config/` unchanged), so the cameras kept recording.
- **Live:** `/api/version` `T12SC7gO_EHUkvS2PsO6z` (was `OcHP3_RB5fv15sZpmXLBZ`); `/api/health`, `/login` and the
  court part `/court/` answer 200.
- **The court computer's part:** the production court website was already on `f3e6e07`. The PC restarted at 19:49
  and its startup shortcut started the site again from the new code.

## 2026-12-19 (3) — The end of a 3D: load the next 30 s or close

The owner, after the first moment 3D on Kort 2: "after it finishes, ask to load more or close".

- **`review-desk.tsx` `CourtModel`:** where the video is against the 3D's span: inside, before, after while it still
  grows, or past its end.
  - Past its end: "End of this 3D." with **Load the next 30 s** (a moment's 3D from there) and **Close 3D**.
  - Still growing: "Loading more of this 3D…".
  - Before its start: **Make the 3D here** and Go to this moment / contact.
  - This replaces the old "Outside this flight" text.
- **A one-camera court:** a line at the top of the pane says the 3D shows the players only; the ball and its speed
  need a camera at each end.
- **`review-desk.css`:** the prompt's buttons (44 px, the primary one lime) and that line.
- **The court computer** now makes a moment's 3D 30 s long and the panel follows its growing (padel_analytics
  `inout/COMMIT_LOG.md` 2026-12-19 (6), `sync3d.js`).

**Checked** in the one-website simulation (Kort 2): 30 s of 3D by 20.4 s; past its end the prompt; "Load the next
30 s" on screen 2.8 s later; typecheck and lint clean.

## 2026-12-19 (2) — The 3D of any moment, no call needed

The owner, on Kort 2 with no in/out cameras yet: "I should be able to create the 3D version of it wherever I want."
The 3D was always made from the club cameras; a call only gave its time and the IN / OUT ring.

- **`review-desk.tsx`:** a `Moment` target beside a call.
  - `momentOf(court, wall, offset)` gives its time on the club camera's recording clock, to a tenth of a second. Its
    key ends in that time, as a call's does, so the pane's clock mapping (`sourceTime`) is unchanged.
  - `useCallReview` asks `/court/api/calls/3d` with `{court, at}` for a moment and `{game, key}` for a call.
  - The court computer's own reason is shown when it refuses a moment (a court not marked for 3D).
  - "Go to this moment" and "Outside this 3D" for a moment.
- **`replay-console.tsx`:**
  - the 3D tab with no call near the moment on screen makes the moment's 3D (before: it opened the calls list);
  - the Calls list starts with "3D of this moment";
  - the empty-list text no longer says a call and both end cameras are needed.
- **The court computer's side:** padel_analytics `inout/COMMIT_LOG.md` 2026-12-19 (5).

**Checked:**
- In the one-website simulation (Kort 2, 20 s back, paused): the 3D tab made the moment's 3D in 10.8 s (cold
  worker); one POST and the waiting GETs with `court=court3&at=…`; no page errors.
- `pnpm typecheck` and `pnpm lint` clean.

Not deployed: with the score chip, on the owner's OK.

## 2026-12-19 — The game's score on the live and replay pages (+1, Undo)

The owner: players start a game on the court computer and then mostly watch here (live, replay, the 3D of a call); they
must be able to change the score from these pages too, not only from the court computer's game page.

- **New `components/court-score.tsx` (+ `court-score.css`).**
  - A chip with the score (each team's games and points, the team colours) in the live page's top bar
    (`live-grid.tsx`, `.ls-status`) and first in the replay console's action row (`replay-console.tsx`,
    `.rd-actions`).
  - The action row stays on screen with the 3D pane open, so the score can be changed from the 3D too. The chip is
    first in the row so a phone shows it without scrolling the row.
  - Tapping it opens a sheet: the score large, "+1" per team, Undo, the last point, and "Game page" (`/court/#/live`).
    The sheet sits under the bar on a wide screen and rises from the bottom on a phone. Escape closes it.
  - After a +1: "Point to Reds · Games 1–0 · 30–0" with Undo.
- **Where the score comes from.** The court computer keeps it, under this site's `/court`: `GET` / `POST
  /court/api/score` and its live feed `/court/api/events`, the same routes its own game page and the watches use. The
  sign-in passes through the existing gate.
- **When the chip shows.** Only while that computer records a game whose `var_court` is this court (new in the court
  computer's answer, padel_analytics `inout/COMMIT_LOG.md` 2026-12-19 (3)).
  - No court computer (404 — the public clone, a local dev server), no rights (401 / 403), no game, or another court:
    nothing shows and nothing errors.
  - The court computer off (503): it looks again every minute.
  - A hidden tab closes the feed.
- **Tokens.** `--team-a` / `--team-b` in `globals.css` (the teams' watch colours, as the court computer draws them).
  - The team bars are spans: the console draws every `<i>` in its action row as a switch.
  - In the replay row the chip takes the row's own heights, which shrink on a phone on its side; at 40 px it made the
    landscape console 5 px taller.
- **Checked** in the one-website simulation (court3 = the simulated court; a game started):
  - +1 / Undo from the live page, the replay page and the replay with the 3D tab open (1180×820 and 390×844): the
    court computer's score followed each tap;
  - no chip on court2 (no game);
  - `pnpm typecheck` and `pnpm lint` clean.
- **Audits on court3,** with and without the chip (its score request answered 404):
  - `tablet-check.mjs`: every control ≥ 44 px on all 8 tablets. The same 3 landscape "fits the screen" failures with
    and without the chip.
  - `responsive-audit.mjs` (18 profiles, replay and live): 23 failures with and without. The only difference is that
    the chip is now listed among the controls the open save sheet already pushes off screen on the iPhone 15 Pro Max.

Not deployed: needs the owner's OK. The court computer's part is in padel_analytics (production court site restart
between games).

## 2026-12-17 (2) — Three more courts: court2, court3, court4

The owner: "i need all 3 courts in this center". Each has one security camera so far, under the names on its recorder:
`court2-north` = Kort 1, `court3-north` = Kort 2, `court4-north` = Kortlar. They are not Court 1 seen again: the
pictures were compared.

- `config/courts.json`: the three courts. `north` is only the path's name; the label is "Court camera" until the owner
  says which end it is.
- `infra/mediamtx.yml`: one rule accepts `court<2-99>-north` and `-south`, recorded like Court 1's, and a second relay
  waits instead of taking over. A new court now needs only its `courts.json` entry.

**Deployed** the same evening on the owner's OK (public `e862bf0` = padel-full `d901bd2`): web rebuilt (124 s) and
MediaMTX recreated; nothing was streaming. Live: `/api/health` ok and the new rule is in MediaMTX's path list. Tested
before on a scratch MediaMTX: the three courts publish and record, a second relay is refused, `court5` is refused.
**Streaming since 22:04** from the PC at that branch; one recording of each court checked (H.265, 2560x1440, 25 fps).

## 2026-12-17 — Checklist for a second court's security cameras

The owner is going to a second court to bring its security cameras onto this site, keeping the first court as it is.
`ops/remote/SECOND_COURT_VISIT.md` (private workspace, `padel_analytics/inout/`) repeats the method of 2026-09-04 as steps for a new place, and covers the case where
both courts share one recorder.

Checked today: the public relay files match the repo and the download line works; port 1935 answers from this PC; the
live server accepts only `court1-north`, `court1-south` and `court<N>-det-*`, so `court2-north` would be refused.
Adding court 2 (`infra/mediamtx.yml`, `config/courts.json`, a deploy) waits for the owner's OK. No code changed. The
steps have not been run at the second court.

## 2026-12-15 — Exported, nothing to deploy (public `aef9162` = padel-full `2cace2d`)

On the owner's "if you didn't push, commit and deploy, do it": the only change to `var-replay/` since the last
export (`4449acf` = padel-full `eb8892b`) was the record of that deploy (this log and HANDOVER.md). It was exported
as a normal commit on top of public `4449acf` (no commits from the Mac in between; the secret scan found nothing).
The server was not touched: no code changed, so there was nothing to rebuild. `/api/health` answers 200.

## 2026-12-14 — Deployed: the replay opening preload (public `4449acf` = padel-full `eb8892b`)

On the owner's "push and deploy": exported on top of public `8eed690` (no commits from the Mac in between; the secret
scan found only the `USER:PASS` placeholders already public), then on the server `git fetch` + `reset --hard` and
`up -d --build web` (95 s; MediaMTX not recreated: `infra/` unchanged, the club cameras never dropped). Live:
`/api/version` `QjpWxCMkQ5Px0SwpqoR-y` (was `eIubb7NaxNz-_NMH30UpO`), `/api/health` ok with both club cameras
recording, the court part `/court/` answering through the link with the court PC's newest 3D. What it carries: the
replay page's HTML preloads the leading camera's first segment (`lib/replay-opening.ts`, `lib/replay-preload.ts`;
entry 2026-12-13 below: a phone profile's first picture 1.27-1.35 s instead of 1.84-1.97 s) and the 13 Dec release's
documents. `pnpm typecheck` and `pnpm lint` clean before the export.

## Courtside releases of 2026-12-13

| Public revision | Player-facing change | Implementation |
|---|---|---|
| `521e0ba` | Live rewind and replay controls, camera pairs, elapsed time, 0.1× to 2× playback, 10× zoom, annotations, call review and game report links | Low-latency HLS on eligible connections, replay initialization hints, tracking on request and detector-only wall outlines |
| `6571c80` | A focused angle carries over from live video. Switching cameras keeps the selected time. Full-match drags preview the selection and pause on release. | Read the outgoing clock before changing focus. Reuse the existing scrub pipeline and overlap committed seeks when measured transfers allow it. |
| `8eed690` | The court animation and real processing stage remain visible while a requested 3D replay opens. Tracking alone uses a compact strip. Reduced motion uses a still image. | Reuse an in-progress job across Drawings and 3D. Load the renderer on demand alongside its adapter. Follow server stage changes when supported and retain polling for older versions. |

### Verification and limits

- In local Chromium, two recordings supplied six HLS camera slots. With
  110 ms added per segment response, three paused jumps reached the target
  on all six cameras in 314–319 ms before the seek changes and 179–201 ms
  across two runs afterwards. The first camera still took about 150 ms.
  A focused handoff requested two video segments in the test, compared with
  seven for the grid. At 14.4 Mbit/s with added latency, the grid retained
  leader-first loading. The first view took 469 ms and all six took 2.02 s.
- The camera-switch regression used a parked angle at 17 s and an active
  angle at 35 s. After the fix, switching and restoring the grid kept all
  six at 35 s. Dragging the elapsed bar also left every view paused at the
  selected time.
- Seven offline transport checks, TypeScript, scoped ESLint and the
  production build passed. Chromium checks covered seven layouts from
  320 × 568 to 1400 × 900, including phone landscape. A simulated job
  sequence and a recorded scene verified a single request when moving
  from Drawings to 3D, a delayed viewer download, reduced motion, the
  WebGL result, legacy polling and recovery from missing footage.
- These are controlled tests. The physical court, network, camera timing
  and browser can change the results. The 3D reconstruction is an estimate.
  The court service owns game records, player reports and analysis.

See the [player guide](README.md#review-a-point) and
[handover](HANDOVER.md) for the current controls and integration details.

---

## 2026-12-13 (Claude, evening) — The replay page's HTML brings the leading camera's first segment (not deployed)

After Codex's releases, the owner: optimise further where there is a new approach, without changing the UI. What was
left of opening the replay page, traced on the court PC's simulation (production build, four detector cameras,
tablet profile = CPU ×4, 50 Mbit/s, 20 ms): HTML 40 ms, scripts in 136 ms, hls.js's chunk asked at 563 ms (when the
page's code runs), playlist 751 → 800 ms, ~250 ms of setup, segment 1056 → 1166 ms, first picture 1282 ms. On the LAN
the whole opening is 179 ms: what remains is the device's processor and the round trips after it.

**Change** (YouTube's way: the player's data and the first media fetch start with the page, not after it):
- `lib/replay-opening.ts`: where the page opens and which camera leads (`openingFromQuery`, `openingMoment`,
  `openingLeader`, `shownIn`, `isHere`, `OPEN_LEAD_SEC`, `MAX_BACK_MS`) moved out of `replay-console.tsx` unchanged,
  so the server computes exactly what the page will; the console imports them (and re-exports the two it exported).
- `CameraIndex.openingSegment(ms)` (`lib/recordings.ts`): the segment hls.js asks for first at that moment -- dated as
  hls.js dates the playlist (PROGRAM-DATE-TIME at the first listed / each run / each file, else the previous date
  plus the listed duration), `CameraPlayer.timeAt(ms, snap)`, then the segment holding the position (hls.js's first
  load uses no tolerance: base-stream-controller `getFragmentAtPosition`).
- `lib/replay-preload.ts` + the court page: preload that segment and its init (`as: fetch`, like Codex's init hints).
  The leader only (the others wait for its segment anyway). Nothing for an iPhone before iOS 17.1 or `?engine=native`.
- Tried and dropped: preloading the playlist. It is `no-store`; Chrome downloaded the preloaded copy and then the
  player's own (2 requests on each of four openings).

**Verified:**
- The hint is the leader's first segment, downloaded once, from the preload, on the default opening, `?back=10`,
  `?ago=5&paused=1` and `?camera=court1-det-cam2` (CDP request log: one request each, initiator "parser").
- A/B on the simulation, `:3000` = HEAD, `:3001` = HEAD + this, alternating, fresh browser each run, first decoded
  frame / 4th camera (median): LAN 169 / 300 vs 180 / 280 ms (the same); tablet 1280 / 1658 vs 1161 / 1485 ms; phone
  (CPU ×4, 10 Mbit/s, 60 ms) 1897 / 3304 vs 1321 / 2858 ms, and again 5 + 5 runs: every run with it 1268-1345 ms,
  every run without 1838-1971 ms. The scripts arrive ~40 ms later on the phone profile (the segment shares the line).
- `transport-check.ts` 8/8 with a new test of `openingSegment` (inside, on a segment's end, 50 ms past it, in a gap,
  before the oldest, past the newest, a chunk whose own clock disagrees with the playlist's dates); the test fails
  when the dating is planted wrong (chunk clock instead of playlist dates). typecheck, eslint, production build.
- On the new build: review-check, fullscreen-check (`FULL_CAM="PC camera"`), live-sync-check (18-84 ms spread),
  media-auth-check all OK. tablet-check: 3 FAILED, identical on HEAD without this change -- landscape "replay fits
  the screen" on iPad Pro 11 (deck bottom 874/834, pictures 317 px), Galaxy Tab S4 (748/712, 199 px) and iPad Mini
  (764/768, 215 px), from the new UI; reported, not touched (the owner is reworking the UI). HANDOVER §10.

Not measured: a club camera leading (2 s H.265 segments, ~twice the bytes; the simulation's club cameras send
nothing). Not deployed: the owner's OK is needed for each deploy.

---

## 2026-12-13 — Courtside replay, lower live delay and on-demand drawings

The owner requested commit, push and deployment. This release includes the 12 Dec keyframe previews
(authenticated thumbnail route and ffmpeg in the web image). Players can seek by match time, compare
cameras, zoom to 10×, step, annotate, check the score and open a call in 3D. Plain replay and navigation
request neither overlays nor drawn clips. Drawing a full-court flight and viewing it in 3D reuse the same
calculation. The court PC serves the viewer under the court prefix.

The six-camera Chrome simulation measured 1.40–1.59 s behind the stream edge with parts, previously
2.96–3.04 s on whole segments. This excludes camera uplink delay. First-frame time can vary. HTTP/1,
data-saver and fallback paths keep whole segments. Transport tests, type check, ESLint, production build
and browser checks passed. Club cameras were offline during testing.

---

## 2026-12-12 — Previews while seeking, instant replay in place on the live page, keyframe thumbnails (Claude; committed in 8eb93a0, deployed with public 521e0ba)

Written after the fact (13 Dec): the work was committed by the owner's `img` commit 8eb93a0 and went to the server
with Codex's first 13 Dec release. The owner's request (11 Dec night): "when I click to watch the replays, it should
show me wherever I am ... like YouTube". What the big platforms do and what we lacked is in
`docs/replay-speed-2026-12-12/` (PLAN.md and three research notes): a picture at once from keyframe storyboards, rewind
inside the same player, work done at ingest and not on click.

- **Keyframe thumbnails** (`lib/thumbs.ts`, route `/api/replay/<camera>/thumb/<file>/<from>.jpg`, HANDOVER §4
  "Keyframe thumbnails"): one low-priority ffmpeg per camera every 5 s turns the new GOPs' keyframes into 400 px JPEGs
  (~8 ms CPU per detector keyframe, ~57 ms per club H.265 keyframe, ~14 KB each); `ffmpeg` added to the Docker image.
- **Previews, labelled and never judged**: a jump, a drag on the bar or a hover shows the keyframe thumbnail of that
  moment at once ("Preview −x.x s", removed when the real frame is on screen); three failures turn previews off for a
  camera for a minute.
- **Frame steps immediate**: the first press moves every camera (`followsNow`, `FOLLOW_EVERY_MS` 100).
- **Live page: −10 s / −30 s, a 35 s rewind strip, Pause, LIVE** in the same players (`live-rewind.ts`, back buffer
  35 s), and **Replay** opens the replay page paused on the frame you were watching (`?ago=<s>&paused=1`, resolved on
  the server's clock; `openExact` catches up to the exact frame).
- Stuck states fixed: 410 restarts take the epoch from the answer, "Tap to play" after a refused autoplay, leaving full
  screen no longer pauses, hidden cameras parked. hls.js pinned to 1.7.5.

Measured on the court PC's simulation (production builds, six cameras, LAN / tablet profile = CPU ×4, 50 Mbit/s,
20 ms):

| Action | 11 Dec build | 12 Dec build |
|---|---|---|
| Drag on the bar | no picture until release | 65–76 previews in 1.5 s, exact frame 64 ms (LAN) / 0.57 s (tablet) after release |
| Click on the bar | 0.04–0.31 s / 0.52–0.76 s | preview 38–84 / 93–129 ms, exact frame 146–243 ms / 0.52–0.73 s |
| Frame step | 0.36–0.41 s / 0.48–0.55 s | 32–47 / 67–91 ms |
| Instant replay from live | page change, 0.14–0.22 s / 0.55–0.85 s | in place, 0.42–0.48 s / 0.34–0.44 s (0 MB on the tablet) |
| Back to LIVE | page change | 29–40 / 81–95 ms |
| Opening the page (8 rounds A/B) | median 187 / 1159 ms | 168 / 1251 ms (same; thumbnails ruled out as a cause) |

Checks passed on the new build: review-check, tablet-check (8 profiles), fullscreen-check (`FULL_CAM="PC camera"`:
the simulation's club cameras send nothing), live-sync-check (6 ms at rest, 38 / 7 ms after the knocks),
media-auth-check (thumbnail route: 401 without a session, 200 immutable JPEG, 404 for a made-up one), typecheck, lint.

---

## 2026-12-11 (2) — Deployed: live and replay fast with six cameras (public 26eaed6 = padel-full f84e5ac)

The owner: "Push and deploy". padel-full pushed (`eb24a3f..f84e5ac`); exported on top of public `01853a7`, which held
exactly our 10 Dec export of `c6a84de` (no Mac commits; checked by re-exporting `c6a84de`: 0 differences); 51
files, secret scan clean (the two `mongodb+srv://USER:PASS@` lines are the published placeholders).

**Checked before** (read-only):
- Next's own matcher compilation against 40 paths: exactly the replay `index.m3u8`, `init/<key>` and
  `seg/<file>/<range>` and `/api/video/hls/<camera>/…` bypass `proxy.ts`. `/api/replay/state`, `/api/replay/offset`,
  every page and every other API stay under it, as do odd forms (`index.m3u8x`, extra segments, `//`, uppercase).
- Those four route files export GET only, each calling `mediaAuthorized` first.
- The server's `.env` has `AUTH_SECRET` (what `mediaAuthorized` reads) and no `LOCAL_LOGIN`.
- Every new import matches its tracked file name exactly (Linux is case-sensitive); `hls.js/light` is a package
  export.
- Caddy v2.6.2 `encode.go` line 284 compresses only a response without `Content-Encoding`, so the app's gzipped
  playlists pass through as they are; it never touches `ETag`.

**Deploy:** `git fetch && git reset --hard origin/main && … up -d --build web` (no MediaMTX change), 110 s. Build
`fjrO_xDW-YCUKTqQecW9O` → `VJ9XdWk9Fi9mw_y_gc5AR`. The image's `public/hls.worker.js` is there (118 KB,
"hls.js version 1.7.1": the Docker build ran `prebuild`). Logs clean (`[replay] index ready in 487 ms`, the warmer
running); web 2 % CPU, 71 MB.

**Checked after**, from outside, against the same list taken before the deploy:
- `/login` 200; `/courts…` 307 to `/login`; `/api/replay/state`, `/api/replay/offset`, `/api/live/cameras` and
  every media URL 401 without a session;
- forged, chunked-garbage and fake-JWE cookies on the media routes 401;
- `/court/` serves Court Control; `court.*` 200; `/api/court-gate` 404 from outside, as before.

Not seen with real video: no camera streamed to the server that day (`/api/health` 0 files per camera; the club
relay off). The first time the cameras stream, open live and replay on a tablet, signed in.

---

## 2026-12-11 — Live and replay fast with six cameras at full quality (not deployed)

The owner: live and replay "load very slow, like it's unbearable … make it 2, 5, 10 times faster … but in
normal quality, not just show 20 pixels". So nothing here lowers the picture: every camera is still its full
stream (club H.265 2560×1440 25 fps ~2.1 Mbit/s, detector copies H.264 1280×800 60 fps ~4 Mbit/s).

**Why it was slow (measured first, production builds, six cameras, Chrome throttled):**
- Replay opened each camera at its own newest moment − 30 s; the followers then chased the first one. Paused it
  fetched 4 s ahead, playing 10 s, on every camera: an open moved 12–56 MB to show ~5 MB of pictures. A detector
  segment was two GOPs (~0.95 MB) where one (~0.47 MB) shows the frame.
- After a jump the followers waited for the leader's PICTURE before loading: two downloads in a row.
- Live: three low-latency segments behind live (3 s detector, 6 s club), a sync that could only slow tiles down,
  and a jump 3 s back into video never downloaded: every stall pushed the grid back (10–13 s behind live,
  drifting; 26–27 of 120 camera-seconds stalled in 20 s on 20 Mbit/s). Low-latency parts: 5–6 requests a second
  per camera.
- Every media request went through `proxy.ts`, which decrypted, re-encrypted and re-sent the session cookie
  (~30 requests a second with six cameras); the replay index was refreshed only when asked (a `readdir` per
  camera inside the request); `/api/replay/state` took ~120 ms.
- hls.js's ESM build never started its worker (its ESM builds do not bundle it): six players transmuxed on the
  main thread, beside the console and the drawings.

**What changed**
- Replay, server (`lib/recordings.ts`, `instrumentation.ts`, the replay routes):
  - one GOP per segment (`SEGMENT_TARGET_SEC = 1`, half a frame of tolerance for timestamp jitter): ~0.5 MB;
  - the index kept warm every ~3 s (`keepIndexWarm`); a request answers at once with a fresh index; the server
    no longer waits for the first build to start;
  - the playlist body and its gzip cached per (epoch, first, next, ended); `reset()` makes callers wait for the
    rebuild;
  - `/api/replay/state` from `lib/replay-state.ts`, cameras in parallel (~20 ms), and rendered with the page
    (`initialState`) so the players start at hydration.
- Replay, page (`components/replay-console.tsx`, `lib/replay-player.ts`):
  - one opening moment for every camera; a jump phase where every camera loads only the target's segment
    (`AHEAD.first` 0.5 s) until all show it; followers released on the leader's `FRAG_LOADED`; a playing jump
    waits at most 1.5 s (`GATE_MS`) for the slowest;
  - fetch-ahead budgets: paused 1 s, the camera the clock follows 10 s, the others 4 s when more than two are
    shown; kept behind 30 / 20 s (was 60 s each: ~180 MB on an iPad);
  - with three or more cameras, steps, ±1 s and drags move the camera in focus at once and the others once the
    input settles (250 ms);
  - the tick publishes only what changed (no re-render every 100 ms); the scrubber reads its box once per drag.
- Live (`components/live-grid.tsx`):
  - whole segments (`lowLatencyMode: false`), one common delay (2.5 s, or a segment + 1 s: ~3 s with the club
    cameras), steering at 0.9–1.1× (speed-up only with 1 s buffered), jumps of 0.75 s or more inside downloaded
    video, forward jumps past 5 s, a stalled tile left out of the sync;
  - hidden tiles stay mounted but stop loading; shown again they wait for a playlist that lists their target
    (`resume`, ≤ 3 s); 30 s away = start afresh; retries after 0.5/1/2/4 s; a MediaMTX 404 restarts at once;
    the club tiles first, the detectors after them or 1 s; offsets from the page and `/api/live/cameras`.
- Media sign-in (`proxy.ts`, `lib/media-auth.ts`): the media GETs are out of the proxy's matcher; each route
  calls `mediaAuthorized` (both cookie names, chunked cookies, `next-auth/jwt` `decode`, the verdict kept ≤ 60 s
  and never past `exp`, at most 1000 kept, no Set-Cookie). The live route asks MediaMTX while it looks the camera
  up, gzips playlists, keeps the init an hour in the browser; a dead MediaMTX session → 404, unreachable → 502.
- Server caches: MediaMTX status and the detector paths stale-while-revalidate (1.5 s / 2 s fresh, one request in
  flight); `courts.json` stat'ed at most once a second; offsets cached 30 s and refreshed in the background
  (`knownOffsets`; the first read waits up to 3 s); overlay availability cached by folder mtime; marks with ETag /
  304; `lib/http.ts` `TextBody` keeps the gzip and compresses large bodies off the event loop.
- hls.js light build + its worker (`lib/hls-loader.ts`, `scripts/copy-hls-worker.mjs` in predev / prebuild,
  `public/hls.worker.js` git-ignored, eslint ignores it): 221 KB less minified script (~60 KB compressed),
  transmuxing off the main thread;
  the worker fetched once, checked (200, JavaScript, the same hls.js version) and kept as a blob: URL.
- Page shell: the header's links without the motion library (`components/nav-links.tsx`, a CSS pill,
  `prefetch={false}`), the fonts preload Latin only (latin-ext still loads when needed), the logo lazy, no
  `backdrop-filter` on the tiles, the review badge pulses by opacity, the drawn-replay panel polls only when open,
  the overlay canvas redraws only when its picture changes.
- `LOCAL_LOGIN=1` (with `MONGODB_URI` empty) lets `DEV_LOGIN_*` sign in to a production build (`auth.ts`
  `devLoginEnabled`, the same rule in `lib/court-assert.ts`): for test rigs and the court PC's simulation, never
  the VPS. `next.config.ts` `outputFileTracingExcludes` keeps `clips/` and `recordings/` out of the standalone
  trace on Linux (no effect on Windows: Next joins the globs with backslashes).

**Tried and taken back:** lining the live tiles up by EXT-X-PROGRAM-DATE-TIME. MediaMTX 1.20.1 does write it on
its live playlists (the old lesson said it did not), but it is not one clock across the cameras: the newest date
trailed now by 1.2–6.8 s, differently per camera; the tiles went 3.5–7 s apart ("Syncing 6.9 s"). Back to the
distance behind each tile's own live edge: 120–320 ms apart. CLAUDE.md lesson updated.

**Measured** (two production builds side by side on this PC, one scratch MediaMTX fed the club's real 4 Dec
footage with `-re -c copy`, ~20.5 Mbit/s for six cameras; Chrome, 820×1180, 90 ms round trip; two runs unless
said; the old build = padel-full 923fd51):

| | old | new (final build `DZVP-ouIXG9VsPGB5Z_2b`) |
|---|---|---|
| live 20 Mbit/s: first picture / all six | 2.1–2.7 s / 2.7–3.8 s | 1.5 s / 3.1 s |
| live 20 Mbit/s: stalled camera-seconds | 26–27 of 120 (20 s) | 0–1 of 360 (60 s) |
| live 20 Mbit/s: behind live | 10.3–13.0 s | 3.9–4.3 s |
| live 10 Mbit/s: first picture | 3.5–3.7 s | 2.1–2.2 s (earlier build of this work) |
| live LAN: all six / behind live | 0.75 s / 6.7 s | 0.98 s / 2.9–3.1 s (earlier build) |
| replay 20 Mbit/s: open, all six | 3.9 s, 12 MB / 18.2 s, 56 MB | 2.3 s, 7.5 MB / 2.4 s, 7.2 MB |
| replay 20 Mbit/s: −10 s paused | 2.9 s (0.45 s after a 56 MB open) | 1.5 s, 5.0–5.3 MB |
| replay 20 Mbit/s: jump 3 min back, paused | 2.2–3.2 s, 6.5–9.5 MB | 1.5–1.6 s, 4.2–5.0 MB |
| replay 20 Mbit/s: stalled camera-seconds, 15 s of play | 35, 13 of 90 | 7, 7 of 90 |
| replay 10 Mbit/s: open, all six | 2 of 6 after 43 MB (one run) | 4.1 s, 6.6 MB; 4.1 s; 9.7 s, 15 MB; 5 of 6 in 30 s |
| replay 10 Mbit/s: −10 s / jump, paused | 4.1 s / 5.7 s (one run) | 3.0–3.3 s / 2.8–2.9 s |
| replay LAN: open / −10 s / jump (one run) | 1.15 s, 33 MB / 0.48 s / 0.39 s, 16 MB | 0.90 s, 9.7 MB / 0.25 s / 0.24 s, 6.2 MB |
| `/api/replay/state` | ~120 ms | ~20 ms |

On 10 Mbit/s six full-quality cameras cannot play: each 0.5 MB segment takes ~2.4 s when six share the line, so
a follower trails by 1–5 s whatever the page does (a diagnostic showed no stuck player, only starved ones); the
two slow 10 Mbit/s opens are that. Paused, every camera shows the moment. HANDOVER §10 item 3 has the options
(detector copies at 30 fps / 2.5 Mbit/s: the same picture per frame, −37 % of the bytes, the ball to be checked
on the PC camera's copy first; tile renditions; the VPS's TCP settings; the club's line), each the owner's call.

**Checked on the final build:** `pnpm typecheck`, `pnpm lint`; `live-sync-check` (120–320 ms at rest, back in
line after 1 s and 3.5 s knocks), `fullscreen-check` ALL OK, `review-check` (Rock −1.95/+1.05 s, loop wraps,
save, no overflow), `tablet-check` ALL OK (8 profiles, 44 px), `media-auth-check` all OK. Before the final
build: a 3-reader audit, an implementation workflow, a review that found three important defects (a frame step
right after ±1 s landed ~60 frames off, a drawn replay reused when it no longer held the moment, a re-shown live
tile jumping past its old playlist) and their fixes, each with a model test (85 + 17 + 58 checks). Not run:
`replay-audit.mjs` (the rig's cameras have offsets its follower step does not expect: fails on both builds),
`drawings-live-check` (no drawings on this footage), Safari / an iPhone.

**Not deployed.** A `web` change only (HANDOVER §7 and §10).

---

## 2026-12-10 (2) — HANDOVER §4: the court PC no longer times the drawings by `readyTime` (docs only)

- Confirmed on MediaMTX 1.20.1 (the server's version) with the real uplink settings on the court PC: a stream's
  FIRST 15 s file is pinned to `readyTime` (~1.6-2 s after its first frame), every later file starts where its
  first frame arrived (+0.012 s after the frame left the court PC's camera pipe). The court PC's overlay uploader
  now uses `serverNow` alone (its clock skew, asked on one kept-open connection) + the network's one way + 12 ms;
  drawings and points had sat ~2 s late (8 Dec: 1.9-2.4 s). padel_analytics COMMIT_LOG 2026-12-10 (3).
- Nothing to change or deploy here: `/api/overlay/agent/stream` keeps returning `readyTime` (recorded by the PC
  for diagnosis). Left as it is: a detector stream's first 15 s file sits ~2 s late on the replay timeline (the
  next file then starts outside `JOIN_TOLERANCE_SEC`: a new run in `lib/recordings.ts`).

---

## 2026-12-10 — `DEV_ORIGINS`: the dev server from another address (a local VAR for the court PC's simulation)

- `next.config.ts` `allowedDevOrigins`, read from `DEV_ORIGINS` (comma-separated hosts).
  - Next 16's dev server refuses its dev-only pieces to any host but localhost. Opened as http://192.168.1.68:3000,
    the page never started: no players, no requests, the live tiles stuck at "Connecting".
  - Development only: a production build ignores it.
- Used by padel_analytics `court_web.rehearse --sim <run> --var`: this site and its media server on the court PC,
  fed the recorded game's four detector cameras (its COURT_WEB.md "With a local VAR site").
- Seen there, for the overlays: the media server declares a stream ready ~2 s after its first frame and pins
  only the first recording segment there. The court PC's uploader, which takes the ready time as the first
  frame's, put the calls ~2 s late; probably the live site too (padel_analytics COMMIT_LOG 2026-12-10 (2)).

**Checked:** typecheck and lint clean; the live page plays the four detector cameras from 192.168.1.68.

---

## 2026-12-09 — Deployed: accounts in one place (public 5d3f8c8 = padel-full 7cde7eb)

- Exported on top of b2e1be7 (no Mac commits); 14 files; secret scan clean.
- On the server:
  - `up -d --build web` only, 51 s. Build `fjrO_xDW-YCUKTqQecW9O`.
  - Then `docker exec -i infra-web-1 node --input-type=module - < scripts/accounts-indexes.mjs`: made
    `email_unique_when_set`, dropped `email_1`, made `name_ci`.
- Checked:
  - `/login` says "Email or name";
  - `/accounts` signed out → `/login`, `/api/accounts` signed out → 401;
  - the court part's secret still the same on both sides.

---

## 2026-12-09 — Accounts in one place: the Accounts page, sign-in by email or name, a limit on wrong tries

Step 6 of the one-website plan.

**What the server had:** three admin accounts (the owner's), two of them with the same name. The court PC has
one account of its own (`elchin`, admin: the owner's too) and its paired devices. So nothing was imported; that
is the owner's choice, asked in the hand-over. The court PC's own login stays for its club network.

- `lib/accounts.ts`, `/api/accounts` (GET, POST), `/api/accounts/<id>` (PATCH, DELETE), `/accounts` +
  `components/accounts-admin.tsx`:
  - admins only, the role read again from the database;
  - add (a name, an email if they have one, a password of 8+, a role), change a role, give a new password,
    remove;
  - never your own role or account, never the last admin;
  - changes only as JSON from this site.
- Sign in (`auth.ts`, the login page) with an email or a name.
  - A name signs in only when exactly one account has it; a used name (letter case ignored) is refused for a
    new or renamed account.
  - Five wrong tries per login (twenty per address) in five minutes → the page says to wait (`Throttled`,
    `?error=wait`).
- `UserDoc.email` optional; `scripts/accounts-indexes.mjs` (once, in the web container) makes the unique email
  index partial and adds `name_ci`.
- The header: an Accounts button for admins. Below 1536 px the email and the buttons' words hide, and the menu
  names show from 1180 px (they did from 1100, where Admin slid out of view once Accounts was added). The court
  part's bar changed the same way.

**Checked** (the dev server on a throwaway MongoDB in a scratch folder, never the server's: `.env.local` points at
the live database):
- the live shape seeded (an admin, two accounts with one name, the old unique email index); the index script
  made the new indexes, and a second run changed nothing;
- 25 checks ALL OK:
  - add two players without an email; a used name and a used email refused;
  - a player signs in by name, gets 403 and "only an admin" here;
  - the shared name does not sign in, its email does;
  - wait after five wrong tries;
  - roles, own-role and own-account refusals, a new password, removal, non-JSON refused;
  - no page errors.
- Without the index script, the second account without an email fails (seen when the test reseeded the old
  index): the script must run with the deploy.
- `responsive-audit.mjs` (login, Control room, Clips, not found): 72 checks, none with problems.
- `/accounts` on an iPhone 13, an iPad mini both ways and a desk: no sideways scroll, no control under 40 px.
- The bar at 390 to 1600 px: from 820 px every item in view.
- typecheck, lint.

---

## 2026-12-09 — Deployed: one menu, /replay and /cameras, the points strip's 3D (public b2e1be7 = padel-full 0a73c6c)

- Exported on top of 8806c25 (no Mac commits); 8 files; secret scan clean.
- On the server: `up -d --build web` only, 40 s. Build `Lb9G4Lel4_e5Dq5g6Eauz`.
- Checked: `/api/health`, `/login` 200; `/replay` signed out → `/login`; the court part's secret still the same
  on both sides.

---

## 2026-12-09 — The point on screen in 3D (the court part's point page)

Step 7 of the one-website plan.
- `components/points-strip.tsx`: a **3D** button for the point on screen opens the court part's point page
  `/court/#/game/<run>/point/<n>` in a new tab, so this replay keeps its place. That page shows the night
  analysis' 3D, or makes the 3D of the point's call there and then (about 20 s).
- `components/replay-console.tsx`: each point carries its game (`run`, from the marks).
- `app/globals.css`: `.console a.btn` joins the tablet rule (44 px); a link styled as a button was 36 px.

**Checked:**
- typecheck, lint;
- `points-check.mjs` ALL OK at 1440 × 900, on an iPad mini and at 390 × 844 (the strip now ends "3D Contact");
- the link is `/court/#/game/check_points/point/1`, it opens a new tab and the replay tab stays;
- `tablet-check.mjs` ALL OK on 8 tablets (8 FAILED before the CSS line: the new button was 59 × 36).

---

## 2026-12-09 — One menu for the VAR part and the court part (/court)

Step 5 of the one-website plan.
- `components/motion.tsx` `NavLinks`: Control room (was "Courts": the same `/courts` page, whose title already
  says Control room) · Courts (START / STOP) · Game · Cameras (was "Live") · Replay · Clips · Games · Admin
  (admins only, from the layout's session).
  - Courts, Game, Games and Admin are the court part's (`/court/#/…`): plain `<a>`, whole pages, no Next prefetch.
  - The same order and icons as the court pages' bar (padel_analytics `court_web/static/app.js` `siteMenu`).
  - Labels from 1100 px (the open page always); the bar scrolls sideways when it does not fit, and the open tab
    is scrolled into view.
- `app/(dashboard)/replay` and `cameras`: `/replay` and `/cameras` redirect to the one court's replay and live
  page (the list when there are several), for the court pages' menu, which does not know this site's court names.

**Checked:**
- typecheck, lint;
- `scripts/checks/responsive-audit.mjs` on Control room, Clips and not found (18 phones and iPads): 54 checks, none
  with problems (the notes are the menu's own sideways scroll);
- five sizes with the court part behind a stand-in Caddy: no sideways page scroll, every item lands where it should.

---

## 2026-12-09 — Deployed: the login gate for /court (public 8806c25 = padel-full 19dc323)

The owner: "yes … continue to other steps too".
- Exported on top of 4264077 (no Mac commits); 8 files; secret scan clean (the example files' `USER:PASS`
  placeholders and an empty `COURT_ASSERT_SECRET=` only).
- On the server:
  - `COURT_ASSERT_SECRET` added to `/root/padel-var/.env` by the court PC's `site_auth --setup` (never printed);
  - `git fetch` / `reset --hard`, `up -d --build web` only, 63 s. Build `onMiVX3FHjc81gftumWwr`.
- Checked:
  - `/api/health` ok, `/login` 200 with the new policy header;
  - `/api/court-gate` 404 from outside, 200 without an assertion inside for a signed-out caller;
  - the secret's hash the same on the court PC, in `.env` and in the running container.
- The host Caddy's /court then switched to the gate (the court PC's `link.py --site --gate`): a signed-out court
  page lands on `/login?callbackUrl=/court/`.

---

## 2026-12-09 — One website with the court PC's pages: the login gate for /court

The owner: "merge the sites, court and the VAR site" → one website: one address, one login, one menu (plan
steps 1–8, padel_analytics `inout/COMMIT_LOG.md` 2026-12-09). The court PC's site is already live at `/court/`
on this address (its step 2: the host Caddy, written from the court PC). This is step 3, the VAR side of one
login.

- `app/api/court-gate/route.ts` + `lib/court-assert.ts`: the host Caddy's question before a /court request.
  - It always answers 200: with `X-Padel-Assert` (v1.<payload>.<HMAC-SHA256>, two minutes) when someone is
    signed in, without it when not.
  - The user is read again from Mongo (cached a minute), so a deleted user or a new role counts within a minute.
  - No `COURT_ASSERT_SECRET` → no header (the court part keeps its own login).
- `proxy.ts`:
  - the gate is left out of the matcher, so a signed-out visitor gets 200, not 401;
  - a signed-in visitor on `/login?callbackUrl=/court/…` goes straight back there (`courtReturn`: /court paths
    of this site only);
  - `/logout` is public.
- `app/logout/route.ts`: a POST from this site signs out and lands on `/login` (303). The court part's "Log out"
  uses it, so logging out there ends this login too.
- `next.config.ts`: every page sends `Content-Security-Policy: frame-ancestors 'self'; base-uri 'self';
  object-src 'none'; form-action 'self'` and `nosniff`, since the two parts share one origin now. Scripts are not
  restricted (Next's inline scripts would need nonces).
- `infra/env.example`, HANDOVER §4 "Other flows" and §7 "Configuration": `COURT_ASSERT_SECRET`.

**Checked:**
- typecheck and lint clean.
- The court PC's tests check this file's own `signAssertion` (run by node) against its checker.
- On this PC, end to end with the dev server: the court test site behind a stand-in for the host Caddy with the
  gate, the same throwaway secret on both sides.
  - A court page asked for while signed out → `/login?callbackUrl=/court/` → signed in with the dev login → back
    on that very court page as "Dev user", admin.
  - The VAR part with the same login, its new policy header.
  - "Log out" in the court part → `/login`; both parts signed out after.
  - No failed request, no script error.

---

## 2026-12-08 — Deployed: the replay opens at a moment (public 4264077 = padel-full d0b254a)

The owner: "push and deploy".
- Exported on top of 5061cae (no Mac commits); 3 files.
- On the server: `git fetch` / `reset --hard`, `up -d --build web` only, 68 s. Build `Verhhl96vb_oVKKYVHYHG`,
  health ok.

---

## 2026-12-08 — The replay opens at a moment: `?at=<epoch ms>`

For the court website's new point page ("VAR replay at this moment ↗", padel_analytics `inout/COURT_WEB.md`
"A page for each point").

`/courts/<court>?at=<ms>` starts the replay at that moment of the court clock, playing, with the "Replay" banner
and the time. It is set before the players start (`lastWall`), so they open there.

The moment must be within the last 6 hours (the server keeps 4); anything else is ignored and the page opens as
before. A development build accepts any moment, for the old test recordings.

**Checked:** typecheck and lint clean. On the dev site over the 3 Sep recordings, a moment 40 % into them opened
the replay there (the clock 1.5 s past it, playing).

**Not deployed.**

---

## 2026-12-08 — Deployed: the 120 fps view and the calls and points on the replay (public 5061cae = padel-full 854e90e)

The owner: "push and deploy".
- padel-full main pushed (3248718..854e90e).
- Exported to the public repo as 5061cae, on top of 35a2f46. There were no Mac commits; only the 19 changed files
  went in; the secret scan found only the examples' placeholders.
- On the server: `git fetch` / `reset --hard`, then `up -d --build web` only (no MediaMTX change), 54 s. Build
  `SCxLjH1_hCeFXOHH8ms8d`, `/api/health` ok.
- The new routes answer 401 from outside without a login or token, as they should.
- The court PC's website was restarted at 09:33 (no game running), so its agents now answer the 120 fps requests
  and send each game's marks.

---

## 2026-12-08 — The court PC's calls and points on the replay: marks on the bar, a points strip, Contact, the verdict

The owner: "yes start with 1 and 2". This is 2 of the PADLAB list (`padel_analytics/inout/competitors/PADLAB_FEATURES.md`):
their referee replay steps from point to point and ends on a verdict ("OUT -- fence first, then the floor"). Ours
now does the same with the in/out system's own calls.

**New:**
- **`lib/marks.ts`:**
  - the court PC's line calls and points of each game, normalised (known fields, cameras of this court only, at
    most 6000 marks);
  - stored per game as `CLIPS_DIR/overlay/_marks/<court>/<run>.json`, replaced on each upload, kept 24 h;
  - each mark timed on the recording clock of the camera it names.
- **`PUT /api/overlay/agent/marks/<court>/<run>`:** the PC's upload, with the agent token (public under
  `/api/overlay/agent/` in proxy.ts).
- **`GET /api/overlay/marks?court=`:** for the console, with a session.
- **`components/points-strip.tsx`:** the points strip and its rules.
  - **‹‹ / ›› previous / next point (P / N):** a point plays from 4 s before the contact that decided it. A tapped
    point plays from before its last call. "Previous" restarts the point on screen once 1.5 s in.
  - **The middle button:** the point on screen ("#3 Reds · OUT glass first N · 30-15"), or the verdict of the call
    on screen.
  - **Contact (C):** stops on the frame of the point's deciding call, else the nearest call.
- **The console:**
  - it reads the marks every 10 s;
  - each mark goes on the court clock with its camera's Align offset (a draft included);
  - the bar shows a green / red tick per call and a lime pin per point (`Scrubber` `events`);
  - **the verdict card:** paused at a contact, a card over the pictures reads "In/out system · OUT · glass
    first · N · both cameras agree" (or "<camera> decided", "fixed by the players"). It goes while playing.
    A 1-second banner was tried first: too short for a verdict;
  - the key help line names P / N / C.
- **A phone on its side, or a small phone upright (under 640 px tall),** has room for one strip: the points strip
  hides there while the incident strip shows (both pushed the deck up to 34 px off the screen in
  `responsive-audit`). The marks and the keys stay.

**The court PC's side** (padel_analytics `court_web/overlay_agent.py`, the same date): it sends the list whenever
the decisions, the fixes, the score's taps or a camera's offset change. A 90-minute game is ~600 marks, ~15 kB
gzipped. A real game of 4 Dec gives 20 marks (16 calls, 4 points), each point on its deciding camera's clock,
4 kB.

**Checked:**
- `pnpm typecheck`, `pnpm lint` clean.
- **`scripts/checks/points-check.mjs` (new):** the dev site over the 3 Sep test recordings, a made-up game of 10
  points sent as the PC sends it. ALL OK at 1440×900, 1180×820, 820×1180, 390×844 and on the iPad mini:
  - the marks are accepted, a wrong token gets 401;
  - 10 pins and 20 ticks on the bar;
  - next point lands 2.4 s into point 1 (from 4 s before its contact) and plays;
  - Contact stops on the call's frame (0 ms off), paused, with the verdict in the strip and on the card;
  - N N → point 3, P → point 2, C → its contact (0 ms off), with its side;
  - a fixed call says so, and the card goes when playing;
  - no sideways scroll, no page errors.
- **`tablet-check.mjs`:** ALL OK, with the points strip on screen.
- **`responsive-audit.mjs`, with the made-up game's marks on screen:**
  - the first run failed 8 cases: phones on their side with an incident marked, 2–29 px too tall with two
    strips;
  - after hiding the strip there, the original iPhone SE upright still failed (34 px);
  - after hiding it under 640 px tall as well: the replay page, 54 checks, 0 problems. Without marks every
    case passed before the change, as it does now.

**Not deployed.** It needs the site deployed (no MediaMTX change) and the court website restarted on the court PC
(between games). An older court PC sends no marks: no strip, as before.

---

## 2026-12-07 — The 120 fps view: a maximized detector camera shows the court PC's own recording, every frame

The owner, on a maximized detector camera at 0.25× (screenshot of `Detector · PC camera`): "we need to add there
to see the 120fps version of it too when we click to make one camera bigger ... so we can see more clear".

**Why it was soft:** the site records a detector camera as the court PC uplinks it. The court "col" sends 25 fps,
960 px, 1000 kb/s (the 4 Dec evening: the full rate cost the PC too much CPU and the club's upload). So at 0.25×
the picture changes about 6 times a second, and it is soft. The court PC keeps every frame: `raw.mkv`, 120 fps,
1280×800.

**What it does now:**
- **When it starts.** A detector camera is maximized and the replay is paused or slowed down.
- **Asking.** The page asks the court PC for the seconds around the moment on screen (`POST /api/hifps`,
  2.5 s before to 5.5 s after).
- **Cutting.** The court PC cuts them from its own recording: every frame, full size, nothing drawn. It sends
  them in 2-second pieces, the one holding the moment first.
- **Showing.** The page plays them over the camera's picture, on the console's clock.
- **The controls.** Every control keeps working: play / pause, 1× 0.5× 0.25× 0.1×, ← → step 1/120 s, the bar,
  Mark, Rock.
- **Running out.** Outside the seconds it has, the plain picture shows. Slow play nearing their end asks for the
  next seconds 2 s ahead.
- **The pill** under the camera's name says what it is doing and turns the view off and on (kept per browser).
  It reads "120 fps", "120 fps…" with "Getting 120 fps from the court computer…", or "120 fps unavailable"
  with why. The camera's label gains "· 120 fps" while it shows.

**How** (HANDOVER §4 "The 120 fps view"):
- **`lib/drawn.ts`** has a second kind of request, `plain`:
  - one detector camera, times on its own recording clock (before Align), like the overlays;
  - `at` is the moment asked for;
  - a newer moment of the same camera supersedes an unfinished request: its chunks get 410 and the PC stops;
  - its own queue, `GET /api/drawn/agent/next?kind=plain`. An agent that does not ask for it never gets these
    requests, so an older court PC is unaffected.
- **`components/hifps-layer.tsx`** sits inside the tile's ZoomPan, so pinch zoom works on the sharp picture.
  - It has one muted `<video>` per piece.
  - Every animation frame it takes the camera player's `wallNow` and finds the piece that holds it.
  - Paused, it seeks that piece to the frame. Playing, its `playbackRate` = the console's rate × (video length /
    real span), re-seeked when it is 80 ms off.
  - A piece's `start` / `end` are its first frame and the end of its last, so a camera under 120 fps (a Pi in dim
    light) plays at true speed.
  - `CameraPlayer.hifpsWall` makes the Drawings follow the sharp frame.
  - The console's `fpsOf` gives the camera's real rate while the view shows, so the frame step is 1/120 s.
- **The court PC** (padel_analytics, its own log entry):
  - `court_web/drawn_agent.py` has a second worker for these requests. It uses the overlays' measured offset
    (`<run>/overlay_delay.json`) to put the site's moment on the PC's clock.
  - `drawn_replay.py plain` cuts the pieces: x264 CRF 22, a keyframe every 0.2 s, no B-frames, below-normal
    priority, under 60 % CPU.

**Checked:**
- `pnpm typecheck` and `pnpm lint` clean.
- **End to end on this PC, with nothing sent to the server:**
  - A scratch MediaMTX received 170 s of the owner's game of 7 Dec (`raw.mkv` from 10 min in, sent as the real
    uplink sends it: 25 fps, 960 px, 1000 kb/s) as `court1-det-local`.
  - The dev site ran over that recording.
  - The court PC's real agent was pointed at the dev site (DRAWN_AGENT_TOKEN), over a copy of that game whose
    offset was set from MediaMTX's readyTime.
- **`scripts/checks/hifps-check.mjs` (new): ALL OK, 12 checks, at 1440×900, 390×844 and as an iPad mini.**
  - The first 120 fps picture came 4–6 s after pausing.
  - It is 1280×800, on the console's moment (0.0–0.5 ms).
  - 12 frame steps moved the clock 95–104 ms and the sharp picture with it.
  - The pill turned it off and on.
  - At 0.25× the sharp picture stayed within 4–6 ms of the console, and 4 s moved the clock 990–998 ms.
  - No page errors.
- Screenshots of one moment with the view on and off: the same framing, the 120 fps one visibly sharper (the
  curtain folds, the mat's weave).
- On an iPad mini the pill is 44 px (the tablet rule); on a phone it sits under the label, clear of the picture.

**An older court PC:** its agent takes no 120 fps requests. After 20 s the pill says "120 fps: the court
computer did not answer (its Court Control website may need a restart)", and the plain picture stays. Checked
with the dev site and a stand-in agent that polls only the drawn-replay queue: "120 fps…" at 2 s, that message at
20 s.

**Not deployed.** It needs the site deployed and the court PC's website restarted (between games).

---

## 2026-12-07 — Tablets, the referees' screen: 44 px everywhere, a two-row control deck, a bigger clock

The owner: "The users will use it in tablets ... the referees will use it in the tablets mostly. So make it look
best in the tablets."

**Measured first** (headless Chrome as six tablets: iPad mini, iPad Pro 11, Galaxy Tab S4, either way up):
- **Small controls.** On every tablet the whole top strip was 32 px tall with 12 px text (`!min-h-8 !text-xs`,
  sized for phones), the timeline zoom chips 32 px, the full-screen buttons 36 px, and the frame-step, speed and
  timeline keys 41 px wide.
- **A ragged control bar.** Upright, it broke into three ragged rows filling half the width. On its side
  (1194 px) it missed one row by ~30 px, and the speeds and Save hung alone on a second row.

**Changed** (`app/globals.css` "Tablets", `components/replay-console.tsx`):
- **What counts as a tablet:** a touch screen at least 640 px wide and 600 px tall (not a phone on its side, not
  a desk with a mouse).
- **Every control on replay and live is 44 px or more**, with 15 px text in the strips. The rule sits in
  `@layer base`, where an `!important` outranks the utilities layer's `!min-h-8` / `!text-xs`.
- **The control deck is two full rows, the same upright and on its side,** so a referee's hand learns one layout:
  - row 1, moving in time: −10 · −1s · frame back · Play · frame forward · +1s · +10 · 1× 0.5× 0.25× 0.1×;
  - row 2, deciding: ⟲10s ⟲30s ⟲60s · Live · Mark · timeline · Save.
  
  The keys are 52 px tall and share their row. Play is the widest, the timeline switch keeps its own size, and
  Save takes the rest. The groups carry class names (`control-deck`, `cg-transport`, `cg-speeds`, `cg-replay`,
  `cg-tools`); on phones and desks nothing changes. The first try used `.controls-row`, which the incident strip
  also carries, and split that strip in two. Hence `.control-deck`.
- **The clock** is 1.3 rem, readable at arm's length.
- **A tablet on its side under 820 px tall** (a Galaxy Tab is 712): the pictures' floor drops from 38 to 28dvh
  and the keys to 48 px, so both deck rows stay on screen with the drawings note and an incident strip open.
  Before this the second row fell below the screen.

**Checked:**
- `scripts/checks/tablet-check.mjs` (new) passed: ALL OK, 24 checks on eight tablet profiles (iPad mini,
  iPad 7th gen, iPad Pro 11, Galaxy Tab S4, either way up). Every control on replay and live is at least
  44 × 44 px, and the replay console fits with an incident marked.
- `fullscreen-check.mjs` and `drawings-live-check.mjs` (now also `DEVICE=` a Playwright device) passed: ALL OK
  as iPad mini, iPad Pro 11 landscape, Galaxy Tab S4 landscape, 1440 × 900 and 390 × 844.
- `responsive-audit.mjs` on replay and live passed: 72 checks, 0 with problems.
- `pnpm typecheck` and `pnpm lint` are clean.
- The screenshots were looked at.

**Deployed** the same day on the owner's OK: public 35a2f46 (on top of 3363088, no Mac commits; the 8 files of this change; secret scan clean), `up -d --build web` (52 s, MediaMTX untouched); the new build answers `/api/version`, `/api/health` ok, login page 200.

---

## 2026-12-07 — Replay and live: where the drawings are, a live page like the replay, small fixes

The owner: improve the replay and live pages so people find their way and use them more professionally; and
"where should they click to see the drawn version ... there was a drone icon button in the right top, but when
I clicked, nothing happened."

**Why nothing happened.** The drawing buttons were icons alone under 1024 px (the "drone" is `VectorSquare`).
Switching them on draws only what the court PC sent for the moment on screen. The high-speed cameras' drawings
cover the game minutes only (the wall and box always), and their Analytics is just a "last call" card, empty
before the first call. Away from the game, or on the club cameras, or with Analytics alone, the click changed
nothing visible and nothing said why.

**Replay page** (`components/replay-console.tsx`):
- **Named buttons.** **Drawings**, **Analytics** and **Drawn video** (renamed from "Drawn"; tooltips say
  the difference) are one named group: the end of the strip from 640 px, a row of their own on a phone.
- **A line that says why nothing is drawn**, with the one tap that fixes it:
  - none of the cameras with drawings on screen → **Show the high-speed cameras**;
  - away from the drawn stretches → where they are and **Go to hh:mm:ss**;
  - Analytics alone on the high-speed cameras → **Turn on Drawings**;
  - nothing sent yet → it says so.
  
  It can be closed (×).
- **Full screen focuses the camera.** The hidden cameras stop downloading (the bandwidth goes to the picture
  being judged), and leaving puts the earlier view back. **‹ ›** next to the name, or **,** and **.**, switch
  cameras without leaving. **F** opens and closes full screen, as does **Esc**.
- **Incidents are kept in the browser per court.** A reload, or coming back from the live page, keeps a
  judge's marks.

**Live page** (`components/live-grid.tsx`):
- **Camera choice like the replay page:** All / VAR / High-speed / one camera. Hidden cameras are not loaded
  at all.
- **Full screen per camera:** ⤢ or F, with ‹ › or , . for the other cameras, and the instant-replay buttons
  kept.
- **The badge says what really comes in:** **Live**, **Live · 2/3**, or **No signal**. It used to say Live
  with every camera down.

**Phones** (from `scripts/checks/responsive-audit.mjs`, which found 11 problems in 72 checks with the
detector cameras in the buffer; most were not new):
- **Align moves off phones** (a staff setup step): off under 400 px and on a phone on its side. On the
  iPhone SE3 and Galaxy S8 the camera row ran off the screen and cut it.
- **On a phone on its side** the drawing buttons are icons (names kept for screen readers and as tooltips),
  Drawn video steps aside, and the camera menu is narrower: one strip row fewer (the pictures 159 px tall
  instead of 110 on the iPhone SE3).
- **On a 320 px phone** the VAR / Detector buttons step aside (the camera menu has every camera), and the
  camera menu and the two drawing icons share the second row.

**Both pages:**
- A tile is a size container (`.tile` in `app/globals.css`). On a tile under 420 px the − / + zoom buttons
  step aside; they covered the camera's name. Pinch, Ctrl + scroll and double-click still zoom, and the reset
  chip shows while zoomed. The fps part of a name steps aside too, and long names end in "…".

**Server:**
- `lib/overlay.ts` `availability`: each camera's `kind` and `spans`, the moments with something drawn
  (ball, people, events, card; joined under 90 s apart). Each stored minute is read once per file change.
- `OVERLAY_KEEP_HOURS`, for browser checks on older footage only; the default stays 24 h.
- `lib/courts.ts`: a detector folder counts only with a recording in it. An empty `court1-det-local1`, left
  by a test court, had listed a "local1" camera on the courts page for days.

**Checked:** `pnpm typecheck` and `pnpm lint` are clean. On the dev site over the 4 Dec footage copy
(`D:\padel_data\var_2026-12-04`), with that evening's drawings copied from the server and moved 30 min
earlier onto recorded footage (test only), plus a scratch MediaMTX publishing two looped cameras:
- `scripts/checks/drawings-live-check.mjs` (new) passed: ALL OK at 1440 × 900, 390 × 844 and 844 × 390.
- `responsive-audit.mjs` on replay and live, all 18 phone and iPad profiles: 72 checks, 0 with problems
  (11 before the phone changes above). Its live pages wait for the network to go quiet, which never happens
  with cameras streaming: run it with no stream publishing.

**Deployed** the same day on the owner's OK: public 3363088 (on top of d4f15d6, no Mac commits; the 11 files of this change; secret scan clean), on the server `git fetch && reset --hard` + `up -d --build web` (44 s, MediaMTX untouched); `/api/version` answers with the new build, `/api/health` ok, login page 200.
- `fullscreen-check.mjs` passed: ALL OK at 1440 × 900, 390 × 844 and 844 × 390.
- The screenshots were looked at: the named group, the line and its Go to, the drawings on all four
  high-speed cameras, small tiles with their names clear, live full screen with ‹ ›.

---

## 2026-12-07 — A maximized camera keeps every replay control

The owner: on the replay page, a camera made big (the ⤢ button) had only frame back / play / frame forward;
"all of our functions ... we should have when I make one camera bigger ... so me and the judges easily can
navigate when they are trying to look at the one exact ball".

**Changed** (`components/replay-console.tsx`):
- **What goes full screen:** the whole console (`consoleRef`), not the tile. It shows only the maximized
  camera (`fullShown`: the other tiles `hidden`, the grid 1 × 1) with the incident strip, the timeline and the
  full control bar below it: −10 / −1s / frame / Play / +1s / +10, 10s / 30s / 60s, Live, Mark, the speeds and
  Save.
- **Where the browser has no element full screen** (an iPhone): the console is `fixed inset-0` over the page
  instead.
- **Removed:** the three-button pill that sat on the full-screen tile.
- **Short screens** (a phone on its side): the top strip is hidden while maximized, so the picture gets the
  room (247 instead of 202 px tall on 844 × 390).
- **Leaving:** Esc, the system gesture or ⤡ leave as before.

**Checked:** `scripts/checks/fullscreen-check.mjs` (new), on the dev server over the 4 Dec VAR footage copied
to `D:\padel_data\var_2026-12-04` (north + four detector cameras). It maximizes the first camera, checks one
tile shown and every control inside the screen, −10 moves the clock exactly −10.00 s and 0.25× is pressed, then
leaves and finds the 6 tiles again. The run passed (ALL OK) at 1440 × 900, 1180 × 820, 390 × 844 and 844 × 390,
and the screenshots were looked at. `pnpm typecheck` and `pnpm lint` are clean.

**Deployed** the same day on the owner's OK: exported as public d4f15d6 (on top of 9fcfcdc, no Mac commits; only these 3 files changed; secret scan clean), on the server `git fetch && reset --hard` + `up -d --build web` (111 s, MediaMTX untouched); `/api/version` answers with the new build, `/api/health` ok.

---

## 2026-12-04 — Deployed: the Drawings / Analytics overlays (public 9fcfcdc = padel-full ca0c7b3)

At the court on the first four-camera evening the owner found the **Drawn** replay showing nothing: it renders
video on the court PC, which pauses above 60 % CPU, and a four-camera game keeps the PC near 85 %; while it waits,
the PC does not poll, so the page said "the court computer is not connected". The overlays (shapes drawn by the
browser, nothing rendered on the PC) were exported on 3 Dec but never deployed. With the owner's OK (asked and
answered in the session): on the server `git fetch && git reset --hard origin/main` (4f69ee2 -> 9fcfcdc) and
`up -d --build web` only (68 s; MediaMTX untouched: its config did not change, recording went on). Checked:
`/api/health` ok, every camera's recordings listed; the court PC's overlay agent synced its offsets within a minute
(cam1 2411 ms, cam2 2415 ms, pi3cam1 1971 ms, "ready").

---

## 2026-12-03 — Drawings and Analytics over the replay: the court PC's shapes drawn in step with the picture

The owner: "When I am looking at the VAR replay of these two cameras, there
should be two buttons, show the drawings and show the analytics. When I
click, I should see the boxes drawn etc. If I click to disable, I should see
the plain video. Do the same for the high-speed cameras too: the wall, the
box, the ball drawings; click to disable, only the raw video."

**How.** Nothing is burned into the video. The court PC (padel_analytics,
the uploader is built there) sends time-stamped shapes per camera; the
replay page draws them on a canvas over each picture, for the frame on
screen. Switching is instant and the drawing follows play, scrub, frame
steps, zoom and full screen. HANDOVER §4 "Drawings and analytics over the
video" has the formats.

- **Upload** (Bearer token, the drawn replay's `agentAuthorized`; public in
  `proxy.ts`):
  - `PUT /api/overlay/agent/<camera>/static`: lines, wall / box / court
    polygons, size, `mapFlip`.
  - `PUT …/chunk/<minuteStartMs>`: one minute of people boxes, the ball,
    bounce / shot / call events and the analytics panel. The PC re-sends
    the minute as it grows; each PUT replaces it.
  - `GET /api/overlay/agent/stream?path=`: `serverNow` and MediaMTX's
    `readyTime` of the path, for the PC's estimate of its stream delay.
- **Checks on upload** (`lib/overlay.ts`):
  - the camera path must match the regex;
  - the body may be at most 4 MB as sent and 4 MB of JSON after gunzip;
  - the minute must fall within the last 24 h;
  - every field is type-checked, and a 400 names the first bad one;
  - unknown fields are dropped and arrays sorted by time.
- **Storage:** files under `CLIPS_DIR/overlay/<camera>/`, written through a
  temporary file. Chunks older than 24 h are deleted when a new one is
  written.
- **Reading:**
  - `GET /api/overlay/<camera>?from=&to=` (span ≤ 10 min) passes the
    stored files on gzipped, with an ETag (304 when unchanged);
  - `GET /api/overlay/available?court=` says which cameras have drawings.
- **Clock:** overlay times are on the camera's own recording clock. The
  page subtracts the camera's Align offset from the frame on screen
  (`frameTime` → `wallAt`) before it looks anything up. This is in
  CLAUDE.md as an invariant.
- **The page:**
  - The **Drawings** and **Analytics** buttons (`.seg`, `aria-pressed`)
    appear when any camera of the court has drawings. The page asks every
    10 s.
  - Both are off by default. The viewer's choice is kept in
    `localStorage` (`var.overlays`).
  - `components/overlay-canvas.tsx` puts two canvases on each tile:
    - The *Drawings* canvas sits inside the element ZoomPan transforms, so
      it zooms and pans with the picture, with constant line and label
      sizes. It shows the lines, the orange wall, the cyan BOX, people boxes
      by team with label chips, events of the last 2 s, and the ball last,
      over everything (trail 0.6 s; the dot is the frame's sample: the
      nearest when at most 20 ms after the frame, else the latest within
      0.15 s before it).
    - The *Analytics* canvas sits in the tile corner and does not zoom. It
      shows a court map with the players and the ball, and a card with the
      rally, shots, the last shot, distances and the score. Small tiles get
      a shorter card. On a detector camera it shows the last IN / OUT call
      instead.
  - requestAnimationFrame redraws only when the frame, size, zoom or data
    changed, and stops in a background tab.
  - Colours are new `--ov-*` tokens in `globals.css`.
- **`pnpm overlay-demo`** (`scripts/overlay-demo.ts`) uploads a made-up
  game for local testing. `WATCH=1` keeps sending the growing minute;
  `CAMERAS=court1-det-…` gives a detector camera's drawing.
- `.env.local` got a dev-only `DRAWN_AGENT_TOKEN`; `.env.example`
  documents it (empty = `PUBLISH_PASS`).

**Decisions that differ from the brief.**
- **Two canvases per tile, not one.** The analytics map and card stay in the
  tile corner instead of zooming off screen with the picture.
- **`mapFlip` turns the map round instead of only flipping y.** With a y
  flip alone, one of the two facing cameras would always get a mirrored map.
  Court metres are taken as right-handed (x grows to the right looking from
  y 0 towards y 20).
- **The button names show from 1024 px; below that the buttons are icons**
  (the accessible names "Drawings" / "Analytics" stay). With names, the
  strip wrapped onto a second row and pushed the iPhone 13 on its side 25 px
  past the screen (responsive audit).
- **The 4 MB limit also applies after gunzip.**

**Verified on the dev PC.** The stack was a scratch MediaMTX recording into
a temp folder (the test footage was never touched), `pnpm sim`, `pnpm dev`
with `RECORDINGS_DIR` / `CLIPS_DIR` in the temp folder, and the demo
uploading. CPU stayed under 45 %.
- **Agent routes:**
  - a wrong token gets 401, and a bad camera, a missing size, a mismatched
    camera, a bad or old minute, a bad box or non-JSON get 400 with the
    field named;
  - a 5 MB body gets 413, and so does a gzip of 5 MB in 5 KB;
  - the readers without a session get 401.
- **Readers with a session:**
  - one minute returns the static layer and one chunk (750 box samples,
    1 200 ball, 66 events, 120 panels);
  - If-None-Match returns 304;
  - a span over 10 min gets 400, and an unknown camera 404.
- **Uploaded sizes:** about 200 KB of JSON per camera-minute, 50 KB
  gzipped.
- **Headless Chrome at 390×844, 844×390, 820×1180 and 1180×820, 48 checks
  OK:**
  - both buttons are off by default and nothing is drawn;
  - no sideways scroll, and the console never taller than the screen, with
    either layer on;
  - paused, each canvas draws exactly the camera-clock moment of its own
    frame (`data-t` = `wallAt(frameTime) − offsetMs`), and the canvas pixel
    at that moment's ball sample is the ball's yellow;
  - after three frame steps back, the drawings moved −120 ms with the frame
    on both cameras, and the ball dot is at the new sample;
  - after J (−10 s), the drawings jumped back with the picture;
  - zoomed 2.3×, the drawing scales with the picture;
  - after a reload, the switches are remembered;
  - no page errors.
- **Detector camera** (`court1-det-demo` by stream copy): wall, box, ball
  trail, shot chip and the last-call card, also in full screen.
- **`responsive-audit.mjs`, replay page, 18 devices:** 54 checks, 0
  problems after the icon change (the first run found the wrapping row
  above).
- **`replay-audit.mjs`** (`BACK_HOURS=0.08` on the short scratch buffer):
  - The first run failed the follower check once (an 80 ms gap after a
    jump). A rerun passed every check.
  - A copy with both layers switched on also passed every check: open
    2.5 s, jumps about 1 s, frame steps 93–165 ms, heap 59 MB against
    56 MB with both off.
- `pnpm typecheck` and `pnpm lint` are clean.

**With real footage and the real match analytics (same day).**

*First try, on re-made clips (misleading):* two 180 s clips were streamed
into a scratch MediaMTX with a shifted overlay. The ball samples looked
4.8 / 11.7 frames early. The cause was the clips: they were joined with
ffmpeg's concat demuxer, and each 16 s piece's container is longer than
the gap to the next, so the clips drifted 0.19 / 0.47 s by 30 s in.

*The real test:* the club recording files themselves (MediaMTX fMP4 from
the VAR server, 2 Dec 16:53–16:57 UTC, H.265 2560×1440) were copied into a
scratch `RECORDINGS_DIR`. The real overlay was pushed with no shift (204
files accepted). The page showed 2 Dec 20:53–20:57 Baku at the original
times.
- **File names vs mtxi:** each file's name equals its mtxi wall time
  (within 0.001 ms).
- **First frames:** the first video sample's DTS is 23–45 ms (north) and
  61–116 ms (south), with no composition offsets. The index dates a file's
  first frame at mtxi wall time + that DTS, which is name + PTS, the
  analytics' own convention.
- **How it was measured:** frames were captured from the page itself
  (rally 71, five flights, about 400 frames), and the moving yellow ball
  was matched to the samples.
  - **north:** the sample times equal the page's frame times (0 ms on 64
    frames, 1 ms on 11). The ball is at each sample in that very frame:
    lead 0 ms, IQR 0..0, 75 samples, within 1.9 px at 2560 wide.
  - **south:** the samples sit 15–17 ms after the frames (data lead
    −17 ms, −0.4 frame, 57 samples, within 4.2 px). This is the analytics'
    `camera_offset_s` (+10 ms) plus the south frame grid's phase.
  - **On screen:** the dot is on the ball in the same frame in 71 of 90
    north frames and 54 of 78 south frames. The rest are within ±3 frames
    at hits and bounces, where the ball hardly moves.
  - **Without the nearest-sample rule below**, the dot would lag south by
    one frame.
- **Lines, boxes and map:** court lines lie on the court lines, and the
  people boxes are on their players. The map shows the far team at the
  top, not mirrored. Shot chips show km/h.
- **Change to the page:** the ball dot takes the nearest sample when it is
  at most 20 ms after the frame (`BALL_AHEAD`), else the latest within
  0.15 s before it.

**Not verified:**
- the real court PC uploader (being built in padel_analytics);
- Safari, iPhone and iPad hardware;
- a production build;
- the server: not exported to the public repo, not deployed.

---

## 2026-12-02 — the club relay can no longer freeze: ffmpeg timeouts, and the check sees a frozen relay

**What happened.** The owner was at the club and the site had no North /
South.
- The club PC had been on since 2026-12-01 15:24 Baku. The relay streamed
  from 15:25, and the server's MediaMTX log shows both paths closing at
  **16:16:51 Baku** (a network drop at the club).
- Both ffmpeg processes never exited: no timeout on either side, so they
  sat on a dead connection for 28 h.
- `check.ps1` said "nothing wrong on this PC" because it saw two ffmpeg
  running, the NVR and port 1935 reachable, and no restarts.
- Fixed at 20:29 Baku with `Stop-Process -Name ffmpeg -Force`: the relay
  loop restarted both, and the server logged "is publishing" for north and
  south within seconds.

**Changes.**
- `relay.ps1`: `-timeout 10000000` on the RTSP input (10 s socket timeout)
  and `-rw_timeout 15000000` on the RTMP output (15 s). A dead network now
  makes ffmpeg exit, and the loop starts it again 3 s later. Both options
  were checked on ffmpeg 8.1: they are accepted, and against a closed port
  the run ends with "connection refused" (-138), not "unrecognized option".
  The same patch went on the club PC by a one-line in-place replace (a
  backup is kept as `relay.ps1.bak`), followed by a restart to test the
  start at boot. **Passed**: the paths closed at 20:34:57 Baku and both were
  publishing again at 20:36:27, with nobody logged in.
- `check.ps1`: a new line, "sending to the server: n of m ffmpeg", counts
  the ffmpeg processes that hold an established connection to port 1935.
  A running ffmpeg without one is reported as frozen, with the fix.
- The verdict's hint now names the right log command,
  `docker logs infra-mediamtx-1`. The server's compose project is `infra`,
  so `docker compose logs` in `/root/padel-var` prints nothing.
- Both scripts parse with PowerShell's parser (0 errors).
- Not exported to the public repo yet: the club PC already has the relay
  change. `check.ps1`'s download line fetches the public copy, so the next
  export carries the new check.

**Seen on the way.** The club streams arrive as **H.265** (MediaMTX: "2
tracks (H265, G711)" on 30 Nov, 1 Dec and today). The NVR was set to
H.264 on 2026-09-04, so something has switched it back, for example the
NVR's "H.265 Auto Switch". Browsers without H.265 decoding show no
picture. The owner's device played it.

---

## 2026-11-29 — deployed: the club paths' standby (overridePublisher: no)

The owner said "push deploy". Here is what was done.

**Exported** as public `4f69ee2`, a normal commit on top of `7bb4967`
(no commits from the Mac in between).
- A fresh archive of padel-full `c29118f`'s `var-replay/`.
- The secret scan found only the `replace-me` placeholders, which were
  already public.
- New text names the server's other services (court.*, RustDesk, the
  watcher), with no login.

**Deployed** on the server from the court PC: ssh as root with the password
in `pi_relay/.env` (never printed), using §7's commands.
- `git fetch` + `reset --hard origin/main` brought it to `4f69ee2`.
- `up -d --build mediamtx web`: the web image was rebuilt in 51 s.
- `up -d --force-recreate mediamtx`, because `infra/mediamtx.yml`
  changed.

**Checked on the server:**
- both containers are up;
- the mounted config has `overridePublisher: no` on `court1-north` and
  `court1-south`;
- MediaMTX v1.20.1 loaded it;
- `https://72-62-236-90.sslip.io/api/health` answers `ok`.

The club cameras were not streaming, so no club stream was cut: the club PC
has been off since 2026-11-26, and the court PC's relay is still off until
`VAR_NVR_PASS` is set. No game was running.

## 2026-11-28 — HANDOVER: two more things on the server (remote control, alerts)

HANDOVER §3, the "also on the server" row, now lists two more folders.
- `/root/padel-remote` holds RustDesk's server (containers `padel-hbbs` /
  `padel-hbbr`, ports 21115–21119/tcp and 21116/udp), for remote control of
  the court PC.
- `/root/padel-ops` holds the alert watcher (`padel-watch`), which sends the
  owner Telegram messages about the court PC, the club cameras, this site
  and the disk.

It reads the recordings volume read-only, and both live in the private
workspace (`padel_analytics/inout/ops/`). Nothing of this repo changed; a
deploy here leaves them alone.

Correction to the entry below: the `overridePublisher: no` export was NOT
pushed or deployed yet (pushing to this repo waits for the owner's word).

---

## 2026-11-28 — the club cameras come from the court PC now; standby deployed

The owner: no club Pi -- the court PC (the in/out system's PC) lives at the
court and relays the NVR itself (private workspace,
`padel_analytics/inout/court_web/var_relay.py`; tested end to end against a
scratch MediaMTX: both paths published in 4 s, back 9 s after the source
returned, passwords masked in its log). HANDOVER §3 has the new row. The
`overridePublisher: no` on `court1-north` / `court1-south` (committed earlier
today) is deployed with this export: if the old club PC is switched on, its
relay waits instead of knocking the court PC's off.

---

## 2026-11-28 — HANDOVER: the server also carries the court PC's website

The owner chose a permanent address for the court PC's website (Court
Control) without buying a domain: **court.72-62-236-90.sslip.io**, a site
in the host Caddy (`reverse_proxy 127.0.0.1:18080`, a 503 page while the
court PC is not linked) fed by an ssh link the court PC keeps open to the
server (private workspace, `padel_analytics/inout/court_web/link.py`).
HANDOVER §3 now says so, so a deploy here leaves that Caddy block alone.
No code of this repo changed.

---

## 2026-11-28 — the club relay on a Raspberry Pi; a second relay waits instead of fighting

The owner: the club cameras are still off, fix them. They were: the club
PC's relay last pushed on 26 Nov 21:16 (Baku), and on 28 Nov 01:09 UTC the
server's MediaMTX log had nothing from the club since. The club's dynamic
internet address answers no port, and nothing at the club connects out
while that PC is off, so nothing can be repaired from outside: someone has
to switch the club PC on (its task starts the relay by itself), or the relay
has to live on something that stays on.

**`infra/club-relay/pi/`** is that something: `padel-var-cam <path>` (bash)
pushes one camera exactly like `relay.ps1` (the same `relay.env` keys, the
same Dahua main-stream URL, `-c copy` to `rtmp://SERVER:1935/<path>?user=cam`)
and adds what the PC version lacked: a stall watchdog (ffmpeg reports
progress every 5 s on a pipe; 60 s of silence → stop it, systemd starts a
fresh one; a push into a dead link used to sit for ~15 min of TCP retries),
the RTSP socket timeout, and exit 2 for a wrong `relay.env` so the unit stops
instead of retrying every 3 s. `padel-var@.service` runs one instance per
camera, at boot, restarted 3 s after any exit and never given up on, with
`relay.env` handed in as a systemd credential (the file stays root-only) and
a dynamic user; logs are the journal (bounded, unlike the PC's log files).
README section "On a Raspberry Pi instead" has the by-hand install; the
private workspace's `pi_relay/setup_club.py` does it from the court PC.

**`infra/mediamtx.yml`:** `overridePublisher: no` on `court1-north` and
`court1-south`. With takeover on (the default for every path), the PC relay
and a Pi relay running together would knock each other off every few
seconds; now the first keeps the camera and the other is refused and retries
as a standby. Cost: a relay whose link died silently waits up to MediaMTX's
readTimeout (10 s) before it can push again. The detector paths keep
takeover (a restarted run must take its path at once). **Not deployed**: it
needs `docker compose ... up -d --force-recreate mediamtx` on the server.

Verified: the script under Git Bash with a stand-in ffmpeg (normal end →
exit 1 at once; a stall → stopped after the set silence; unknown camera and
missing key → exit 2), and the real ffmpeg 8.1 accepts its options and
writes progress every 5 s. Not yet run on a Pi: none was reachable today.

---

## 2026-11-27 — one picture full screen; a camera's frame rate measured from its recordings

The owner, on an iPad: "add making one video full screen, and why is it not
120 fps?"

**Full screen:** every picture of the replay console has a button at its
bottom right. It asks the browser for real full screen of that picture
(desktops, iPads; `webkitRequestFullscreen` where that is the name), and the
picture also covers the page (`fixed inset-0`), which is all an iPhone gets.
In full screen the picture keeps its pinch / scroll zoom and gets its own
frame back / Play-Pause / frame forward (the bottom bar is not visible
there); Esc or the system gesture leaves it (a `fullscreenchange` listener),
or the same button.

**120 fps:** the detector PC sends its cameras at 60 fps (Court Control,
Admin -> Game options -> VAR picture rate; the camera itself records 120 fps
on the PC), and `config/courts.json` labelled them 60. The index now measures
each camera's real rate from its newest file's own timestamps
(`CameraIndex.fps()`, in `/api/replay/state`), and the console uses it for
the label and the frame step, so a camera sent at 120 fps shows "120 fps" and
steps 1/120 s without a config edit (the configured rate stays the fallback).

`pnpm typecheck` / eslint clean.

**Deployed 2026-11-27 23:33** (Baku) with the drawn replay below: public `7bb4967`, web rebuilt
(MediaMTX unchanged), build id `uJV-2I1pQ4FS3htr-trkv` -> `9QFjg8Yc9p-unfL8dSFPF`; `/api/health` ok; the
agent routes refuse a wrong token (401), the drawn API refuses a request without a session (401). The
first real request came a minute later (Replay opened at 23:34): the court PC drew both of its
detector cameras and the pieces were stored on the server. The web log shows "Controller is already
closed" when a viewer abandons a video download mid-way (a stream closed under `serveFile`): logged,
no restart.

---

## 2026-11-27 — DRAWN REPLAY: the detector cameras drawn by the detector PC, on request, 5 s at a time

The owner: "in replay we should see the drawn version -- where the ball is,
the lines, in / out, like in labeling; not in live. When we click Replay it
should send the last few minutes to draw (if we don't click Replay, don't
draw it), and show it while you draw: the first 5 seconds, then the next 5."

**How:** the replay page asks (`POST /api/drawn` {courtSlug, seconds, to?},
session) when it opens, for the last 2 minutes of the court's detector
cameras; the detector PC -- behind the club's router, it connects out --
polls `GET /api/drawn/agent/next?court=` every 2 s, draws the span from its
own lossless recording (padel_analytics `inout/drawn_replay.py`: the
labeling clips' overlay -- wall, box, ball trail, IN / OUT and reason -- each
mark on its own frame) and sends 5-second MP4 pieces
(`POST /api/drawn/agent/<id>/chunk?cam=&start=&end=`) the moment each is
drawn, then `.../status` done / error. The agent routes are public in
`proxy.ts` and check a Bearer token: the camera publish password the server
and the PC already share (`PUBLISH_PASS`, or `DRAWN_AGENT_TOKEN`).
`lib/drawn.ts`: requests in memory on `globalThis` (a restart forgets them;
a second viewer within 20 s gets the same drawing; a request taken but
silent for 2 min is offered again), pieces under `CLIPS_DIR/drawn/<id>/`,
deleted with their request after 3 h; `GET /api/drawn/<id>` (its state, the
pieces, whether the PC asked in the last 15 s) and `/api/drawn/<id>/file`
(Range, through `serveFile`).

**The page:** a **Drawn** button at the end of the console's top strip when
a detector camera is in the buffer (`components/drawn-panel.tsx`, mounted
with the console so it asks on opening; shown in place of the pictures):
the pieces of one camera in order, the next as soon as it is there
("Drawing the next 5 seconds…"), prev / next piece, Play / Pause, 1× / 0.5×
/ 0.25×, a button per camera, **Last 2 min**, **Around the replay's moment**
(the 60 s before and 30 after the console's clock), the status in words
("The court computer is not connected…" when it has not asked for 15 s).
The live page is unchanged.

`pnpm typecheck` / eslint clean. The detector PC's side is tested in
padel_analytics (`tests/test_drawn_replay.py`).

---

## 2026-11-27 — the club cameras off again: checked on the server, the break is at the club

The owner: "the live stream site doesn't stream anything -- investigate and
fix it" (North end / South end: "nothing recorded yet").

Checked on the server (over SSH, read-only): both
containers up 3 weeks, disk 26 %, `infra-mediamtx-1` receiving and recording
the detector camera `court1-det-local` (the owner's game at home that
evening); paths `court1-north` / `court1-south` with no source. In the kept
MediaMTX log the club relay (the club's internet address) connected only on 2026-11-23
(16:45-22:07 Baku) and 2026-11-26 (14:05-21:16); on the 26th both cameras
ended at the same second with a read timeout -- the club PC or its internet
went away -- and nothing has connected from the club since; its address does
not answer ping. Nothing to fix on the server. HANDOVER §1 has the row and
the fix at the club (the PC never sleeping / powering on by itself, or the
relay moved to the club's always-on Pi 5). No code change.

---

## 2026-11-04 — `infra/club-relay/check.ps1`: what is wrong at the club, in one run

The owner, after the 2026-11-04 deploy: the PC's high-fps camera streams on
the site now, but North and South (the club's security cameras) do not. The
server has recorded nothing from them for more than 4 h (`/api/health`
`"cameras": {}`, as on 2026-10-25 and 2026-10-28 at night), so the break is
on the club side: PC, relay task, Wi-Fi to the NVR, the NVR, the club's
internet -- none reachable from the dev PC.

`check.ps1` (next to `relay.ps1`, read from the same folder) looks at all of
it on the club PC and ends with a VERDICT: up since and the sleep setting on
mains, `relay.env` (values except passwords), the padel-relay task (state,
last result; result 1 = SYSTEM cannot find ffmpeg), ffmpeg per camera, the
IPv4 networks and Wi-Fi state (the NVR is reached only through 192.168.66.x),
NVR ports 554 / 37777, the server's name and port 1935, the internet, and
each camera's last 8 log lines with restarts in the last hour classified
(NVR login refused / NVR unreadable / server drops the stream). Passwords are
masked (relay.env values, `pass=`, `user:pass@`). ASCII only: Windows
PowerShell 5.1 reads BOM-less scripts in the local code page.

Tested in Windows PowerShell 5.1 on the dev PC with a fake relay.env and
logs planted with fake passwords and a 401 loop: every planted fault named,
no password in the output. README: "Is it working?" (the download and run
lines); HANDOVER §8 points to it. Exported as public `049e394` (the club PC
downloads the script from there; nothing to deploy on the server).

---

## 2026-11-03 — The high-speed cameras of any court on the live page, by themselves

The owner, while the in/out project's one-click app (Padel Court Control,
`padel_analytics/inout/court_app/`) was being built: "also connect it to the
live VAR site, so we can see the cameras above and the high-fps cameras
together when we run the high-fps cameras". The app sends them with one tick
(`live_multi.py run --var`, since 2026-10-26); two things on this side kept
that from working everywhere:

- **Only four names existed.** MediaMTX had exactly `court1-det-local`,
  `-pi3cam1`, `-cam1`, `-cam2`, and the site only knew cameras listed in
  `config/courts.json`. The kit goes to other courts with other cameras
  (the app names them: `local2`, `cam3`, `pi5bcam1` ...), and those were
  refused. Now `infra/mediamtx.yml` has one regex path,
  `~^court[0-9]+-det-[a-z0-9][a-z0-9_-]{0,23}$`, and `lib/courts.ts` adds a
  detector camera to its court once it is publishing (MediaMTX API) or has a
  recordings folder (re-checked every 5 s, with a 2 s timeout on the API
  call). `getCourt(s)` is what every page and route reads, so live, replay,
  clips, offsets / Align and the routes' path check all take them;
  `config/courts.json` only gives the club's four their labels (a new one is
  "Detector · <name>", 60 fps).
- **The live page fixed its tiles when it opened.** A run started after the
  page was opened showed nothing until a reload. The page now asks
  `GET /api/live/cameras?court=` every 6 s and refreshes itself when the
  list changes (`router.refresh()`: the tiles already playing keep playing);
  a "+N high-speed" pill says how many are on; up to nine tiles fit.

**Measured on the dev PC** (a scratch MediaMTX with this config, the dev
server on scratch recordings, the app driving a two-camera run with
`--var-server 127.0.0.1`): the live page opened BEFORE the run went from 2 to
4 tiles by itself ("Detector · PC camera" from the config, "Detector ·
fakecam1" a name the config does not know), the new camera playing
1280x800, "In sync", the page never reloaded (a marker set on it survived);
back to 2 after the stop. `pnpm typecheck` and `pnpm lint` clean.

**Deploying needs the MediaMTX recreate** (§7 of HANDOVER: the config is a
bind-mounted file): without it, MediaMTX keeps the four fixed names.

Exported as public `a6e989d` (= padel-full `3e4f28a`, a normal commit on top
of `c9dd5d9`, the rebrand / review / phone rounds, which the server already
runs: the owner's screenshot of the live page showed the new header tabs).
Deployed 2026-11-04 by the owner, with the MediaMTX recreate (both
containers recreated; `/api/version` `1mlePC9DHfXliC3sE5A1e` ->
`uJV-2I1pQ4FS3htr-trkv`). Before that the server refused the client's test
camera `court1-det-local1` (a name the old config did not have), silently;
the Court Control app now checks reception through `/api/health`. The pasted
deploy block first failed in Windows PowerShell on `&&` (a parse error, so
nothing ran on the dev PC); from PowerShell the one-line form is
`ssh root@72.62.236.90 "cd /root/padel-var && ... "`.

---

## 2026-10-28 — Phones and iPads: 18 device profiles, every page fits; Replay and Live in the header

The owner: make it phone friendly and iPad friendly; and add pages for live
and replay (read as: Replay and Live in the navigation, next to Courts and
Clips).

**Measured first.** `scripts/checks/responsive-audit.mjs` (new) loads every
page on Playwright's device profiles -- iPhone SE (320×568), SE 3rd gen,
iPhone 13 (390×664: the real visible area with Safari's bars, much shorter
than the 844 used before), 15 Pro Max, Galaxy S8, Pixel 7, all four on
their side, iPad mini / Air / Pro 11 / Pro 12.9 both ways -- with touch
and mobile emulation, and flags sideways scroll, content cut off by its own
box, the replay console taller than the screen, the save sheet off screen,
tap targets under 32 px. First run: 15 of 180 checks failed, all phones:

- under ~390 px the replay button groups were wider than the screen and the
  whole console slid sideways (a tap on Mark scrolled it);
- on a phone on its side the incident strip pushed the buttons 5–38 px
  below the screen and the save sheet ran 59–97 px off it;
- on the 320 px phone the courts card's instant-replay row was cut off.

**Fixes** (`globals.css` unless said):

- Header: four tabs **Courts / Replay / Live / Clips** (`NavLinks`, the lime
  pill slides between them); icons on a phone with the open one named,
  names from 768 px. With one court Replay and Live open it directly. The
  VAR tag shows from 400 px, the e-mail from 1280 px; logo and sign-out are
  40 px targets.
- Narrow phones: under 400 px the replay buttons lose padding; under 360 px
  ±1 s and the timeline toggle hide (frame steps and ±10 stay). The console
  is `overflow-x: hidden`.
- Phone on its side (`short:`): 36 px controls, the four speeds become one
  button that cycles, ±1 s and the timeline toggle hide, a 36 px bar, the
  pictures may go down to 30dvh, the save sheet goes two columns.
- `--tiles-min` replaces the inline picture floor (26dvh on short upright
  phones).
- Save sheet: never taller than the screen (`max-height`, scrolls inside).
- iPhone safe areas: `--chrome-top` (header + `env(safe-area-inset-top)`)
  for the home-screen app's status bar, body side padding for the notch.
- iPad: keyboard hints and the shortcut card only with a mouse or trackpad
  present (`desk:` = `any-pointer: fine`).
- Incident-strip buttons 36 px; courts card's instant-replay row wraps.
- Live tiles: a camera that is not streaming said
  "networkError: manifestLoadError" and stayed dead until a reload. Now
  "This camera is not streaming right now", retried every 5 s; a camera
  started later played in 13.5 s without a reload (scratch MediaMTX, its
  record path in a temp folder; the test footage untouched).

**Verified**: final audit 180 checks, 0 problems (left as notes: the
remember-me checkbox, whose whole label row is the target, and the 28 px
zoom chips on a phone on its side). Phone replay audit: all passed, same
numbers. Review check at 390×844: rock, loop, save as before. Typecheck,
lint, `pnpm build` clean. `review-check.mjs` and `live-sync-check.mjs`
(the earlier scratch tests) are now in `scripts/checks/` with a README
section on running live tests safely.

**Exported** as public `c9dd5d9` (= padel-full 10b369a, on top of 503026f, no
Mac commits; secret scan: placeholders and the local dev `changeme` only).
`infra/` unchanged: the normal deploy line. **Not deployed** until the owner
runs it.

## 2026-10-28 — VAR review (mark, rock, loop), "save the moment", live sync, the control room

The owner, after the rebrand: more moving parts and new sections on the main
page, and replay functions that feel like an official (football) VAR --
back-and-forth replay, easy replay, save the moment -- with the live cameras
in sync.

**Replay console** (`components/replay-console.tsx`, CSS only, no motion
library):

- **Incidents**: Mark (M) flags the moment on screen; flags on the bar
  (`Scrubber` `marks` / `activeMark`), a strip with ‹ n/m › ([ ]), Loop,
  Rock and remove. Session-only.
- **VAR review**: Rock (R) plays the incident from 2 s before to 1 s after,
  then walks it backwards (browsers cannot play video in reverse: the 100 ms
  tick seeks back by speed × 100 ms when no seek is pending), then forwards
  again; Loop (O) jumps back at the end. Both start at 0.5×; the play button
  becomes Stop; Escape, a scrub, a nudge, a frame step, ⟲ or Live end it.
  The tick calls the latest `seekWall` through an `act` ref. The reviewed
  window is hatched lime on the bar.
- **Broadcast touches**: a "Replay · last 10 s" banner (a green and a lime
  band wipe across, transform/opacity only) on ⟲ and on opening with
  `?back=`; LIVE / REPLAY / VAR REVIEW badge with the speed on every
  picture; the readout next to the clock is now "−0:42" behind the newest
  moment, or LIVE.
- **Save the moment** (`components/save-sheet.tsx`, S): bottom sheet on a
  phone, dialog on a tablet: label (typed or one tap: Double bounce, Glass
  first, Net touch, Ball on the mesh, Let, Point of the match), 10 / 16 /
  30 s around the selected incident or the moment on screen. Then a camera
  flash and a note with Link (copies the share URL) and Open, gone after
  12 s. Replaces `window.prompt`.
- `?back=<s>` opens the replay that far back (the live page's and the
  courts page's instant replay).
- The pictures may shrink to 140 px (was 200) so a landscape phone keeps
  every control on screen with the incident strip open; the keyboard hint
  hides there.

**Live page** (`components/live-grid.tsx`):

- **Live sync**: the tiles are held on the same moment. MediaMTX's live
  playlists have no PROGRAM-DATE-TIME, so each frame is dated by the
  player's distance behind its own live edge (hls.js `latency`, Safari the
  end of `seekable`) plus the Align offset; tiles ahead of the slowest play
  at 0.8–0.98× until they match, more than 2.5 s ahead jumps back. "In sync"
  in the header.
- **hls.js first** (bug found on the way): Chrome now answers "maybe" to
  the HLS MIME type, so the live page took Chrome's own HLS, which left the
  second camera black (paused, readyState 0) with MediaMTX's low-latency
  playlists. Same order as the replay page now.
- Instant replay 10 / 30 / 60 s along the bottom.

**Courts page = the control room**: hero with an on-air panel (REC light,
signal meter, the court clock in Baku time, media server and cameras), the
court card with each end camera's view cone and scan line and a light
running round the border while on air, instant replay 10 / 30 / 60 s,
counters that count up (cameras streaming, hours of replay, saved moments,
top frame rate), "How a review works" (four steps with small animations and
a lime line that fills as you scroll), the three latest saved moments
(`components/clip-card.tsx`, shared with the clips page; `countClips()` in
`lib/clips.ts`), the keyboard shortcuts as keycaps (desk sizes), the ticker.
`components/control-room.tsx` holds the clock, counters, reveals and steps.

Found and fixed on the way: our `@keyframes spin` (the border light) took
the name of Tailwind's `animate-spin`, rotating the whole border pseudo
element (and it would have stopped the replay spinner's rotation) --
renamed `onair-spin`. The step cards overflowed their row and hid the line
under them. The S that opens the save sheet landed in its label field.

**Verified** (dev server, test footage): typecheck, lint, `pnpm build`
clean. Review test (`?back=20`, M, R, Escape, O, S, a tag, save intercepted
in the browser so nothing reached Mongo or MediaMTX): opens at −0:20;
rock goes −1.95 s → +1.0 s at 0.5× then back down; loop wraps from +1.0 s
to −2.0 s; the save request is the 16 s around the incident with the tag
as label; no page errors; all controls on screen at 390×844, 844×390,
820×1180, 1180×820. Phone audit: all checks passed, numbers unchanged
(open 2.4 s, far tap 1.0 s, frame steps exact). Live sync with a scratch
MediaMTX (`record: no`, recordPath in a temp folder; the test footage
untouched, 1052 files) and two looped streams copied without re-encoding
(CPU < 10 %): 15–20 ms apart at rest; one tile knocked 1 s back caught in
~4 s; 3.5 s back caught in one jump (2–12 ms). Courts page screenshots at
1440×900 and 390×844, on air and off air; no horizontal scroll.

**Exported** as public `503026f` (= padel-full e71b1eb, on top of 96587c3, no
Mac commits; secret scan: placeholders only). `infra/` unchanged: the normal
deploy line, no MediaMTX recreate. **Not deployed** until the owner runs it.

## 2026-10-28 — Rebranded as Padel Center Baku: the club's colours, logo and type, a brand front door

The owner: rebrand the live VAR site with the padel center's colours and
branding (padelcenter.az and their tournament poster), make it look
official, with animations, effects and moving parts.

**Brand, measured from padelcenter.az** (headless Chrome, computed styles
and CSS variables): `--black #080808`, `--green #ceff65` (their lime
buttons), `--brand-green #235834` (the wordmark), `#f3ea5d` (the ball);
Satoshi + Bebas Neue + Inter. The site stays dark (the pictures are the
point) and uses Bebas Neue for headings and Inter for text, both in the
club's own stack and both OFL (`next/font/google`, fetched at build time
and served by the site). Satoshi was left out: its licence is not OFL and
the public repo would redistribute it.

- **Tokens** (`app/globals.css`): background near-black, lime `--accent`
  for primary actions / the playhead / the chosen option, the club green
  `--accent-2` with lime text for "keep this" actions (Save, Copy share
  link), `--ball`, `--live` red, status colours. Shared classes: `.display`,
  `.eyebrow`, `.btn` + `.btn-accent` (a light sweeps across on hover) /
  `.btn-brand` / `.btn-live` / `.btn-ghost`, `.seg[aria-pressed]` (speeds,
  camera focus, timeline zoom: the inline `seg()` styles are gone), `.pill`,
  `.dot` (pulses a ring like a broadcast light), `.tile-label`, `.card`,
  `.glass`, `.field`, `.stage` (green glow behind the brand pages, never
  behind the console), focus rings in lime. A `short:` variant for phones on
  their side.
- **Logo** (`public/brand/`): the club's secondary logo from their CDN with
  the green wordmark turned cream for the dark UI (`logo-light.png`), the
  ball monogram redrawn as `ball.svg`; app icons (192, 512, maskable, apple
  180) are the ball on black. Manifest and titles: "Padel Center Baku · VAR
  Replay", `PCB VAR`, per-page titles.
- **Header**: logo (the ball alone on a phone) + a lime VAR tag, Courts /
  Clips with a lime pill that slides to the open page (motion `layoutId`),
  frosted black with a lime-to-green hairline; Sign out as an icon on a
  phone.
- **Login**: "Every point. Every angle." in Bebas over a padel court drawn
  in perspective whose lines draw themselves while a ball rallies across the
  net (SVG `animateMotion` with a short trail), a frosted sign-in card with
  the logo, a ticker of what the product does along the bottom, and the
  club's ball floating on large screens -- grab and throw it, it rolls and
  springs back. Side by side on a landscape phone.
- **Courts**: one wide card while the club has one court (the court
  drawing beside the details from a laptop up), a grid for more. The card
  leans toward the mouse with a lime light following it (mouse only); the
  drawing marks each end camera that is streaming; VAR cameras as rows,
  detector cameras as chips with "n/m streaming"; Replay (lime) and Live.
- **Replay console**: colours, Bebas court name, the clock in Inter tabular
  figures, lucide icons (frame steps, play/pause, ⟲ 10/30/60 s, timeline,
  Save), Play as the one cream button, Live red with a white dot when at
  the live edge and a pulsing red dot otherwise. Layout classes unchanged;
  no motion library here, only CSS transitions on buttons. Scrubber: the
  recorded span in club green, downloaded video lime, a glowing lime
  playhead.
- **Live**: the same strip, a Live pill, and a bouncing-ball "Connecting"
  on each tile until its picture plays.
- **Clips, clip, share**: brand headings, clip cards with a film icon and
  hover lift, an empty state with the ball; players with icons and download
  chips; the share page with the logo and a footer link to padelcenter.az.
  A branded 404 ("Out of the court") and a bouncing-ball loading screen
  between pages.
- `config/courts.json`: club name "Padel Center Baku".
- Libraries: `motion` 12.43.0 and `lucide-react` 1.56.0, pinned exactly
  (motion 13/14 are under three weeks old).
- `prefers-reduced-motion` stops every animation (CSS and motion).

**Kept**: accessible names the audit uses (`Play`/`Pause`, `−10`, `1×`,
`1m`); the clock got a `data-clock` hook (it had been found by
`span.font-mono`), the frame-step buttons are `back one frame` / `forward
one frame`, the replay-last ones `10s` -- `scripts/checks/replay-audit.mjs`
updated to match (it still accepts the old names).

**Verified**: `pnpm typecheck`, `pnpm lint` clean; `pnpm build` (pinned to
six cores, low priority) and a standalone run on :3001 serving the
self-hosted fonts, logo, icons and manifest. Screenshots of login, courts,
replay, live, clips, clip, share and 404 at 390×844, 844×390, 820×1180,
1180×820 and 1440×900: no horizontal scroll anywhere; the replay console
still fits a 390×844 phone and an 844×390 landscape phone without
scrolling. Phone audit (10 Mbps / 60 ms, 4.4 h test footage): open 2.3 s,
tap 1.5 h back 1.0 s, drag back 2.4 s, −10 ≈ 1.0 s, frame steps 85–163 ms
exactly −40 ms on both cameras, ⟲ 10s 1.0 s, −1 s 16–79 ms, heap 55 MB,
all checks passed (same as 2026-10-21). Live tiles and clip playback were
seen without video locally (no media server here, clip files live on the
server).

**Exported** to the public repo as `96587c3` (= padel-full cc8a8ef; its main
was the last export baa7111, no Mac commits in between; secret scan: only
the templates' `USER:PASS` placeholders). `infra/` unchanged, so the normal
deploy line is enough (no MediaMTX recreate). **Not deployed** until the
owner runs the server commands (HANDOVER §7).

## 2026-10-26 — Detector cameras LIVE on the site: first camera recorded

After `up -d --force-recreate mediamtx` on the server (the owner), the
detector PC's 45 s test (`live_multi.py run --var --seconds 45`, this PC's
camera, at home) was recorded: `/api/health` -> `"court1-det-local": 4`
next to `court1-north` / `court1-south` (796 / 798 files, still growing after
the recreate -- the club relay reconnected by itself). Detector PC CPU mean
18 %. The replay / live tiles and Align on the real site are the owner's to
look at (no production login from here).

## 2026-10-26 — Deploy trap: a changed mediamtx.yml needs the media server recreated

The owner deployed baa7111 with the usual commands; the detector PC's first
`--var` run (45 s, one camera) reached the server but nothing was recorded,
and a 2 s test publish to `court1-det-local` was refused ("I/O error" on
open). `infra/mediamtx.yml` is a single-file bind mount
(`./mediamtx.yml:/mediamtx.yml:ro`) into the prebuilt
`bluenviron/mediamtx` image: `up -d --build mediamtx web` finds nothing to
rebuild or recreate, and `git reset --hard` replaced the file with a new
inode, so the running MediaMTX still has the old config without the four
detector paths. Fix: `up -d --force-recreate mediamtx`. Written into
HANDOVER §7, docs/DEPLOY.md and the CLAUDE.md lessons; no code change.

## 2026-10-26 — The in/out detector cameras as extra angles: live, replay, side by side, one clock

The owner: the VAR site should also show the in/out system's detector
cameras, live and rolled back like the club's cameras, synced to the same
moment, all side by side.

- **Cameras**: `config/courts.json` gains `court1-det-local`, `-pi3cam1`,
  `-cam1`, `-cam2` (`group: "detector"`, `fps: 60`; the club's two get
  `group: "var"`); `infra/mediamtx.yml` the same four paths (record: yes).
  The detector PC pushes them over RTMP with the club relay's publish user
  (padel_analytics `live_multi.py run --var`: NVENC H.264, 60 fps, 4 Mbps,
  a `fifo` output that drops instead of ever blocking the detector).
- **Clock offsets** (`lib/offsets.ts`, Mongo `camera_offsets`): the two
  camera systems reach MediaMTX with different delays, so each camera has an
  offset added to all its recorded times. `/api/replay/state` returns spans
  already shifted and `offsetMs`; `CameraPlayer` (`offsetMs`, `setOffset`)
  shifts its program-date-time mapping everywhere (`wallAt`, `timeAt`,
  `liveEdge`, `ranges`, `buffered`); `lib/clips.ts` cuts each camera at
  `start − offset`. `PUT /api/replay/offset` (staff/admin, ±30 s).
- **Replay page**: N cameras -- grid 1 / 2 (stacked in portrait) / 2 × 2 /
  3 × 2; focus All (Both with two) / VAR / Detector / one camera (buttons with
  two cameras, a picker with more); a detector camera gets a tile only when
  it recorded something in the buffer (the PC is at the court a few hours a
  week); frame step from the fastest camera on screen (a 60 fps detector
  camera steps 1/60 s, the 25 fps ones hold their frame); per-camera fps in
  the follower threshold; **Align** panel: pick a camera, ±1 s / ±0.1 s /
  ±1 frame against the others (the others stay on the moment, this one's
  picture moves), "Save for everyone", Undo; unsaved drafts survive the 5 s
  state poll. `window.__replayState` (dev / ?debug): leader, held followers.
- **Live page**: tiles for the club's cameras always, detector cameras only
  while publishing (`mediamtxStatus`); same N-camera grid.
- **Verified on the dev PC** (scratch MediaMTX recording to a temp folder,
  `pnpm sim` as the north camera, an in/out clip through the real capture
  code with `--uplink` as `court1-det-file1`, `pnpm dev` with a scratch
  courts file and a throw-away `var-replay-test` database -- dropped after;
  headless Chrome): both cameras on the same moment 13 ms apart paused and
  after −10 s; one frame step = 16 ms; VAR / Detector focus show one tile
  each; Align +0.1 s → offset 100, re-lined up 15 ms apart, saved offset
  served by `/api/replay/state`; live page with both cameras playing; phone
  390 × 844 no sideways scroll; a camera with no recordings gets no tile.
  Found on the way: the uplink first reconnected every 2 s with nothing
  recorded -- through `fifo` the encoder gave no global header and the flv
  muxer failed ("extract_extradata"); `-flags +global_header` fixed it. A
  `next dev` Turbopack internal error hung one route's compile; a restart
  cleared it (not a code fault). `pnpm typecheck` / `pnpm lint` clean.
- **Exported** to the public repo as `baa7111` (= padel-full 3956d5c; its
  main was the last export 870f6f3, no Mac commits in between; secret scan:
  only the templates' `USER:PASS` placeholders). **Not deployed** until the
  owner runs the server commands (HANDOVER §7);
  the MediaMTX container must restart for the new paths. The detector PC
  needs `VAR_SERVER` and `VAR_PUBLISH_PASS` (= the server's `PUBLISH_PASS`)
  in `padel_analytics/inout/pi_relay/.env`.

## 2026-10-25 — HANDOVER.md, every doc brought to the current state, the replay audit committed

The owner asked for a handover file another agent can start from, and for
all the documents to say what is true now.

- **`HANDOVER.md` (new)**: state on 2026-10-25, what the site does, where
  everything lives (repos, server, database, club PC — no secrets), how it
  works end to end with the replay pipeline step by step, a code map, every
  route and who may call it, configuration and invariants, how to ship (export
  and the server commands), a symptom → cause → check table, how to verify,
  the performance baseline, known limits, open items in order, the rules, and
  the history on one screen.
- **Deploy check** (from outside, no server access): the server runs the
  2026-10-21 version — `/api/health` has the new field — but showed
  `"recordings": {"dir": "/recordings", "cameras": {}}` on Sunday 15:00: the
  folder is mounted and readable, and empty. MediaMTX 1.20.1's cleaner
  deletes empty camera folders (`deleteEmptyDirs` in
  `internal/recordcleaner/cleaner.go`), and the `bluenviron/mediamtx:1.20.1`
  image's working directory is `/` (read from Docker Hub), so
  `./recordings` is the shared volume: the likely reading is that the cameras
  had not streamed for 4 h. Not confirmed; HANDOVER §1/§8 and DEPLOY.md
  "Replay shows nothing" have the two-minute check.
- **Found while writing it:** AutoReload never reloads while a video plays,
  and the replay page now plays continuously — a courtside tablet left
  running keeps old code after a deploy. Listed as open item 2 with a fix
  idea; not changed.
- **`scripts/checks/` (new)**: `replay-audit.mjs` — the phone audit behind
  the 2026-10-21 numbers, cleaned up (env knobs, playwright-core resolved
  from the current folder, exit code 1 on a FAIL); `mint-session.mjs` — a
  session cookie for a local production build; `README.md` — how to run
  both, the production-build procedure, the live-edge test with a growing
  recording, and how not to lose the 4.4 h test footage. Re-run against the
  dev server on the test footage at 20 Mbps: all checks passed, exit 0;
  the minted cookie gave 200 on `/api/replay/state`, no cookie 401.
- Brought up to date: `README.md` (status, the public clone no longer
  force-pushed, `scripts/checks/`), `CLAUDE.md` (HANDOVER first, status,
  checks), `PLAN.md` (status block, architecture diagram and replay bullet,
  "replayable after" ~3–4 s, viewer download), `docs/DEPLOY.md` (clone
  command for the public repo, the commands run on the server's shell not
  PowerShell, "Replay shows nothing"), `docs/CAMERA_SETUP.md` (what runs
  today), `docs/CLUB_VISIT_2026-09-04.md` (marked historical, its "Next
  visit" list still open), the workspace `CLAUDE.md` (var-replay bullet).
- `pnpm lint` clean (the new scripts included); no app code changed.

## 2026-10-21 — Replay is one timeline over the whole buffer ("like YouTube"); audit of why rolling back failed

The user, after the 2026-09-04 streaming fix had been live for weeks:
rolling back to watch a part of the recording "doesn't work, so slow and
laggy, most times it doesn't do anything"; wanted a player "like YouTube"
where every part of the video can be watched. Nothing changes on the club
PC: the relay keeps pushing the same streams.

**Audit of the old page** (40 s windows through MediaMTX `/get`), measured
in headless Chrome as a phone (390×844, 10 Mbps, 60 ms) over the 4.4 h local
recording:

| step | result |
|---|---|
| the 4 h bar on a phone | 39 s per pixel |
| pick 1.5 h back | picture after 3.4 s, paused (user picks started paused) |
| drag the window slider back 20 s right after | **16.4 s** of blank "waiting": the 25 s run-up downloaded after the 15 s after the moment; 20 seeks per camera for one drag |
| roll back more than 25 s before a pick | impossible without another pick on the 39 s/px bar |

**New design.** The server reads MediaMTX's recording files itself and serves
each camera's whole buffer as one HLS stream; the page plays it with hls.js.

- `lib/recordings.ts` (new): indexes `RECORDINGS_DIR/<camera>/*.mp4` from the
  moof boxes only (1 052 files per camera in 0.25–0.6 s; a refresh with
  nothing new ~1 ms; a file that did not change is not re-read), cuts files
  into ~2 s keyframe-aligned segments (two GOPs at the cameras' I-frame
  interval 25), and serves a live playlist with delta updates
  (CAN-SKIP-UNTIL 30 s: a reload is ~1.4 KB instead of 27 KB gzipped / 549 KB
  raw for 4 h), init sections (video track only, durations zeroed — one
  content hash per session) and segments remuxed to one moof+mdat with the
  stream's own timestamps (mtxi DTS) and wall clock from mtxi NTP, so a
  segment URL always yields the same bytes (`immutable` caching). Sessions
  (publisher reconnects, codec changes, gaps) become EXT-X-DISCONTINUITY;
  a camera that stopped streaming gets EXT-X-ENDLIST after 10 s of silence.
- Routes: `/api/replay/<camera>/index.m3u8?e=<epoch>` (410 when the server
  restarted and renumbered), `/init/<key>.mp4`, `/seg/<file>/<from>-<to>.m4s`,
  `/api/replay/state?court=` (recorded spans for the bar). The old
  `/api/video/get` and `/api/video/segments` routes, `lib/window-loader.ts`,
  `lib/mp4-stream.ts` and `components/timeline.tsx` are gone; clips still cut
  through MediaMTX `/get`.
- `lib/replay-player.ts` (new): one hls.js player per camera (the browser's
  own HLS on an iPhone without ManagedMediaSource; `?engine=native|hls`
  forces one), mapping video time ↔ wall clock through the fragments'
  program-date-time, coalesced seeks, the frame on screen via
  requestVideoFrameCallback.
- `components/scrubber.tsx` (new): one bar over the whole buffer, zoom chips
  All / 30m / 5m / 1m (1 m = 0.16 s per pixel on a phone) with an overview
  strip, time bubble above the finger, drag to look (the picture follows
  inside downloaded video; elsewhere it fetches where the finger rests),
  release to stay.
- `components/replay-console.tsx` rewritten: opens playing 30 s before the
  newest moment; −10 / −1 s / frame / play / +1 s / +10, ⟲ 10/30/60 s,
  ● Live (6 s behind the newest segment so playback never stalls at the
  edge), speeds, save; keyboard J/K/L, arrows, Home/End; play state kept
  across seeks; per-tile spinner after 300 ms of waiting.
- `instrumentation.ts` (new): builds the index at server start (3.1 s for
  2 × 1 052 files in the production build).
- `infra/docker-compose.yml`: `web` mounts the `recordings` volume read-only
  at `/recordings` (`RECORDINGS_DIR`). `/api/health` reports the files it
  sees per camera. `.env.example`, `docs/DEPLOY.md`, README, CLAUDE.md, PLAN.

**Bugs found while driving it** (each reproduced in the browser first, then
fixed; CLAUDE.md "Lessons" has the short form):
1. hls.js `progressive: true` + live reloads: the reload copied a
   half-parsed segment's duration (0.04 s) into the playlist, every other
   segment, and hls.js's timeline drifted. Progressive off, one moof per
   segment.
2. hls.js finishes the old segment on a *backward* seek (it only aborts on
   forward seeks): rolling back waited for it. Seeks into undownloaded video
   now stop and restart loading at the target.
3. Second camera: it kept downloading its previous target, then played the
   wrong moment and re-seeked; on 10 Mbps its own catch-up seeks aborted its
   download for ever. Now it waits (loading stopped) until the first camera
   shows a jump's frame, retargets without aborting for small moves (frame
   steps), and catches up by seeking ahead at most every 1.5 s.
4. Resuming the second camera before seeking made hls.js fetch the old
   position first: seek, then resume.
5. A playlist that does not change made hls.js reload it in full every
   second (3.4 MB in a minute): ENDLIST for stopped cameras; the page starts a
   new player when the camera records again.
6. `play()` on an ended video restarts it from the oldest moment (HTML spec):
   at the end of a stopped camera the page jumped 4 h back. It stops now.
7. Before hls.js reaches its start position the element is at time 0 — the
   oldest moment: the clock briefly showed it, and a camera created then
   would have opened 4 h back. Not trusted until positioned.
8. Paused, the clock showed the playhead, which can sit between frames: a
   frame step read −20 ms. It now shows the frame on screen; steps read −40.
9. Focus "North" → "Both" resumed the hidden camera where it stopped; a
   hidden camera focused alone never resumed. Both go through align-then-load.
10. The second camera at the very newest moment flashed "no recording"
    (its last segment can end a segment earlier): it waits at its edge.
11. Next dev gives every route its own module copy: the index lives on
    `globalThis` (restart the dev server after editing `lib/recordings.ts`).

**After**, same phone profile (dev server; the production build gave the
same numbers):

| step | 10 Mbps | 20 Mbps |
|---|---|---|
| open → playing | 2.4 s | 1.4 s |
| tap 1.5 h back | 0.95 s, 1 MB | 0.6 s |
| drag back 20 s at 1 m zoom (from drag start, incl. the ~1 s drag) | 2.2 s | 1.8 s |
| −10 into undownloaded video | ~1.0 s each, 1 MB | ~0.6 s |
| −1 s inside what has played | 18–135 ms | 27–123 ms |
| frame step | 74–84 ms (the first after a jump up to 240 ms), exactly −40 ms, both cameras on the same frame | 81–163 ms, same |
| second camera on the leader's frame after a burst of jumps | 1.4 s | 0.6 s |
| 10 s at 1× | no follower re-seeks, rates 1.00 | same |
| ⟲ 10 s from 1.5 h back | 1.0 s | 0.55 s |

Live test (MediaMTX recording `pnpm sim` into a scratch folder, 25 Mbps
desktop): the bar's end grows 1 s per second, playlist reloads are deltas
only (~1 KB/s per camera), ● Live 20 s with no stalls and the cameras 29 ms
apart, ⟲ 10 s at live 150 ms, cameras stopped → both playlists closed and no
reloads, cameras back → players resume, a tap before the gap lands there.
Production build (`.next/standalone` on :3001, session cookie signed with the
local AUTH_SECRET — no user created in Mongo): the 10 Mbps phone audit passes
whole, JS heap 17 MB, unauthenticated replay routes 401. Layout at 390×844,
844×390 (all controls on one line), 820×1180, 1180×820: no horizontal scroll;
screenshots looked at. `pnpm typecheck`, `pnpm lint`, `pnpm build` clean.
CPU stayed under 30% throughout (build pinned to 6 of 16 cores).

**Not tested:** Safari and iPhone (no device here): hls.js through
ManagedMediaSource on iOS 17.1+, the browser's own HLS on older iPhones —
`?engine=native` / `?engine=hls` switch between them. The real cameras'
2560×1440 stream: the simulator is 1280×800 at the same 4 Mbps with the same
1 s GOP.

**Known limit:** two 4 Mbps cameras need ~9 Mbps at 1× playback. On a 10
Mbps phone line the second camera keeps up only just; focusing one camera
halves it. The lever is the camera bitrate (or relaying the NVR substreams
for a lighter "Both" view).

**Deploy** (VPS): `git fetch origin && git reset --hard origin/main`, then the
`up -d --build mediamtx web` line in docs/DEPLOY.md; `/api/health` must list
the camera folders under `recordings`.

## 2026-09-04 (night) — Replay video streams in as it downloads; a far pick no longer looks frozen

The user's report: on a 4 h recording, picking a moment about 1.5 h back
"freezes the video", and windows load slowly (live is fine). Measured before
changing anything, against yesterday's 4.4 h local recording with a
read-only MediaMTX: the recorder answers a 40 s window in under 0.1 s, so
the whole wait was the browser — one `res.blob()` per camera, 20 MB each at
4 Mbps, nothing shown until the last byte. Three things made that feel like
a freeze: the old picture stayed on screen, the "Loading…" text only ever
showed while a tile had no video at all (so never after the first window),
and the timeline stayed live during a load, so every extra press started
another 40 MB download on top of the last one.

- `lib/mp4-stream.ts` (new): cuts the fMP4 byte stream MediaMTX writes
  (ftyp+moov, then one moof+mdat per second) into an init segment and media
  segments whatever the chunking, and reads the codec string out of
  avcC/hvcC (`avc1.640020` for the test streams).
- `lib/window-loader.ts` (new): appends those segments to a Media Source
  Extensions SourceBuffer as they arrive, so the first second plays about a
  second after the request. A window can come in phases, each with its own
  `timestampOffset`. iOS 17.1+ gets `ManagedMediaSource` with the `<source>`
  child and `disableRemotePlayback` it insists on (same as hls.js). No MSE,
  or a codec MSE will not take (H.265 on Chrome): the old blob path, in one
  request. QuotaExceededError drops the already-played run-up once and
  retries. One AbortController per load.
- `components/replay-console.tsx`: a timeline pick fetches two pieces — from
  4 s before the moment to the window end first, then the run-up — so the
  picked frame shows after ~4 s of video instead of 25 s. The video `src` is
  attached by the loader, not by React. A new pick aborts the load in flight
  and a generation counter drops its late results. Each tile shows
  "loading · n / 40 s" (or MB on the blob path) until its window is in, and
  "waiting for video…" when the player runs out of data; a hole of a frame
  or two between the two pieces is stepped over on `waiting`. The ⟲ buttons
  are no longer disabled while loading. Autoplay is now a flag on the page's
  own first load; it used to linger on a 1.5 s timer after that load
  finished, so a pick made in that moment started playing by itself (caught
  by the test below).
- `CLAUDE.md`: architecture paragraph and a lesson entry updated.

Verified in headless Chrome throttled to 20 Mbps (CDP), dev server pointed
at the read-only MediaMTX over the 4.4 h recording: auto window first frame
2.2 s after opening, fully in 12 s later while playing; pick 1.5 h back →
first frame at the moment 1.8 s after the press, whole window 16 s later,
buffered ranges merge into one `[0, 40]`; playing from 19.5 s across the
seam at 21 s to 25.8 s with no `waiting` event; two picks 300 ms apart →
the first two requests `ERR_ABORTED`, the clock shows the second pick;
⟲ 30 s from a far window; `MediaSource` deleted before load → blob path,
plays at the seek target; 390 px portrait: no horizontal scroll, badges
visible; no console errors. `pnpm typecheck` and `pnpm lint` clean. Not
tested: Safari/iOS — no device here; the attach sequence is hls.js's.

Deploy: this machine has no SSH key for the VPS (password only), so the
snapshot is pushed to the public repo and the VPS step is the user's:
`cd /root/padel-var && git pull && docker compose -f infra/docker-compose.yml -f infra/docker-compose.hostproxy.yml --env-file .env up -d --build web`.

Still open on the same page: the 4 h timeline is ~18 s per pixel on a
phone, so a pick lands within ±20 s of the intended rally; a zoomed
timeline or "earlier / later window" buttons would make finding a moment
far back practical. Not asked for tonight.

## 2026-09-04 (evening) — After the club visit: relay bug fixed, docs match reality, replay page fixes

The user did the rack visit; both court cameras stream and survive a cold
reboot of the club PC with nobody logged in. His report drove everything here.

- `infra/club-relay/relay.ps1`: `"$path?user=cam"` → `"${path}?user=cam"`
  (and `${ch}`). In PowerShell `?` is a variable-name character, so the
  publish URL had no path and ffmpeg exited -5 for ever. Patched on the club
  PC on the spot; now in the repo.
- `docs/CAMERA_SETUP.md` §0 rewritten from what was found: two networks, the
  NVR static at 192.168.77.100 reached over the PC's Wi‑Fi (192.168.66.x),
  cameras as remote devices (no PoE ports in play), the channel table,
  north = ch2 / south = ch8, and what was changed on the NVR (relay user,
  admin password replaced, H.265 auto switch off, encode ch2/ch8 at H.264
  1440p25 CBR 4096, shutter 1/500 on ch2, ch8 pending). The "unplugged LAN
  port / DHCP" theory is gone.
- `infra/club-relay/README.md`: the PC steps as they actually worked — files
  fetched by raw URL, ffmpeg copied to C:\Windows so the SYSTEM task finds
  it, the scheduled task as PowerShell one-liners, powercfg, one line per
  paste, the Wi‑Fi dependency and the Ethernet-alias warning.
- `docs/CLUB_VISIT_2026-09-04.md`: an Outcome section (what the plan got
  wrong) and the next-visit list (ch8 shutter at the rack monitor, identify
  the second router and cable the PC to it with a USB adapter, speed test,
  ch3, photos, health check, replay test from the PC's Chrome, in/out photos).
- `docs/DEPLOY.md`: every compose command with both files; the overlay alone
  fails with "service web has neither an image nor a build context".
- Replay page, three findings from the visit:
  - `lib/mediamtx.ts`, `app/api/video/get/route.ts`: MediaMTX answers a
    camera that has never recorded with **400** (no recordings folder yet;
    measured against the local binary), which the site turned into 502 and
    "Recorder unreachable". 400 and 404 are now both "nothing recorded".
  - `components/replay-console.tsx`: one camera without video no longer takes
    the other down — `Promise.allSettled`, the missing tile says "nothing
    recorded yet", the master clock is the first camera that has video.
  - The ⟲ 10/30/60 s buttons and timeline picks seek inside the loaded window
    when it already covers the target instead of fetching a new one. Each
    fetch is one MP4 per camera, ~1 MB per second of window for two 4 Mbps
    streams — that was the sluggishness on a phone on cellular.
  `pnpm typecheck` and `pnpm lint` clean. **Not yet deployed**: on the VPS
  `git pull` and the `up -d --build` line in DEPLOY.md.

## 2026-09-04 — The public repo becomes a working clone (Mac at the club)

`README.md` ("Working from the public clone"), `CLAUDE.md` ("If this is the
public clone", status line). The user will clone the public snapshot on a Mac
to keep developing at the club and to ask Claude there. What a clone lacks and
how to cope: the simulator's default recordings are outside the repo
(`SIM_SOURCES`), `.env.local` is not tracked (`.env.example` is enough with the
dev login), pushing to the public repo is allowed from the clone and is merged
back into `padel-full` before the next snapshot — snapshots are force-pushed,
so the rule is "say so after pushing". Claude on the Mac has no memory of the
Windows sessions; this log is the memory.

## 2026-09-04 — Club visit checklist (`docs/CLUB_VISIT_2026-09-04.md`)

The first physical visit to the rack. Written from the two AnyDesk sessions'
findings (the NVR's LAN port is not on the club network; the court cameras
are channels D8 and D2; the NVR clock is three weeks behind): what to bring,
the NVR menus in order (cable, DHCP, NTP, new admin password + a `relay`
viewer user, channel list, encode + shutter for the two court channels), the
relay on the club PC (`find-nvr.ps1`, `relay.env`, one camera, both, the
scheduled task, a reboot test), what to record, a failure table, and five
minutes of back-wall photos for the in/out project. No passwords in the
file; the site login is referred to, not quoted.

## 2026-09-04 — Camera doc: the NVR password taken out of tracked text

`docs/CAMERA_SETUP.md` §0 quoted the NVR admin password in two places; the
club-relay README had already been scrubbed before the public snapshot, this
file had not, and the snapshot on GitHub carries it. Reworded to "the NVR
password". The snapshot's history keeps the old text, so the real fix is the
one the relay README already asks for: give the NVR's `admin` a new strong
password at the rack and create a viewer account for the relay.

 deployed on the shared VPS behind the host Caddy, camera path proved

The site is up at https://72-62-236-90.sslip.io with a real certificate.
On the VPS (72.62.236.90): `/root/padel-var` is a clone of the public
snapshot repo; `.env` holds DOMAIN, a generated PUBLISH_PASS, the same Mongo
server with database `var-replay`, a generated AUTH_SECRET and AUTH_URL.
Only `mediamtx` (1935/tcp, 8890/udp) and `web` (127.0.0.1:3000) run, via
the hostproxy override; the host Caddy got the site block and its global
`auto_https off` became `disable_redirects` (Caddy validated, reloaded, cert
issued within seconds). The image built in 135 s on the box.

Verified from the office PC, not by inspection: `/api/health` reports every
variable present; a scripted login returns 302; `pnpm sim` pointed at the
server pushed both fake cameras (10–35 % CPU here) and
`/api/video/segments` then listed a growing recording for court1-north and
court1-south. That is the exact path the club relay will use. The admin login
was created with `pnpm seed-user` from the office (upsert by email).

Two things learned on this box: Docker and Compose v5 were already installed
from Docker's repo, so `apt install docker-compose-v2` collides
(`dpkg --configure -a` completes the half-done upgrade and restarts every
container for ~10–30 s); and the Mongo container is published on the public
IP with a weak password — flagged to the user, not changed.

Next: the club session — `PUBLISH_PASS` from `/root/padel-var/.env` and
`SERVER=72-62-236-90.sslip.io` into `relay.env` on the club PC.

---

## 2026-09-03 — Deploying on the shared VPS: host-Caddy variant, public snapshot repo, LAN scanner

The user's VPS (72.62.236.90, Ubuntu 25.10, 8 GB) already runs five
containers (two Mongos, two APIs, MSSQL) and a host Caddy on :80 serving
HTTP-only sites with `auto_https off`; port 443 is free. Rather than fight
the bundled caddy service for 80/443, `infra/docker-compose.hostproxy.yml`
starts only `mediamtx` and `web` (site on 127.0.0.1:3000) and the host Caddy
gets one HTTPS site block; `docs/DEPLOY.md` documents it, including why the
global option must become `auto_https disable_redirects` (off also disables
certificates) and the `sslip.io` name used until a real domain exists
(`72-62-236-90.sslip.io`).

`padel-full` is private and the user did not want a token on the server, so
they created a public repo, `Elchin-Novruzov/VAR-sys-4-ip-cams`, and asked
for the var-replay folder to be pushed there — the one authorised exception
to never-push. It holds a fresh single-commit snapshot from
`git archive HEAD:var-replay` (71 files), secret-scanned first; the scan
caught the club-relay README quoting the real NVR password as its "weak
password" example, now a generic one.

Also: `infra/club-relay/find-nvr.ps1` scans the club LAN for devices on
554/80/37777 (the club PC is on 192.168.88.0/24, wired), because the
one-liner given by chat kept getting mistyped over AnyDesk and no paste
route worked. Clipboard sync across AnyDesk failed on the club side; rentry
and dpaste both failed for one reason or another; the working transfer is
still pending.

---

## 2026-09-03 — The club's answers decide the camera path: relay on the club PC

Relayed from the club: **no static IP**, the cameras are **Dahua** behind a
Dahua NVR, the NVR admin password (kept out of git), and an offer of
**AnyDesk** access to a PC on the club LAN.

What that decides, now written at the top of `docs/CAMERA_SETUP.md` as §0:
no static IP kills the server-pulls-from-NVR variant (§2d) — nothing inbound
reaches the club, so the stream must leave outbound. Of the two outbound
options, the relay (§2c) is the plan: it needs only the NVR's address and
password, which we have, changes nothing on the cameras or NVR, and does not
depend on each camera's firmware having an RTMP menu (§2a stays the fallback).

`infra/club-relay/` is that relay packaged for the Windows PC the club can
give access to: `relay.ps1` (PowerShell 5.1, one ffmpeg per camera pulling
`rtsp://NVR/cam/realmonitor?channel=N&subtype=0` and pushing
`rtmp://SERVER:1935/<path>?user=cam&pass=…`, restarted for ever, logs per
camera), `relay.env.example` (NVR + server credentials and the
path:channel map), and a README that is the step-by-step for the AnyDesk
session — ffmpeg via winget, one camera first, then the scheduled task, then
the encoding settings and the facts to record. `relay.env` and `logs/` are
gitignored; the NVR password lives nowhere else. The script parses clean
under PowerShell 5.1; it has not run against a real NVR yet.

The blocker is unchanged and stated in both places: the media server needs a
VPS with a domain and port 1935 open (`docs/DEPLOY.md`) — Vercel hosts only
the site — and the internet path should be proved with `pnpm sim` before the
club session. I cannot drive AnyDesk; the README is written so the user can.

---

## 2026-09-03 — /api/health: a deployment doctor that answers while auth is down

The user deployed to Vercel (padel-full.vercel.app, GitHub repo
Elchin-Novruzov/padel-full, root directory var-replay). Every route returned
a bare 500 — the signature of the auth middleware throwing MissingSecret on
each request because AUTH_SECRET never reached the production runtime; the
build doesn't need the secret, so the build was green. Still 500 after their
first env attempt, so instead of guessing at their dashboard:

`GET /api/health` reports presence (booleans, never values; AUTH_URL as
plain text since it is the public address) of AUTH_SECRET, MONGODB_URI and
the MEDIAMTX_* vars, plus the Node version. It is excluded from the
proxy.ts matcher, so it answers even when a broken auth config kills every
other route — that is the whole point. Verified against the local dev
server: reports all vars present.

Vercel env checklist that goes with it: vars scoped to Production, exact
names, redeploy after saving, and a seeded real user (dev@local is disabled
in production builds).

---

## 2026-09-03 — Camera doc gains the pull variant; rack photos identified

The user sent photos of the club rack: a Dahua NVR and a separate Hikvision
PoE switch that all camera cables land on — so the cameras most likely have
their own IPs on the club LAN (good for every option; camera brand still
unconfirmed, the NVR camera list shows model per channel). They asked whether
it would be easier to get the NVR's credentials and have the server fetch the
video instead of configuring push.

Answer captured in `docs/CAMERA_SETUP.md` as new section 2d: MediaMTX can
pull per path (`source: rtsp://...` on the court paths instead of
`source: publisher`), everything downstream unchanged. Requirements and
risks spelled out: static public IP with no CGNAT, a router port forward to
the NVR, a viewer account, and a source-IP firewall restriction to the VAR
server only. Push stays plan A because it needs none of that; pull is the
documented plan B, arguably less work for the installer when the ISP
cooperates.

---

## 2026-09-03 — CLAUDE.md files: the workspace explains itself to a new agent

The user asked for markdown that lets a fresh AI session know what is going
on. Two files, written to complement (not repeat) README/PLAN/COMMIT_LOG:

- **`../CLAUDE.md`** (repo root): the workspace map — var-replay is the
  active project, padel_analytics/inout is the paused in/out CV system with
  its own log and handoff — plus the standing conventions (commit every
  turn, never push, per-project COMMIT_LOG entries, unsure-grades rule,
  keep the August renders).
- **`CLAUDE.md`** (this folder): commands and the dev login, the
  architecture invariants that span files (courts.json ↔ mediamtx.yml,
  proxy.ts PUBLIC_PREFIXES, AutoReload/version, touch sizing in
  globals.css), the paid-for lessons (no function props across the
  server/client boundary, hand-rolled fmtDateTime, anchored media
  gitignore rules, single next dev per folder, .env restart), and the
  browser-driven verification workflow with the curl login.

---

## 2026-09-03 — Stale pages fix themselves: AutoReload on a new build

The user had to clear site data ("cookies") to see changes. Root cause is not
HTTP caching — HTML already goes out `no-cache`, hashed assets are immutable,
and there is no service worker. It is the long-lived page: a courtside phone
or home-screen tablet keeps one tab open for days, background/bfcache restores
never refetch, and the installed web app has no reload button. Clearing
cookies only "worked" because logging out forced a fresh navigation.

**`GET /api/version`** (public, `no-store`) returns the deployed `BUILD_ID`
(read from `.next/BUILD_ID` at runtime; in dev, a boot timestamp — an old
build's BUILD_ID on disk is deliberately ignored there). **`AutoReload`** in
the root layout fetches it on mount, then again whenever the app returns to
the foreground (`visibilitychange`, `pageshow` with `persisted`) and every
5 minutes while visible; a changed id reloads the page, unless a video is
actually playing — then it waits for the next trigger rather than yanking a
replay out from under the referee.

Verified in headless Chrome against the dev server with a mocked version
route: mount stores the id, flipping the mock and firing `visibilitychange`
reloads the page, an unchanged id does not. Endpoint answers 200 logged out.

---

## 2026-09-03 — Whole site walked at phone/tablet sizes; clip and share pages fixed

Asked to make the site responsive for phones and tablets. The console, live
grid and header already were (the two commits below); what remained was to
verify every page, not just the console — and that walk found the clip and
share pages had never rendered at all.

**Bug 1: `/clips/[id]` and `/share/[token]` returned 500.** Both server pages
passed `fileUrl={(camera) => ...}` into the client component `ClipPlayers`;
Next.js forbids function props across the server/client boundary, so the
render threw. Nobody had opened a saved clip before (the DB had none; the one
folder on disk was orphaned). `ClipPlayers` now takes a `fileBase` string and
builds the query itself.

**Bug 3, found while committing: the clips feature was never in git.** The
`.gitignore` line `clips/` (unanchored, and duplicated) matched not only the
saved-media folder but also `app/(dashboard)/clips/` and `app/api/clips/` —
the clips pages and the whole save/list/file/share API existed only on disk.
The media rules are now anchored (`/clips/`, `/recordings/`, `/.mediamtx/`)
and the missing source is committed.

**Bug 2: hydration mismatch on the clip header.** `fmtDateTime` used
`toLocaleString`, and Node and Chrome resolve the default locale differently.
Now a hand-rolled `YYYY-MM-DD HH:mm:ss`, plus `suppressHydrationWarning` on
that line for when the VPS's timezone differs from the viewer's.

**Verification, all of it driven in headless Chrome** (playwright-core +
installed Chrome, dev login via the curl flow, sim recorder running):
login, courts, replay console, live, clips list, clip page and share page at
390×844, 360×740, 844×390, 820×1180 and 1180×820 — zero horizontal overflow
and no page errors anywhere. Interactions, on the phone viewport: ⟲ 10s
loaded real video into both cameras, Play ran, Save cut a clip through the
UI prompt ("Responsive check", left in the DB), the clip and share pages play
it at every size, and both live HLS tiles reached `currentTime > 0`.

---

## 2026-09-03 — Replay page shows video on open

The user opened Replay and got two black tiles saying "Press ⟲ or drag the
timeline"; the picture only appeared after pressing a replay-last button.
Now, as soon as the recorder reports something to show, the page loads the
last 30 seconds by itself and plays them (muted video autoplays). Any later
load, from the buttons or the timeline, starts paused as before. The empty
state reads "Loading the latest video…", or "Waiting for the cameras…" when
the recorder has nothing yet.

---

## 2026-09-03 — Phone sizing tightened, and the layout rendered for real

The user's DevTools screenshot at 390 px showed everything about 1.7× too
big and cut off on the right. Measured against CSS sizes, the layout viewport
was still 390 px (three equal switch buttons of 122 px each) and the frame
showed a magnified 234 px slice: the emulated page was pinch-zoomed, which
Chrome device mode does on Ctrl + wheel and keeps across reloads.

Real bug fixed on the way: the top strip did not wrap at 390 px (pill plus
three buttons need about 470 px), and the court name, the only shrinkable
item, collapsed to nothing. The camera switch now wraps to its own full-width
row under 640 px with equal buttons; the name gets min-w-0 and flex-1.

Compact phone sizing: header 48 px and 40 px controls under 640 px, 32 px
switch buttons, tighter bottom-bar spacing, cameras at least 42dvh. On an
844 px screen the whole console fits without scrolling.

Verification, finally with a browser: Playwright's CLI driving the installed
Chrome (`pnpm dlx playwright screenshot --browser chromium --channel chrome
--device "Pixel 7" --load-storage state.json`, with a session cookie taken
from a curl login). Apple presets default to WebKit and refuse the Chrome
channel, so Pixel 7 portrait, Pixel 7 landscape, Galaxy Tab S4 and a
1280×800 desktop were rendered instead: all four fit, none overflow.

---

## 2026-09-03 — Login: show-password toggle, 30-day option verified, env read lazily

**Show password.** `components/password-field.tsx`, a small client component
inside the otherwise server-rendered login form; plain `name="password"` so
the server action is unchanged.

**"Keep me signed in for 30 days" checked against a production build**, with
the real admin account from Mongo, by decoding the issued session token:
ticked = JWT lifetime 720 h, unticked = 8 h (the cookie itself is always
30 days; the token inside expires first). Wrong password and the dev login
under NODE_ENV=production both leave no cookie. The mechanism is the one the
labeling site uses: `jwt.encode` picks maxAge from the token's `remember`.

**Bug fixed on the way.** `lib/mongodb.ts` captured `MONGODB_URI` at module
load. Next 16 hot-reloads `.env.local` without a restart, so a server started
before the variable existed kept reporting "MONGODB_URI is not set" for every
real login even after the file changed (the dev login still worked, which is
why it looked like an account problem). The URI is now read at connect time.
A running dev server still needs one restart to pick up the new file.

Also learned: Next 16 refuses a second `next dev` in the same folder, so
tests against a production build ran from `.next/standalone` on port 3001
alongside the user's dev server; and curl stores HttpOnly cookies with a
`#HttpOnly_` prefix in its jar, which the first version of the check skipped.

---

## 2026-09-03 — Responsive: phones and tablets are the replay device

The user confirmed the local run works and asked for tablet and phone layouts,
since that is where users will replay from.

**Replay console fills the screen, no page scroll.** The page is a flex
column of exactly `100dvh - var(--app-header)`: top strip, cameras, bottom
bar. Cameras stack in portrait and sit side by side in landscape (Tailwind
`portrait:`/`landscape:` variants, so an iPad held upright also stacks, which
gives each picture more height than side by side would). A "Both / North /
South" switch lets a phone show one camera large; the hidden video stays
mounted so the clock and the loaded blob survive the switch.

**Every control is in a bottom bar within thumb reach**, with safe-area
padding: replay-last buttons, transport, speeds, time, timeline toggle, Save.
They wrap by group on narrow screens. The position slider has a 28 px thumb.
The keyboard hint only shows from `md` up.

**Short landscape phones:** a media query (`max-height: 520px` and landscape)
sets the header height to 0, hides it, and hides the scrub area by default;
the ⌁ button brings the timeline back. Nothing else changes.

**Touch semantics in ZoomPan:** `touch-action: pan-y` while unzoomed (a swipe
scrolls the page, two fingers pinch), `none` once zoomed (a finger pans the
picture). Real double-tap detection on touch pointers, since `dblclick` is
unreliable there; mouse double-click still works. Buttons get
`touch-action: manipulation` (no tap delay), videos block the long-press
callout, the body has `overscroll-behavior: none`.

**Installable.** `app/manifest.ts` (public in proxy.ts), Apple web-app meta,
theme colour, and 192/512 px icons generated with ffmpeg, so a courtside
tablet can run it full screen from the home screen. `pnpm dev:lan` binds the
dev server to the LAN for testing on a phone.

Live grid gets the same fill-the-screen layout; clip pages use the
orientation grid. Not verified on a real device from here (no browser); the
layout logic is CSS and was checked by build only.

---

## 2026-09-02 — Padel VAR scaffolded: cloud replay on the club's own cameras

New folder `var-replay/`, a separate Next.js 16 + TypeScript + MongoDB site,
same stack and login pattern as the labeling site.

**Why this exists.** The in/out CV system missed its deadlines. A replay tool
on the club's existing security cameras is a real product on its own, needs no
hardware, and buys time. The user's constraints: nothing at the club may talk
to their PC, the cameras must be reachable over the internet from anywhere,
and the cameras themselves should push (no relay box). Retention four hours.

**Architecture built.** MediaMTX on a VPS receives RTMP from the cameras,
records fMP4 in one-second parts and fifteen-second segments, deletes after
four hours, and answers time-range requests (`/list`, `/get`). Next.js is the
only thing that talks to it: every video request goes through a route handler
that checks the session and that the camera path is in `config/courts.json`.
Caddy terminates HTTPS. MongoDB Atlas holds users and saved clips.

**What the site does.** Login; courts page with a streaming indicator per
camera from the control API; live tiles over proxied HLS; the replay console
(both cameras on one clock, "replay last 10/30/60 s", timeline of the buffer,
scrub, play/pause, speeds 1× to 0.1×, frame step, keyboard shortcuts, pinch
and wheel zoom with pan); "save this moment" cuts 16 s from every camera into
a kept MP4 and a share link; clips list, clip page, public share page with
Range-capable file serving.

**Simulator.** `pnpm sim` loops two part4 court recordings into the media
server as fake cameras, re-encoded like a security camera (H.264, 25 fps,
4 Mbps CBR, 1 s GOP) with the wall clock burned in, so time alignment can be
checked by eye. `pnpm mediamtx` downloads and runs the server locally with the
same config Docker uses.

**Not in this commit.** WebRTC live (HLS only, a few seconds behind), player
accounts, multi-court branding. Camera brand still unknown, so
`docs/CAMERA_SETUP.md` covers Dahua RTMP push, Hikvision, and an ffmpeg relay.
