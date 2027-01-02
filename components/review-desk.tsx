"use client";

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { CameraPlayer } from "@/lib/replay-player";
import type { CourtCall, CourtPoint } from "./points-strip";
import { Box, Clock3, Crosshair, RotateCcw, Undo2, X } from "lucide-react";
import { useLang, useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/dictionary";
import { translateKnown } from "@/lib/i18n/translate";
import { courtHeaders } from "@/lib/court-screen";
import { atTimeOfDay } from "@/lib/replay-opening";
import { comesTo, endsThere, forThem, onWay, Patience, showing, SILENT_MS, toAsk, waits, type Stretch } from "@/lib/scene-shelf";
import { drawScene, readColors, type OverlayView } from "@/lib/overlay-draw";
import { fmtClock } from "@/lib/time";
import type { OverlayPoint, OverlayStatic } from "@/lib/types";
import { useWhenGone } from "./page-hooks";

type Sample = [number, number, number, boolean, number?];
type Shot = { t: number; kmh?: number; speed_kmh?: number; type?: string; apex_m?: number; net_clearance_m?: number };
/** What the court computer drew for one club camera's picture, in its pixels: the court's lines, a frame round each player
 *  (`slot`: the place on the court, "NL" .. "SR") and where the ball touched the floor or the glass. */
type Drawn = {
  size: [number, number]; lines: OverlayPoint[][];
  boxes: [number, [number, number, number, number, string][]][]; touches: [number, number, number][];
};
/** An end of the court, as the court computer names its two security cameras: "A" the north one, "B" the south one. */
export type End = "A"|"B";
type Scene = {
  /** whose stamps are its time: the camera that is never late. What is drawn on a camera's picture (projections, drawn) is in that camera's own */
  clock?: End;
  t0: number; t1: number; shots?: Shot[]; projections?: { A?: Sample[]; B?: Sample[] };
  people?: unknown[]; contacts?: unknown[]; flights?: unknown[];
  /** more stretches still coming (the court computer grows the 3D; grow and bring write them into this object) */
  more?: boolean;
  /** the club cameras it was made from: from one the ball is an estimate */
  club_cams?: string[];
  drawn?: { A?: Drawn; B?: Drawn };
  version?: number;
  /** a moment's: the one it was made for. Not always the one that was asked for: a 3D that shows it already is the answer */
  at?: number;
};
type Job = { state?: string; scene?: Scene; error?: string; ahead?: number; watch?: boolean; version?: number; more?: boolean; until?: number; from?: number; clock?: End };
/** A moment of the court with no call (2026-12-19, the owner: "I should be able to create the 3D version of it
 *  wherever I want"): the 3D is made from the court's club cameras alone. `source`: the moment on the club camera's
 *  recording clock (seconds, to a tenth: the court computer's time base); `at`: the same moment on this console's
 *  clock (ms). Its key ends in `source`, as a call's ends in its time, so `sourceTime` works for both. */
export type Moment = { moment: true; court: string; run: string; key: string; at: number; source: number };
export type Target = CourtCall | Moment;
export const isMoment = (t: Target): t is Moment => "moment" in t;
export function momentOf(court: string, wall: number, offsetMs: number): Moment {
  const source = Math.round((wall - offsetMs) / 100) / 10;
  return { moment: true, court, run: "moment:" + court, key: `moment:${court}:${source.toFixed(1)}`, at: source * 1000 + offsetMs, source };
}
/** `scene`: a moment's becomes the next one while the picture plays on (follow): always read from here, never kept. */
export type Review = { call: Target; scene: Scene; /** when it came to the page (performance.now()) */ since: number };
type Model = {
  seek: (seconds: number) => void; destroy: () => void; extend?: (scene: Scene) => void;
  /** its loop has begun (sync3d.js gives it back before) */
  ready?: () => boolean;
  /** there is none: it could not be made, or the graphics chip was taken away from the page (often only for a second) */
  lost?: () => boolean;
  /** how it runs on this device */
  figures?: () => Record<string,unknown>;
};
declare global {
  interface Window {
    courtsideModel?: (node: HTMLElement, scene: Scene, key: string) => Model;
    /** makes the page's one 3D ahead of the tap and puts it away (sync3d.js). `now`: somebody waits for it already; null: nobody does any more */
    courtsideWarm?: (scene: Scene | null, now?: boolean) => void;
  }
}
let loadingModel: Promise<void> | undefined, heard = 0;
/** The court website's 3D program: sync3d.js, and the court3d.js that it takes in. Both are fetched as plain files first, at the same time: a browser may keep
 *  in mind that a part of a program could not be had, and then no "Try again" brings it; and it waits for one for as long as the line is open. */
const PROGRAM = ["/court/static/sync3d.js","/court/static/court3d.js"], PROGRAM_MS = 10_000, QUIET_MS = 1500;
async function fetchModel(ms:number,cache?:RequestCache){
  const signal=AbortSignal.timeout(ms);
  heard=performance.now();
  await Promise.all(PROGRAM.map(async file=>{
    const res=await fetch(file,{signal,cache});
    if(!res.ok || !res.body)throw Error("Court computer unavailable");
    for(const r=res.body.getReader();!(await r.read()).done;)heard=performance.now();
  }));
  await new Promise<void>((resolve,reject)=>{
    const script=document.createElement("script"), no=()=>{ script.remove(); reject(Error("Court computer unavailable")); };
    script.type="module"; script.src=PROGRAM[0];
    script.onload=()=>resolve(); script.onerror=no; signal.onabort=no;
    document.head.append(script);
  });
}
const keepModel = (p:Promise<void>) => { const mine:Promise<void>=loadingModel=p.catch(e=>{ if(loadingModel===mine)loadingModel=undefined; throw e; }); return mine; };
/** `waits`: somebody waits for it. A request may hang on a line that was dead when it was made, for as long as nobody asks again: where nothing has been heard for a while (`heard`), it is asked for
 *  once more beside it, less and less often, and the first that comes is taken. One from before the tap that fails gets another try too. ("reload": else the browser lets a request wait for the one
 *  before it for the same file.) */
function loadModel(waits=false){
  const was=loadingModel, one=was ?? keepModel(fetchModel(PROGRAM_MS));
  if(!waits || window.courtsideModel)return one;
  const until=performance.now()+PROGRAM_MS;
  const again=async(before:Promise<void>,quiet:number,old:boolean):Promise<void>=>{
    let failed=false;
    before.catch(()=>{ failed=true; });
    while(!failed && performance.now()-heard<quiet)await new Promise(r=>setTimeout(r,100));
    if(window.courtsideModel)return;
    const left=until-performance.now();
    if((failed && !old) || left<=0)throw Error("Court computer unavailable");
    const next=fetchModel(left,"reload");
    return Promise.any([next,again(next,2*quiet,false)]);
  };
  return keepModel(Promise.any([one,again(one,QUIET_MS,!!was)]));
}
/** The stages of making a 3D, by the court computer's word: a dictionary key (`rd.stage.*`) to show it in the
 *  visitor's language. */
const stage: Record<string,Key> = {
  queued:"rd.stage.queued", starting:"rd.stage.starting", waiting:"rd.stage.waiting",
  fetching:"rd.stage.fetching", analysing:"rd.stage.analysing", finishing:"rd.stage.finishing",
  // (the first seconds are here, and somebody stands at the ones that come next)
  ready:"rd.stage.analysing",
};
/** ... and how much of the waiting picture is lit by then (CourtParts); the stages before these: the faint court. */
const STEP: Record<string,number> = { fetching:1, analysing:2, finishing:3 };
const id = (call: Target) => call.run+"/"+call.key;
const sourceTime = (call: Target, wall: number) => Number(call.key.split(":").at(-1)) + (wall-call.at)/1000;
const asked = (call:Target):Record<string,string> =>
  isMoment(call) ? {court:call.court,at:call.source.toFixed(1)} : {game:call.run ?? "",key:call.key};
/** Which of the court computer's two drawings belongs on a club camera: one for each end of the court. The third to ninth
 *  security cameras (`<court>-cam3` ..) have none. */
export const drawnOn = (path:string):End|null => path.endsWith("-south") ? "B" : path.endsWith("-north") ? "A" : null;

/** However it ends, `more` ends with it: a picture at the end of these seconds waits for as long as there are more to come. */
async function grow({scene,call}:Review,signal:AbortSignal,said:()=>void){
  const of={heard:performance.now()};
  while(scene.more && !signal.aborted){
    const d=(await answer(()=>get({...asked(call),after:"ready:"+(scene.version??1)}),of,signal))?.d;
    if(signal.aborted)return;
    if(d?.state==="ready" && d.scene && (d.version??1)>(scene.version??1))Object.assign(scene,d.scene);
    scene.more=d?.state==="ready" && !!d.more;
    said();
    if(scene.more && !d!.watch)await pause(1500);
  }
}
/** The court computer adds seconds before and after a call's first ones. While its 3D or the drawings are on the page (`on`) they are fetched here, into this same
 *  scene, also where the 3D itself could not be shown; and each time the page looks again (`grew`): nobody else tells a picture that stands there. (A moment's
 *  are fetched by follow.) */
export function useGrowing(review:Review|null,on:boolean,grew:()=>void){
  const [,setGrown]=useState(0), more=useEffectEvent(()=>{ setGrown(n=>n+1); grew(); });
  useEffect(()=>{
    if(!on || !review || isMoment(review.call))return;
    const ctrl=new AbortController();
    void grow(review,ctrl.signal,()=>more());
    return ()=>ctrl.abort();
  },[review,on]);
}

/** After `ms`, in a moment when the page has nothing else to do; `most`: and where there is none for so long, all the same. */
const spare = (f:()=>void,ms:number,most?:number) => setTimeout(()=>{ if("requestIdleCallback" in window)requestIdleCallback(f,most ? {timeout:most} : undefined); else setTimeout(f,200); },ms);
/** The 3D itself is made now (`gone`: there is something else to do by then). */
function warm(scene:Scene,gone:()=>boolean){
  spare(()=>{ if(!gone())void loadModel().then(()=>{ if(!gone())window.courtsideWarm?.(still(scene)); }).catch(()=>{}); },WARM_MS);
}
const WARM_MS = 500;
/** The court with nobody in it: nearly all of the work of a 3D, and the same for every moment and every call (sync3d.js puts the next one's players and ball into it). */
const EMPTY:Scene = {t0:0,t1:1};
/** Has somebody had a 3D open on this device? (sync3d.js writes it down) */
const opened = () => { try { return localStorage.getItem("padel_3d_used")==="1"; } catch { return false; } };
/** Somebody looks at the replay, and nobody has tapped (`gone`: somebody has): the 3D's program is fetched and read, and on the court's own screen, and where a 3D was open before, the court is built too,
 *  in small steps with air between them, also while the picture plays. (2 January 2027, the first tap on the court's own screen: 10.7 s. The seconds were there; then the program came, and then
 *  it built the court.) */
const AHEAD_MS = 1500;
function ahead(screen:boolean,gone:()=>boolean){
  spare(()=>void loadModel().then(()=>{ if((screen || opened()) && !gone())window.courtsideWarm?.(EMPTY); }).catch(()=>{}),AHEAD_MS,3000);
}
/** The 3D's place on the page (CourtModel): is it there (not when the 3D is closed, in full screen, or when this page was left), and does it have something to show yet? */
const pane = { on:false, has:false };
/** Somebody waits there, and the seconds of this moment are still on their way: the program comes meanwhile, and the court is built. One frame and a breath first: the waiting picture is on the
 *  glass before a weak device has its hands full. */
function build(){
  void loadModel(true).then(()=>{ requestAnimationFrame(()=>setTimeout(()=>{ if(pane.on && !pane.has)window.courtsideWarm?.(EMPTY,true); })); }).catch(()=>{});
}
const API = "/court/api/calls/3d", KEEP = 16;
/** What the open 3D gets: a copy (it writes into it), and nothing for it to fetch (follow and useGrowing do). */
const still = (scene:Scene):Scene => ({...scene,more:false});
/** A place where nothing could be made is not asked for again so soon: not made yet, the court computer does not answer, no recording, or it failed. */
const LATER_MS = { none: 1500, away: 5000, video: 6000, failed: 20000 };
/** ... and a recording that is missing is looked for again by itself only so near to now: the newest pictures may still be on their way. */
const NEW_S = 40;
/** (a word that would be gone at once is not said) */
const SAY_AFTER_MS = 250;
/** No answer: it is asked again after so long; and an answer that has begun is here within this time (a 3D is some hundred kB, on a phone's line too). */
const AGAIN_MS = 1500, BODY_MS = 20_000;
/** So long is a call's 3D waited for. */
const CALL_MS = 240_000;
/** A call's 3D will go so far beyond the call, in whatever order its pieces are made (EXTEND in the court computer's quick3d.py), while more of it is to come. */
const CALL_END_S = 6.5;
/** The first and the last picture of a recording are a little inside what was asked for: a moment so near to a 3D is in it. */
const EDGE_S = 0.5;

const pause = (ms:number)=>new Promise(r=>setTimeout(r,ms));
type Ask = [url:string,init:RequestInit];
const post = (body:Record<string,unknown>):Ask => [API,{method:"POST",headers:{...courtHeaders(),"Content-Type":"application/json"},body:JSON.stringify(body)}];
const get = (query:Record<string,string>):Ask => [API+"?"+new URLSearchParams(query),{headers:courtHeaders()}];
/** One question to the court computer; null when no answer of its own has come (nobody there, a dead line, a page of the server in between). */
async function hear([url,init]:Ask,signal:AbortSignal):Promise<{status:number;d:Job}|null>{
  const one=new AbortController(), stop=()=>one.abort();
  let late=setTimeout(stop,SILENT_MS);
  signal.addEventListener("abort",stop);
  try{
    const res=await fetch(url,{...init,cache:"no-store",signal:one.signal});
    clearTimeout(late); late=setTimeout(stop,BODY_MS);
    const d=await res.json() as Job|null;
    return res.status<500 && d && (d.state || res.status!==200) ? {status:res.status,d} : null;
  }catch{ return null; }
  finally{ clearTimeout(late); signal.removeEventListener("abort",stop); }
}
/** The same until an answer comes: a website that starts again, a phone that changes its network, are back in some seconds. Null when it has been silent
 *  for SILENT_MS (`heard`: when it last said something). */
async function answer(ask:()=>Ask,of:{heard:number},signal:AbortSignal){
  while(!signal.aborted){
    const a=await hear(ask(),signal);
    if(a){ of.heard=performance.now(); return a; }
    if(performance.now()-of.heard>=SILENT_MS)break;
    await pause(AGAIN_MS);
  }
  return null;
}

/** The seconds of a court asked for at one moment (`at`): on their way, or here (`scene`). `state`, `step`, `ahead`, `heard`: what the court computer said
 *  last, and when. `quiet`: asked for once more while the picture plays on where nothing could be made: it says nothing, and holds nothing, before
 *  something is found. */
type Kept = Stretch & { court:string; at:number; ctrl:AbortController|null; asked:boolean; quiet:boolean; scene?:Scene; state:string; step:number; ahead:number; heard:number };
export type How = { playing:boolean; rate:number; /** Drawings or the 3D is on: somebody waits */ wanted:boolean; /** tapped just now */ again?:boolean };
/** What the page says to somebody who waits: that it is being made, and how far it is (`step`, CourtParts); or why there is none (`retry`: another tap may help). */
export type Said = { text:string; making:boolean; step:number; retry:boolean };
const NOTHING:Said = {text:"",making:false,step:0,retry:false};
/** One tap on 3D, for the court's website: whether it was there already, when its seconds were on this page (`came`: before the tap, or after it; the rest is the page's own work) and when its first
 *  picture stood there, how long it has played since. */
type Tap = { court:string; at:number; there:boolean|null; came:number; drawn:number|null; played:number; figures:()=>Record<string,unknown>|undefined; told:boolean };
/** ... told once a showing, after ten seconds of playing or when the 3D is closed. Nothing waits for it. */
const SEEN_MS = 10_000;
function tellSeen(tap:Tap|null){
  if(!tap || tap.told || tap.drawn===null)return;
  tap.told=true;
  void fetch("/court/api/3d/seen",{method:"POST",keepalive:true,headers:{...courtHeaders(),"Content-Type":"application/json"},
    body:JSON.stringify({...tap.figures(),from:"replay",court:tap.court,tap_ms:Math.round(tap.drawn-tap.at),
      data_ms:Math.round(Math.max(0,tap.came-tap.at)),made:tap.there?"there":"made"})}).catch(()=>{});
}

// Only a button handler starts an analysis that somebody waits for. Where somebody looks at the replay, the court computer is
// told (`follow`): it makes those seconds only when it has room, and the tap that may follow finds them here.
// `screen`: it is the court's own touch screen.
export function useCallReview(screen=false) {
  const T = useT(), lang = useLang();
  const [review,setReview] = useState<Review|null>(null);
  const [said,setSaid] = useState(NOTHING);
  const [clocks,setClocks] = useState<Record<string,End>>({});
  const [,setTurn] = useState(0);
  const work = useRef<{key:string; at:number; ctrl:AbortController; heard:number}|null>(null);
  const cache = useRef(new Map<string,Scene>());
  const shelf = useRef<Kept[]>([]);
  const shown = useRef<Review|null>(null);
  /** the 3D whose first picture is on the page (or that cannot be drawn) */
  const drawn = useRef<Review|null>(null);
  const wanted = useRef<Moment|null>(null);
  const last = useRef<{m:Moment;how:How;now:number}|null>(null);
  const later = useRef<{at:number;until:number;/** nothing is recorded after it: only the asking ahead rests, not a moment that nothing shows */end?:boolean;
    /** nor is it asked for where the picture has played on to */wide?:boolean}>({at:0,until:0});
  const failed = useRef<{at:number;text:string;retry:boolean}|null>(null);
  const patience = useRef(new Patience());
  /** what was said last, since when something is being made, the timer of the first word about it, and the one that asks again */
  const told = useRef(NOTHING), begun = useRef(0), word = useRef<number|undefined>(undefined), once = useRef<number|undefined>(undefined);
  const refused = useRef(false);
  const tap = useRef<Tap|null>(null);
  /** this page was left; when the 3D was made ahead last */
  const left = useRef(false), soonAt = useRef(-Infinity);
  useEffect(()=>{
    const all=shelf;
    left.current=false;
    return ()=>{ left.current=true; work.current?.ctrl.abort(); for(const k of all.current)k.ctrl?.abort(); clearTimeout(word.current); clearTimeout(once.current); };
  },[]);
  function show(r:{call:Target;scene:Scene}|null){ const is=r && {...r,since:performance.now()}; shown.current=is; setReview(is); }
  function say(text:string,making=false,step=0,retry=false){
    const now=performance.now();
    if(!making || !told.current.making)begun.current=now;
    told.current={text,making,step,retry};
    clearTimeout(word.current);
    const early=making ? begun.current+SAY_AFTER_MS-now : 0;
    if(early>0)word.current=window.setTimeout(()=>setSaid(told.current),early);
    const is=early>0 ? {...told.current,text:""} : told.current;
    setSaid(was=>was.text===is.text && was.making===is.making && was.step===is.step && was.retry===is.retry ? was : is);
  }
  const of=(court:string)=>shelf.current.filter(k=>k.court===court);
  /** A call's own 3D is one more stretch on the picture's way: as long as the picture is in it, it stays. */
  function callsOwn(m:Moment):Stretch|null{
    const r=shown.current;
    if(!r || isMoment(r.call))return null;
    const off=m.source-sourceTime(r.call,m.at), {t0,t1,more}=r.scene;
    const s={t0:t0+off,t1:t1+off,more,until:sourceTime(r.call,r.call.at)+CALL_END_S+off};
    return comesTo(s,m.source) ? s : null;
  }
  /** The picture's own 3D: the one on the shelf that shows this moment comes onto the screen, or takes over from the one before. */
  function put(m:Moment):boolean{
    const now=shown.current, all=of(m.court);
    const k=showing(all,m.source,all.find(x=>x.scene===now?.scene));
    if(!k?.scene)return false;
    if(now && isMoment(now.call) && now.call.court===m.court && Math.abs(sourceTime(now.call,m.at)-m.source)<.06){
      if(now.scene!==k.scene){ now.scene=k.scene; now.since=performance.now(); setTurn(n=>n+1); }
    }else show({call:m,scene:k.scene});
    return true;
  }
  /** It is not for this page any more. At once: its question ends a moment later, and until then it would be taken for one that is on its way. What of it is here stays. */
  function letGo(k:Kept){
    k.ctrl?.abort(); k.ctrl=null; k.more=false;
    if(k.scene)k.scene.more=false;
    if(k.empty)shelf.current=shelf.current.filter(x=>x!==k);
  }
  /** The page has a picture of this court, and a 3D may be tapped. Once a minute: what could not be had is tried again, and what is there already costs nothing. */
  function soon(){
    if(performance.now()-soonAt.current<60_000)return;
    soonAt.current=performance.now();
    ahead(screen,()=>left.current || pane.on);
  }
  /** Somebody looks at this moment, or the picture plays through it: what shows it is put on the picture (`wanted`), what is missing is
   *  asked for, and the seconds after the last ones before those end. Nothing on the page says so unless somebody waits. */
  function follow(m:Moment,how:How){
    const t=m.source, now=performance.now(), was=last.current, w=work.current;
    fetchParts(); soon();
    last.current={m,how,now}; wanted.current=how.wanted ? m : null;
    // (a call's 3D is being made for somebody. Where the picture has left the call, it is for nobody any more)
    if(w && t>w.at-15 && t<w.at+8)return;
    stop();
    // did the picture play up to here (or was it moved by a picture, by a second), or has somebody put it here?
    const on=was && was.m.court===m.court ? t-was.m.source : Infinity;
    const ran=!how.again && !!was && on>-1.5 && on<1.5+(was.how.playing?(now-was.now)/1000*was.how.rate:0);
    if(!ran){ patience.current.again(); failed.current=null; }
    const all=of(m.court), own=callsOwn(m), way:Stretch[]=own?[...all,own]:all;
    // (a call's own 3D that has not come to this moment keeps none away that shows it)
    const there=how.wanted && ((!!own && !!showing([own],t)) || put(m)), coming=all.filter(k=>k.ctrl && comesTo(k,t));
    if(how.again && tap.current?.there===null && (there || coming.length))tap.current.there=there;
    // (what is on its way for the place it left is not for this page any more: the court computer goes on with what somebody waits for)
    for(const k of all)if(k.ctrl && !onWay(way,k,t))letGo(k);
    if(refused.current && !how.again)return tell();
    if(how.wanted)for(const k of all)if(k.ctrl && !k.asked){
      // it is being made already, for nobody: from now on for somebody, or not for this page
      // (said until it is heard: lost once, the 3D stood in the row for what nobody waits for, and came 50 s after the tap)
      if(forThem(k,t,there,k.step>0 || !k.empty)){ k.asked=true; void answer(()=>post({court:m.court,at:k.at.toFixed(1),on:how.playing}),k,k.ctrl.signal); }
      else letGo(k);
    }
    const left=of(m.court), at=toAsk(own?[...left,own]:left,t,how.playing,how.rate,ran), tenth=Math.round((at??0)*10)/10, l=later.current;
    const rests=at!==null && !how.again && Date.now()<l.until && (Math.abs(at-l.at)<3 || (!!l.wide && ran)) && !(l.end && at===t);
    // (not while this very question is open: what comes before a hole of both cameras ends where the last one does, and it was asked for at every look)
    if(at!==null && !rests && !left.some(k=>k.ctrl && k.empty && k.at===tenth))void bring(m.court,tenth,how,at!==t,ran && at===t && !!failed.current);
    // (there is none of the second before: that says nothing of this one)
    else if(rests && how.wanted && !how.playing && !there && failed.current?.at!==tenth){ clearTimeout(once.current); once.current=window.setTimeout(again,l.until-Date.now()+50); }
    tell();
  }
  /** The same moment once more, for a picture that stands: nobody else asks for it. */
  function again(){
    const l=last.current;
    if(l && wanted.current && !l.how.playing)follow(l.m,{...l.how,again:false});
  }
  /** What there is to say to somebody who waits: nothing where it is there; how far the court computer is with it; why there is none. (That one stays
   *  while the picture only plays on, until another 3D is there or really on its way.) */
  function tell(){
    const w=wanted.current, f=failed.current;
    if(work.current)return;
    if(!w){ if(told.current.making)say(""); return; }
    const t=w.source, all=of(w.court), own=callsOwn(w);
    if(showing(own?[...all,own]:all,t)){
      if(f && t>f.at+1)failed.current=null;
      return say("");
    }
    const k=all.find(x=>x.ctrl && !x.quiet && comesTo(x,t));
    if(k)say(T(stage[k.state]||"rd.finding")+(k.ahead?" · "+T("rd.ahead",{n:k.ahead}):""),true,k.step);
    else if(own)say(T(stage.analysing),true,2);
    else say(f?.text??"",false,0,f?.retry);
  }
  /** The court computer's own sentence about what it cannot do, where this page knows it in the visitor's language. */
  function theirs(why?:string){
    const s=why ? translateKnown(lang,why) : "";
    return s && (lang==="en" || s!==why) ? s : T("rd.cannotMoment");
  }
  /** Asks the court computer for the seconds round `at`, and hears of them until the last ones are here. */
  async function bring(court:string,at:number,how:How,next:boolean,quiet:boolean){
    const ctrl=new AbortController(),signal=ctrl.signal;
    let k:Kept={court,at,ctrl,asked:how.wanted,quiet,state:"",step:0,ahead:0,heard:performance.now(),t0:at-.6,t1:at-.6,until:at+(how.playing?23:5),empty:true};
    // (the picture has gone somewhere else: from now on the court computer takes everything that this page asked for before as left, quick3d._looks, and so must the page. Back there
    // it is asked for anew: it waited for the old question, and that 3D was made after everybody else's)
    if(!next)for(const x of of(court))if(x.ctrl)letGo(x);
    shelf.current.push(k);
    /** `passes`: it is asked for again by itself, also where the picture stands */
    const cannot=(text:string,ms:number,is:{retry?:boolean;wide?:boolean;passes?:boolean}={})=>{
      later.current={at,until:Date.now()+ms,wide:is.wide};
      failed.current={at,text,retry:!!is.retry};
      clearTimeout(once.current);
      if(is.passes)once.current=window.setTimeout(again,ms+50);
    };
    const noVideo=()=>cannot(T("rd.noFootageMoment"),LATER_MS.video,{passes:Date.now()/1000-at<NEW_S});
    try{
      for(let knows="",lost=0,first=true;;first=false){
        const a=await answer(()=>knows ? get({court,at:k.at.toFixed(1),after:knows})
          : post({court,at:k.at.toFixed(1),on:how.playing,...(k.asked?{}:{soon:"make"}),...(next?{next:true}:{})}),k,signal);
        if(signal.aborted)return;
        if(!a)return cannot(T("rd.courtDownVideo"),LATER_MS.away,{retry:true,wide:true,passes:true});
        const d=a.d;
        // (its website began anew, and knows nothing of what this page asked before)
        if(a.status===404 && knows && k.asked && lost++<3){ knows=""; continue; }
        // (what nobody waits for: it keeps only the newest place that anybody looks at, and two people took it from each other)
        if(a.status===404 && knows && !k.asked){ later.current={at,until:Date.now()+LATER_MS.none}; return; }
        // (at 2x the next seconds are asked for so early that they may not have happened yet: once more in a moment, and not a word about it)
        if(a.status===404 && next){ later.current={at,until:Date.now()+LATER_MS.none}; return; }
        if(a.status!==200){
          refused.current=[401,403,409].includes(a.status);
          return cannot(a.status===401 || a.status===403 ? T("rd.signIn") : theirs(d.error),LATER_MS.failed,{wide:true});
        }
        refused.current=false;
        if(d.clock)setClocks(was=>was[court]===d.clock ? was : {...was,[court]:d.clock!});
        if(first && how.again && tap.current?.there===null)tap.current.there=d.state==="ready";
        if(d.state==="none"){
          // (to "make it when there is room"; somebody has tapped since)
          if(k.asked && !how.wanted && lost++<3){ knows=""; continue; }
          later.current={at,until:Date.now()+LATER_MS.none}; return;
        }
        if(d.state==="failed")return d.error==="no_footage" ? noVideo() : cannot(T("rd.failedMoment"),LATER_MS.failed,{retry:true,wide:true});
        if(d.state==="ready" && d.scene){
          // (asked for one moment, answered with the 3D round it: that one may be on the shelf already)
          const sc=d.scene, mid=sc.at ?? at, same=shelf.current.find(x=>x!==k && x.court===court && x.scene && x.scene.at===mid);
          if(same){
            if(k.empty)shelf.current=shelf.current.filter(x=>x!==k);
            if(same.ctrl){ later.current={at,until:Date.now()+LATER_MS.none}; return; }
            k=Object.assign(same,{ctrl,asked:k.asked || same.asked,heard:k.heard});
          }
          // (version: the drawings on the picture look at it to see that there is more. One that begins anew is shorter at first: the longer one stays)
          if(!k.scene)k.scene=sc;
          else if(sc.t1-sc.t0>k.scene.t1-k.scene.t0-.05)Object.assign(k.scene,sc);
          k.scene.version=d.version??1;
          const {t0,t1}=k.scene, w=wanted.current, came=!!w && w.court===court && comesTo(k,w.source);
          Object.assign(k,{at:mid,from:d.from,until:d.until ?? k.until,t0:mid<t0 && mid>t0-EDGE_S?mid:t0,t1:mid>t1 && mid<t1+EDGE_S?mid:t1,more:!!d.more,empty:false,quiet:false,state:d.state,step:2,ahead:0});
          turned(court,k);
          // (it was coming to this moment, and the court computer has found that it cannot, one camera has a hole there: that gets one of its own)
          if(came && d.more && !comesTo(k,w.source))again();
          if(!d.more){
            // (the recording ends there: the same seconds came once more, and nothing after them. The picture goes on behind the hole, and asks there)
            if(next && endsThere(t1,at)){ noVideo(); later.current.end=true; }
            // (only the one that was made for this very moment can say so, or the last word at once. Any other one: again() asks for its own)
            else if(!next && (mid===at || first) && !showing([k],at))noVideo();
            return;
          }
        }else{
          Object.assign(k,{until:d.until ?? k.until,state:d.state,step:Math.max(k.step,STEP[d.state??""]??0),ahead:d.ahead??0});
          if(k.step>1)k.quiet=false;
          tell();
        }
        knows=d.state==="ready"?"ready:"+(k.scene?.version??1):d.state!;
        if(!d.watch)await pause(450);
      }
    }finally{
      const on=!signal.aborted;
      // (let go before, it may be another question's by now)
      if(k.ctrl===ctrl)letGo(k);
      if(on){ tell(); again(); setTurn(n=>n+1); }
    }
  }
  /** Seconds have come. */
  function turned(court:string,k:Kept){
    const w=wanted.current;
    // (at once, not at the next look: the picture may be standing there)
    const own=w && callsOwn(w);
    if(w && w.court===court && showing([k],w.source) && !(own && showing([own],w.source)))put(w);
    else if(!w && k.scene && last.current && !last.current.how.playing)warm(k.scene,()=>left.current || pane.on || wanted.current!==null || !!last.current?.how.playing);
    if(shelf.current.length>KEEP){
      const old=shelf.current.find(x=>!x.ctrl && x.scene!==shown.current?.scene && x!==k);
      if(old)shelf.current=shelf.current.filter(x=>x!==old);
    }
    tell(); setTurn(n=>n+1);
  }
  /** Does the playing picture stand still at this moment, until its drawings or its 3D are here? (asked ten times a second; `pane`: the 3D is open) */
  function holds(m:Moment,rate:number,pane:boolean):boolean{
    const now=performance.now(), p=patience.current;
    if(work.current)return p.holds(true,false,work.current.heard,now);
    if(!wanted.current && !pane)return false;
    const all=of(m.court).filter(k=>!k.quiet), own=callsOwn(m), way:Stretch[]=own?[...all,own]:all;
    // (its seconds are here, and a weak device is still at work on its first picture)
    const built=!pane || !shown.current || drawn.current===shown.current, shows=!!showing(way,m.source);
    const heard=Math.max(0,...all.filter(k=>k.ctrl).map(k=>k.heard),own?.more || !built ? now : 0);
    return p.holds(waits(way,m.source,rate,p.waiting) || (shows && !built),shows && built,heard,now);
  }
  function stop(){ work.current?.ctrl.abort(); work.current=null; }
  function clear(){
    stop(); wanted.current=null; failed.current=null; patience.current.again(); clearTimeout(once.current);
    say(""); show(null);
  }
  /** The 3D of a call. */
  async function request(call: CourtCall | undefined, model: boolean) {
    if(!call?.run){clear();say(T("rd.select"));return;}
    if(model) void loadModel().catch(()=>{});
    const key=id(call);
    // Opening the 3D pane during tracking reuses the same job and subscription.
    if(work.current?.key===key)return;
    clear();
    const saved=cache.current.get(key);
    if(saved){if(tap.current)tap.current.there??=true;show({scene:saved,call});return;}
    const ctrl=new AbortController(),signal=ctrl.signal,mine={key,at:Number(key.split(":").at(-1)),ctrl,heard:performance.now()};
    work.current=mine;
    say(T("rd.finding"),true);
    const params=asked(call), until=performance.now()+CALL_MS;
    let knows:string|null=null, lost=0, step=0;
    const cannot=(text:string,retry=false)=>{ work.current=null; failed.current={at:mine.at,text,retry}; say(text,false,0,retry); };
    while(performance.now()<until){
      const a=await answer(()=>knows===null ? post(params) : get({...params,...(knows?{after:knows}:{})}),mine,signal);
      if(signal.aborted)return;
      if(!a)return cannot(T("rd.courtDownVideo"),true);
      const d=a.d;
      if(a.status===404 && knows!==null && lost++<3){knows=null;continue;}
      if(a.status!==200)return cannot(a.status===403 || a.status===401?T("rd.signIn"):a.status===404?T("rd.callGone"):T("rd.unavailableCall"));
      if(knows===null && tap.current)tap.current.there??=d.state==="ready";
      if(d.state==="ready" && d.scene){
        if(cache.current.size>=KEEP)cache.current.delete(cache.current.keys().next().value!);
        cache.current.set(key,d.scene);
        work.current=null;show({scene:d.scene,call});say("");
        return;
      }
      // A previous court controller returns only status for a saved 3D view.
      // Read its scene right away instead of sleeping for the next poll.
      if(d.state==="ready"){
        if(knows!==null)return cannot(T("rd.unavailableCall"));
        knows="";say(T(stage.finishing),true,3);continue;
      }
      if(d.state==="failed")return cannot(T(d.error==="no_footage"?"rd.noFootageMoment":"rd.failedMoment"),d.error!=="no_footage");
      step=Math.max(step,STEP[d.state??""]??0);
      say(T(stage[d.state??""]||"rd.finding")+(d.ahead?" · "+T("rd.ahead",{n:d.ahead}):""),true,step);
      // A watch holds the GET until the stage changes. Older court servers
      // still use the original polling interval.
      knows=d.watch ? d.state! : "";
      if(!knows)await pause(450);
    }
    cannot(T("rd.stillCall"),true);
  }
  /** 3D was tapped, at a moment or on a call. */
  function tapped(court:string){
    tellSeen(tap.current);
    tap.current={court,at:performance.now(),there:null,came:0,drawn:null,played:0,figures:()=>undefined,told:false};
    if(pane.on)build();                   // (else its place comes onto the page now, and does it)
  }
  const drew=(r:Review)=>{ drawn.current=r; };
  return {review,said,busy:said.making,message:said.text,clocks,tap,request,follow,holds,clear,soon,tapped,drew,grew:again};
}

/** The court while its 3D is being made: finished pictures of one size (scripts/court-wait.mjs draws them) laid over each other. The faint court; its floor
 *  and lines once the video of the moment is being brought; net and glass while players and ball are looked for; they themselves when the 3D is put together.
 *  Each comes with a slow light, the newest one breathes while that step goes on, and nothing else moves. Only their opacity changes, by the browser's own hand
 *  (Web Animations, on layers the graphics chip has already): nothing is painted again, and it goes on while the page itself is busy building the 3D. Keep it so:
 *  with movement inside a drawing the court's screen painted the page on every frame and showed black and coloured squares (2026-12-25). */
const PARTS = ["far","floor","glass","play"] as const;
const LIGHT_MS = 800, BREATH_MS = 3000, BREATHS = 40, DIM = .58;
/** From the light it has now to all of it or none, after `delay`; then, if it `breathes`, a little less and back again, for two minutes at the most. On a device
 *  set to less motion it is there, or not. */
function light(el:HTMLElement,on:boolean,breathes:boolean,ms=LIGHT_MS,delay=0):Animation|undefined{
  const from=Number(getComputedStyle(el).opacity), to=on?1:0;
  for(const a of el.getAnimations?.()??[])a.cancel();
  el.style.opacity=String(to);
  if(!el.animate)return;
  if(matchMedia("(prefers-reduced-motion: reduce)").matches)return delay ? el.animate([{opacity:from},{opacity:from}],delay) : undefined;
  const path=[from,to,...(breathes?Array.from({length:2*BREATHS},(_,i)=>i%2?1:DIM):[])], all=ms+(path.length-2)*BREATH_MS/2;
  return el.animate(path.map((opacity,i)=>({opacity,offset:i?Math.min(1,(ms+(i-1)*BREATH_MS/2)/all):0,easing:"ease-in-out"})),{duration:all,delay,fill:"backwards"});
}
const partOf = (name:string,n:2|3)=>`/court-wait/${name}-${n}x.webp`, sizes=(name:string)=>`${partOf(name,2)} 2x, ${partOf(name,3)} 3x`;
/** They are here before somebody taps. */
let fetched=false;
function fetchParts(){
  if(fetched)return;
  fetched=true;
  for(const p of PARTS){ const i=new Image(); i.fetchPriority="low"; i.srcset=sizes(p); }
}
function CourtParts({step}:{step:number}){
  const box=useRef<HTMLSpanElement>(null);
  useLayoutEffect(()=>{
    for(const [i,el] of [...box.current!.children].entries())if(i<=step || (el as HTMLElement).style.opacity)light(el as HTMLElement,i<=step,i===step);
  },[step]);
  return <span className="rd-court-art" aria-hidden="true" ref={box}>
    {/* eslint-disable-next-line @next/next/no-img-element -- finished pictures of our own, in the two sizes they are needed in */}
    {PARTS.map(p=><img key={p} alt="" src={partOf(p,2)} srcSet={sizes(p)} width={400} height={220} draggable={false}/>)}
  </span>;
}

/** What stands beside a 3D that is being made: how far it is, one sentence, and how long it has taken. The timer counts the visitor's own wait and never
 *  guesses when it ends. Not seen at all for the first quarter of a second: what was made before the tap is there by then. `gone`: the 3D is there, and this
 *  goes out over it. */
export function FlightWait({message,step,compact=false,gone=false,onGone}:{message:string;step:number;compact?:boolean;gone?:boolean;onGone?:()=>void}){
  const T=useT();
  const [seconds,setSeconds]=useState(0);
  const box=useRef<HTMLDivElement>(null), out=useRef(onGone);
  useEffect(()=>{out.current=onGone;},[onGone]);
  useEffect(()=>{
    const start=performance.now();
    const timer=setInterval(()=>setSeconds(Math.floor((performance.now()-start)/1000)),1000);
    return ()=>clearInterval(timer);
  },[]);
  useLayoutEffect(()=>{
    const el=box.current!;
    if(!gone){ light(el,true,false,300,el.style.opacity?0:SAY_AFTER_MS); return; }
    const a=light(el,false,false,300);
    if(!a){ out.current?.(); return; }
    a.onfinish=()=>out.current?.();
    return ()=>{a.onfinish=null;};
  },[gone]);
  return <div className={compact?"rd-wait rd-compact":"rd-wait"} ref={box}>
    <CourtParts step={step}/>
    <div className="rd-progress">
      <span role="status" aria-live="polite" aria-atomic="true">{message}</span>
      <span className="rd-elapsed" aria-hidden="true">{seconds ? T("rd.elapsed",{time:elapsed(seconds*1000)}) : ""}</span>
    </div>
  </div>;
}

/** Where the video is against the 3D: in it, before it, or after its end (2026-12-19, the owner: "after it finishes, ask to load more or close"). */
type Side = "in"|"before"|"after";
const TURN_MS = 5000;
/** A graphics chip that was taken away is often given back within a second or two, and the 3D goes on by itself. */
const LOST_MS = 3000;
type PaneProps = {
  review:Review|null; clock:()=>number|null; said:Said;
  /** the picture plays (also while it waits), and whether it waits at this moment */
  playing:boolean; held:boolean;
  tap:RefObject<Tap|null>; drew:(r:Review)=>void;
  retry:()=>void; here?:()=>void; close?:()=>void; back?:()=>void; camera:string; plain?:boolean;
};
function CourtModel({review,clock,said,playing,held,tap,drew,retry,here,close,back,camera,plain}:PaneProps){
  const T=useT();
  const host=useRef<HTMLDivElement>(null);
  const [side,setSide]=useState<{review:Review|null;side:Side}>({review:null,side:"in"});
  const [tries,setTries]=useState(0);
  // (`failed`: this device cannot show it, or its program could not be fetched)
  const [result,setResult]=useState<{review:Review;tries:number;failed?:"device"|"away"}|null>(null);
  const now=useRef({clock,drew});
  useEffect(()=>{now.current={clock,drew};},[clock,drew]);
  // (its figures are taken while it is still on the page: closed, it has no size any more)
  const keeps=useRef<(()=>void)|null>(null);
  /** (the 3D is seen: no waiting picture over it, no word in its place) */
  const seen=useRef(false);
  useLayoutEffect(()=>()=>keeps.current?.(),[]);
  useEffect(()=>{
    if(!review)return;
    const node=host.current!, mine=tap.current;
    let disposed=false, frame=0, soon=0, view:Model|undefined;
    const done=(failed?:"device"|"away")=>{ if(!disposed){ setResult({review,tries,failed}); now.current.drew(review); } };
    const keep=keeps.current=()=>{ if(mine && view && node.isConnected){ const f=view.figures?.(); mine.figures=()=>f; } };
    const start=()=>{
      let open=review.scene, version=open.version, last=-1, was:Side|null=null, ready=0, moved=0, lost=0;
      const made=view=window.courtsideModel!(node,still(open),review.call.key);
      if(mine)mine.figures=()=>made.figures?.();
      const update=()=>{
        frame=requestAnimationFrame(update);
        const wall=now.current.clock(), at=performance.now();
        if(!made.lost?.())lost=0;
        else if(!lost)lost=at;
        else if(at-lost>LOST_MS){ cancelAnimationFrame(frame); done("device"); return; }
        // the picture went on into the next seconds, or more of these have come: into the same 3D, seen from where it is seen from
        if(review.scene!==open || review.scene.version!==version){
          open=review.scene; version=open.version;
          made.extend?.(still(open)); last=-1;
        }
        if(wall!==null && wall!==last){
          // (the scene object grows in place)
          const t=sourceTime(review.call,wall), {t0,t1}=review.scene;
          const is:Side=t<t0-EDGE_S?"before":t>t1+EDGE_S?"after":"in";
          if(is!==was){was=is;setSide({review,side:is});}
          if(is==="in")made.seek(Math.min(Math.max(t,t0),t1)-t0);
          if(mine && ready>1 && wall>last && at-moved<500)mine.played+=at-moved;
          moved=at; last=wall;
        }
        // (it says that it is ready when its loop has begun: the frame after that has its first picture)
        if(ready<2 && (made.ready?.()??true) && ++ready===2)done();
        // (one of another moment may stand here first, under the waiting picture, until the seconds that were asked for come into it)
        if(mine && seen.current && mine.drawn===null){ mine.drawn=at; mine.came=review.since; }
        if(mine && !mine.told && mine.played>=SEEN_MS)tellSeen(mine);
      };
      update();
    };
    // (one frame and a breath first: what stands here meanwhile is on the glass before a weak device has its hands full with the 3D)
    void loadModel(true).then(()=>{
      if(!disposed)frame=requestAnimationFrame(()=>{ soon=window.setTimeout(()=>{ try{start();}catch{cancelAnimationFrame(frame);done("device");} }); });
    }).catch(()=>done("away"));
    return ()=>{
      disposed=true;cancelAnimationFrame(frame);clearTimeout(soon);
      keep();view?.destroy();node.replaceChildren();
    };
  },[review,tries,tap]);
  // (somebody waits at this place for as long as it is on the page. When it goes nobody does any more, and what of the court is not built yet takes its time)
  useEffect(()=>{ pane.has=!!review; },[review]);
  useEffect(()=>{
    pane.on=true;
    build();
    return ()=>{ pane.on=false; window.courtsideWarm?.(null); };
  },[]);
  // (after the first one above: the 3D's last figures are known by then)
  useEffect(()=>{
    const end=()=>tellSeen(tap.current);
    addEventListener("pagehide",end);
    return ()=>{removeEventListener("pagehide",end);end();};
  },[tap]);
  const mounted=!!review && result?.review===review && result.tries===tries;
  const failed=mounted&&!!result?.failed;
  const waiting=said.making || (!!review&&!mounted);
  const shows=mounted && !failed && !waiting && side.review===review && side.side==="in";
  useLayoutEffect(()=>{seen.current=shows;},[shows]);
  // the players' 3D has no buttons of its own: one word says that a finger turns it, until somebody does or some seconds are over
  const [turn,setTurn]=useState(true);
  const tells=!!plain && turn && shows && !held;
  useEffect(()=>{
    if(!tells)return;
    const t=setTimeout(()=>setTurn(false),TURN_MS);
    return ()=>clearTimeout(t);
  },[tells]);
  const again=()=>{if(failed)setTries(n=>n+1);retry();};
  // why there is no 3D here. One sentence; the picture plays on beside it, and a button stands under it only where a tap may help
  const why=waiting || shows ? null : failed ? {text:T(result?.failed==="away" ? "rd.courtDownVideo" : "rd.failed3d"),again:true} : said.text ? {text:said.text,again:said.retry}
    : !review && !plain ? {text:T("rd.choose"),again:true,late:true} : plain || playing ? {text:T("rd.notHere"),again:false,late:true} : null;
  // the waiting picture is on the page until it has gone out
  const [stays,setStays]=useState(false);
  if(waiting && !stays)setStays(true);
  else if(stays && !waiting && why)setStays(false);
  return <div className="rd-stage" onPointerDown={plain?()=>setTurn(false):undefined}>
    {/* (data-camera: the 3D is seen from the end of the camera shown, sync3d.js; a moment has no contact to go to) */}
    <div className="rd-model" data-ready={mounted&&!failed} data-camera={camera} data-moment={review&&isMoment(review.call)?"":undefined} ref={host}/>
    {why && <div className={why.late?"rd-retry rd-late":"rd-retry"} role="status">
      {why.text}
      {why.again&&<button onClick={again}><RotateCcw size={15}/>{T("c.tryAgain")}</button>}
    </div>}
    {(waiting || stays) && <FlightWait message={said.making?said.text:T(stage.finishing)} step={said.making?said.step:3} gone={!waiting} onGone={()=>setStays(false)}/>}
    {review && !why && !waiting && !shows && <div className="rd-outside" role="status">
      <span>{side.side==="after" ? T("rd.end") : T("rd.before")}</span>
      <div className="rd-outside-acts">
        {here&&<button className="rd-more" onClick={here}><Box size={15}/>{side.side==="after" ? T("rd.loadNext") : T("rd.makeHere")}</button>}
        {side.side==="before"&&back&&<button onClick={back}><Crosshair size={15}/>{isMoment(review.call)?T("rd.goMoment"):T("rd.goContact")}</button>}
        {close&&<button onClick={close}><X size={15}/>{T("rd.close3d")}</button>}
      </div>
    </div>}
    {tells&&<div className="ez-where" role="status">{T("ez.turn3d")}</div>}
    {shows&&held&&<div className={plain?"ez-where rd-late":"rd-onecam rd-late"} role="status">{T("rd.loadingMore")}</div>}
    {shows&&!held&&!plain&&review.scene.club_cams?.length===1&&<div className="rd-onecam">{T("rd.oneCamShort")}</div>}
  </div>;
}

const slots:Record<string,Key>={NL:"rd.pos.NL",NR:"rd.pos.NR",SL:"rd.pos.SL",SR:"rd.pos.SR"};
/** What a scene draws on one camera's picture, as lib/overlay-draw.ts draws a whole analysed game: the lines, the players'
 *  frames, the bounces (the ball and its path are Flight's own). */
function sceneView(drawn:Drawn,path:string,lines:boolean,name:(slot:string)=>string):{st:OverlayStatic;view:OverlayView}{
  return {
    st:{camera:path,kind:"cctv",size:drawn.size,mapFlip:false,lines:lines?drawn.lines:[],polygons:[]},
    view:{
      boxes:drawn.boxes.map(([t,people])=>[t*1000,people.map(([x0,y0,x1,y1,slot])=>[x0,y0,x1,y1,name(slot),slot[0]==="N"?"N":"S"])]),
      ball:[],panel:[],size:drawn.size,
      events:drawn.touches.map(([t,x,y])=>({t:t*1000,type:"bounce",x,y,label:"",detail:"",color:"info"})),
    },
  };
}

/** The ball's flight over one camera's picture. `frames`: the players and the bounces too (not where the camera has a whole
 *  game's drawings of this moment under it); `lines`: and the court's lines (a camera with drawings of any game has them). */
export function Flight({review,path,player,frames,lines}:{
  review:Review;path:string;player:()=>CameraPlayer|undefined;frames:boolean;lines:boolean;
}){
  const T=useT(),lang=useLang();
  const canvas=useRef<HTMLCanvasElement>(null);
  const getter=useRef(player);
  useEffect(()=>{getter.current=player;},[player]);
  useEffect(()=>{
    const el=canvas.current!,ctx=el.getContext("2d")!;
    const code=drawnOn(path), colors=readColors();
    let frame=0,last="",samples:Sample[]=[],scene:ReturnType<typeof sceneView>|null=null,made=-1,of:Scene|null=null;
    const draw=()=>{
      frame=requestAnimationFrame(draw);
      const p=getter.current(), video=p?.video;
      if(!p||!video)return;
      const wall=p.frameTime!==null?p.wallAt(p.frameTime):p.wallNow();
      const width=el.clientWidth,height=el.clientHeight;
      const version=review.scene.version??1;
      if(version!==made || review.scene!==of){
        // (it grows in place, and a playing picture comes into the next one)
        made=version;of=review.scene;last="";
        samples=code&&review.scene.projections?.[code]||[];
        const drawn=frames&&code?review.scene.drawn?.[code]:undefined;
        scene=drawn?sceneView(drawn,path,lines,slot=>slots[slot]?T(slots[slot]):""):null;
      }
      // (inside the element that zooms: lines and names keep their size on a zoomed picture, and stay sharp)
      const zoom=Math.max(1,el.getBoundingClientRect().width/width||1);
      const key=[wall,width,height,zoom.toFixed(3),video.paused,video.seeking,video.videoWidth].join("/");
      if(key===last)return;
      last=key;
      if(!width||!height)return;
      const dpr=Math.min(3,(devicePixelRatio||1)*zoom,Math.sqrt(16e6/(width*height)));
      if(el.width!==Math.round(width*dpr)||el.height!==Math.round(height*dpr)){
        el.width=Math.round(width*dpr);el.height=Math.round(height*dpr);
      }
      ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
      // (a guessed ball's dashes, below, were still on: the court's lines and the players' frames were dashed in the next picture)
      ctx.setLineDash([]);ctx.lineCap="butt";ctx.lineJoin="miter";
      if(wall==null||!video.videoWidth||video.seeking)return;
      // (what is drawn on this camera's picture is in its own stamps, the shots are in the 3D's time)
      const t=(wall-p.offsetMs)/1000, now=sourceTime(review.call,wall);
      const ratio=Math.min(width/video.videoWidth,height/video.videoHeight);
      const w=video.videoWidth*ratio,h=video.videoHeight*ratio;
      const x=(s:Sample)=>(width-w)/2+s[1]*w,y=(s:Sample)=>(height-h)/2+s[2]*h;
      if(scene)drawScene(ctx,{w:width,h:height,u:1/zoom,rect:{x:(width-w)/2,y:(height-h)/2,w,h},st:scene.st,view:scene.view,t:t*1000,colors,lang});
      let index=-1;
      for(let j=0;j<samples.length;j++)if(Math.abs(samples[j][0]-t)<.025&&(index<0||Math.abs(t-samples[j][0])<Math.abs(t-samples[index][0])))index=j;
      const ball=samples[index],lime="#e4fa51";
      const stroke=(color:string,dash:boolean)=>{
        ctx.setLineDash(dash?[4,6]:[]);ctx.lineWidth=4;ctx.strokeStyle="#091017";ctx.stroke();
        ctx.lineWidth=2.4;ctx.strokeStyle=color;ctx.stroke();
      };
      if(ball){
        ctx.lineJoin=ctx.lineCap="round";
        for(const dir of (video.paused?[-1,1]:[-1])){
          for(let j=index;samples[j+dir];j+=dir){
            const a=samples[j],b=samples[j+dir];
            if(Math.abs(a[0]-b[0])>.05||Math.abs(b[0]-t)>.72||Math.hypot(a[1]-b[1],a[2]-b[2])>(a[4]!==b[4]?.03:.18))break;
            ctx.beginPath();ctx.moveTo(x(a),y(a));ctx.lineTo(x(b),y(b));
            stroke(dir<0?lime:"#6bdfff",a[3]||b[3]);
          }
        }
        const r=Math.max(7,Math.min(13,w*.015));
        ctx.save();ctx.beginPath();ctx.arc(x(ball),y(ball),r,0,2*Math.PI);ctx.clip();ctx.clearRect(0,0,width,height);ctx.restore();
        ctx.beginPath();ctx.arc(x(ball),y(ball),r,0,2*Math.PI);stroke(lime,ball[3]);
      }
      const shot=review.scene.shots?.filter(s=>s.t<=now+.025&&now-s.t<1.35).at(-1);
      const speed=shot?.kmh??shot?.speed_kmh;
      if(!shot||speed==null||now>review.scene.t1||w<220)return;
      const label=[speed.toFixed(1)+" "+T("u.kmh"),shot.apex_m!=null && w>380?T("rd.peak",{m:shot.apex_m.toFixed(1)}):"",
        shot.net_clearance_m!=null&&w>460?T("rd.overNet",{m:shot.net_clearance_m.toFixed(2)}):""].filter(Boolean).join("   ·   ");
      ctx.font="600 "+(w<450?12:14)+"px system-ui";const size=ctx.measureText(label).width+24;
      const left=(width-w)/2+(ball && ball[1]>.54?12:w-size-12),top=(height+h)/2-(h>220?78:50);
      ctx.fillStyle="#091017ed";ctx.beginPath();ctx.roundRect(left,top,size,36,6);ctx.fill();
      ctx.fillStyle=lime;ctx.fillText(label,left+12,top+23);
    };
    draw(); return ()=>cancelAnimationFrame(frame);
  },[review,path,frames,lines,T,lang]);
  return <canvas ref={canvas} className="rd-ink" aria-label={T("rd.flightAria")}/>;
}

export const elapsed=(ms:number)=>{
  const s=Math.floor(Math.max(0,ms)/1000);
  return Math.floor(s/60)+":"+String(s%60).padStart(2,"0");
};

/** "Score 40-30", "Games 3-2", "Set 6-4": the court's line "30-[40]", "GAME 0-[1]", "SET [6]-4" without the point
 *  winner's brackets (they read as a typing slip next to the bar). */
function scoreLabel(line:string,T:ReturnType<typeof useT>){
  const key:Key=line.startsWith("GAME ")?"rd.gamesIs":line.startsWith("SET ")?"rd.setIs":"rd.scoreIs";
  return T(key,{score:line.replace(/^(GAME|SET) |[[\]]/g,"")});
}
export function MatchRail({from,to,wall,seek,points,match,goTo,startScrub,scrub,finishScrub}:{
  from:number; to:number; wall:number; seek:(ms:number)=>void; points:CourtPoint[]; match:boolean; goTo:()=>void;
  startScrub:()=>void; scrub:(ms:number)=>void; finishScrub:(ms:number,cancelled:boolean)=>void;
}){
  const T=useT();
  const [drag,setDrag]=useState<number|null>(null);
  // The full-match rail and the short filmstrip share one scrub pipeline.
  // Hold the original frame for a cancelled touch and never commit on Tab.
  const origin=useRef<number|null>(null);
  const finish=(ms:number|null)=>{
    const before=origin.current;
    origin.current=null;
    setDrag(null);
    if(before!==null)finishScrub(ms??before,ms===null);
  };
  // (gone under the finger: as if it had let go there)
  useWhenGone(()=>{if(origin.current!==null)finishScrub(drag??origin.current,false);});
  const length=to-from;
  const raw=Math.max(0,Math.min(length,(drag??wall)-from));
  // Video seeks can land one decoded frame before a requested whole second.
  const position=Math.min(length,raw%1000>=960 ? Math.ceil(raw/1000)*1000 : raw);
  // The bar itself goes on once a second while the video plays (a second is far less than one of its points): a slider that
  // moves on every frame is painted again on every frame. Under the finger it follows at once.
  const at=drag===null ? Math.min(length,Math.floor(position/1000)*1000) : position;
  const score=points.filter(p=>p.at<=wall).at(-1);
  return <div className="rd-rail">
    {match&&<div className="rd-time"><b>{elapsed(position)}</b> / {elapsed(length)}</div>}
    <span className="rd-label">{match?T("rd.fullMatch"):T("rd.recording")}</span>
    {/* (a recording without a match has no minute of play, and minutes since its oldest video began anew whenever old video
        went: from when to when it goes, by the clock) */}
    {!match&&<span className="rd-time">{fmtClock(from).slice(0,-3)}</span>}
    <input type="range" aria-label={match?T("rd.fullMatch"):T("rd.recording")} min={from} max={to} step={40}
      value={from+at} aria-valuetext={match?elapsed(position):fmtClock(from+position)} style={{"--played":at/length*100+"%"} as React.CSSProperties}
      onPointerDown={e=>{
        if(!e.isPrimary||e.button!==0)return;
        origin.current=wall;
        startScrub();
      }}
      onChange={e=>{
        const t=Number(e.currentTarget.value);
        setDrag(t);
        if(origin.current!==null)scrub(t);
      }}
      // (and lets go of the keyboard: the page's own keys, Space and the arrows, do nothing while a field has it)
      onPointerUp={e=>{if(e.isPrimary){finish(Number(e.currentTarget.value));e.currentTarget.blur();}}}
      onKeyUp={e=>{
        if(origin.current===null && drag!==null){seek(Number(e.currentTarget.value));setDrag(null);}
      }}
      onPointerCancel={e=>{finish(null);e.currentTarget.blur();}} onBlur={()=>finish(null)} />
    {!match&&<span className="rd-time">{fmtClock(to).slice(0,-3)}</span>}
    {/* the score at this moment, without a point number: the strip below counts the point being played (UX C084) */}
    {score&&<span className="rd-score" title={T("rd.scoreNow")}>{scoreLabel(score.score,T)}</span>}
    <button type="button" className="rd-goto" onClick={goTo}><Clock3 size={16}/>{T("rd.goTime")}</button>
  </div>
}

/** "Go to time": the minute of play while the bar is a match, else the time of the day, which is what people remember. It stands by itself, not in the
 *  rail: that one goes when the page is as low as a phone on its side, and a tablet's keyboard can make it so. */
export function GoToTime({wall,seek,close,...opened}:{from:number;to:number;wall:number;match:boolean;seek:(ms:number)=>void;close:()=>void}){
  const T=useT();
  const [{from,to,match}]=useState(opened);      // (the bar it was opened on: the picture may play on behind it, into a match or out of one)
  const [error,setError]=useState(false);
  // (twenty minutes ago: nobody knows the time of day it was. Only where the recording still goes on)
  const [ago]=useState(()=>Date.now()-to<120_000?[1,5,10,20].filter(n=>to-n*60_000>=from):[]);
  const dialog=useRef<HTMLDialogElement>(null);
  // (the hours are first in hand, as a keyboard wants it; under a finger the minutes are, and no keyboard comes up over them)
  useEffect(()=>{
    const d=dialog.current;
    d?.showModal();
    if(matchMedia("(pointer: fine)").matches)d?.querySelector("input")?.focus();
    return ()=>d?.close();
  },[]);
  const length=to-from;
  const [fields]=useState(()=>{
    const raw=Math.max(0,Math.min(length,wall-from)), position=Math.min(length,raw%1000>=960 ? Math.ceil(raw/1000)*1000 : raw), at=new Date(wall+40);
    const two=(n:number)=>String(n).padStart(2,"0");
    return match
      ? [["minutes",String(Math.floor(position/60000)),Math.floor(length/60000)],["seconds",String(Math.floor(position/1000)%60),59]] as const
      : [["hours",two(at.getHours()),23],["minutes",two(at.getMinutes()),59],["seconds",two(at.getSeconds()),59]] as const;
  });
  return <dialog className="rd-dialog" ref={dialog} onClose={()=>{if(!dialog.current?.open)close();}}>
    <form onSubmit={e=>{
      e.preventDefault();const values=new FormData(e.currentTarget);
      const [h,m,s]=["hours","minutes","seconds"].map(k=>Number(values.get(k)));
      // (a time that is not there is no mistake of the visitor's: the page goes to the next one that is, and says so)
      if(!match){dialog.current?.close();seek(atTimeOfDay(h,m,s,from,to));return;}
      const time=m*60+s;
      if(!Number.isFinite(time)||time<0||time*1000>length){setError(true);return;}
      dialog.current?.close();seek(from+time*1000);
    }}>
      <h2>{T("rd.goTime")}</h2>
      {ago.length>0&&<div className="rd-ago" role="group" aria-label={T("rd.minutesAgo")}><span>{T("rd.minutesAgo")}</span>
        {ago.map(n=><button key={n} type="button" onClick={()=>{dialog.current?.close();seek(to-n*60_000);}}>{n}</button>)}</div>}
      <p>{match?<>{T("rd.match")} · 0:00 – {elapsed(length)}</>:<>{T("rd.recording")} · {fmtClock(from)} – {fmtClock(to)}</>}</p>
      <div className={match?undefined:"rd-day"}>{fields.map(([name,now,max],i)=><label key={name}>{T(`rd.${name}`)}
        <input required autoFocus={i===0} type="number" name={name} inputMode="numeric" min="0" max={max} defaultValue={now}
          onFocus={match?undefined:e=>e.currentTarget.select()}/></label>)}</div>
      {error&&<p role="alert">{T("rd.timeError")}</p>}
      <div><button type="button" onClick={()=>dialog.current?.close()}>{T("c.cancel")}</button><button className="btn-accent">{T("rd.go")}</button></div>
    </form>
  </dialog>
}

/** `plain`: beside the players' keys. It says what it is, as a camera's picture does, and the key that opened it closes it. */
export function AnalysisPane(p:PaneProps){
  const T=useT(), {review,back,close}=p;
  return <section className="rd-analysis">
    <div><Box size={17}/><span className="rd-pane-name">{T(p.plain?"rd.paneShort":"rd.pane")}</span>
      {review&&back&&<button className="rd-return" onClick={back}><Crosshair size={15}/> {isMoment(review.call)?T("rd.goMoment"):T("rd.goContact")}</button>}
      {close&&<button onClick={close} aria-label={T("rd.close3d")}><X size={18}/></button>}</div>
    <CourtModel {...p}/>
  </section>;
}

type Marking = { wall:number; path:[number,number][] };
export function Ink({wall,enabled,visible,fps,onDrawn}:{wall:number;enabled:boolean;visible:boolean;fps:number;onDrawn?:()=>void}){
  const T=useT();
  const [lines,setLines]=useState<Marking[]>([]);
  const ink=useRef<Marking|null>(null);
  /** The camera's tile: the key for the last line lies on that and not on the picture, which may be looked at closer. */
  const [tile,setTile]=useState<Element|null>(null);
  const found=useCallback((el:HTMLDivElement|null)=>setTile(el?.closest(".tile")??null),[]);
  // (a line belongs to the picture it was drawn on: `wall` is when that one began)
  const draw=lines.filter(m=>Math.abs(m.wall-wall)<500/fps);
  if(!visible || (!enabled && !draw.length))return null;
  return <div className="rd-ink" ref={found} style={{pointerEvents:enabled?"auto":"none"}}>
    <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" onPointerDown={e=>{
      e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);ink.current={wall,path:[]};
    }} onPointerMove={e=>{
      if(!ink.current||!e.currentTarget.hasPointerCapture(e.pointerId))return;
      const b=e.currentTarget.getBoundingClientRect(),line=ink.current;
      const fresh:Marking={wall:line.wall,path:[...line.path,[(e.clientX-b.left)/b.width*1000,(e.clientY-b.top)/b.height*1000]]};
      ink.current=fresh;setLines(old=>[...old.filter(v=>v!==line).slice(-99),fresh]);
    }} onPointerUp={()=>{if(ink.current?.path.length)onDrawn?.();ink.current=null;}} onPointerCancel={()=>{ink.current=null;}}>
      {draw.map((m,k)=><polyline key={k} points={m.path.map(p=>p.join(",")).join(" ")} fill="none" stroke="#e4f655" strokeWidth={3} strokeLinecap="round" vectorEffect="non-scaling-stroke"/>)}
    </svg>
    {enabled&&draw.length>0&&tile&&createPortal(<button className="rd-undo" aria-label={T("rd.undoDrawing")} onPointerDown={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()} onClick={()=>setLines(old=>old.filter(m=>m!==draw.at(-1)))}><Undo2 size={18}/></button>,tile)}
  </div>
}
