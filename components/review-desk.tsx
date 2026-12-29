"use client";

import { useEffect, useRef, useState } from "react";
import type { CameraPlayer } from "@/lib/replay-player";
import type { CourtCall, CourtPoint } from "./points-strip";
import { Box, Clock3, Crosshair, RotateCcw, Undo2, X } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/dictionary";
import { courtHeaders } from "@/lib/court-screen";
import { atTimeOfDay } from "@/lib/replay-opening";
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
type Scene = {
  t0: number; t1: number; shots?: Shot[]; projections?: { A?: Sample[]; B?: Sample[] };
  people?: unknown[]; contacts?: unknown[]; flights?: unknown[];
  /** more stretches still coming (the court computer grows the 3D; view.extend updates this object) */
  more?: boolean;
  /** the club cameras it was made from: from one the ball is an estimate */
  club_cams?: string[];
  drawn?: { A?: Drawn; B?: Drawn };
  version?: number;
  /** a moment's: the one it was made for. Not always the one that was asked for: a 3D that shows it already is the answer */
  at?: number;
};
type Job = { state: string; scene?: Scene; error?: string; elapsed?: number; ahead?: number; watch?: boolean; version?: number; more?: boolean };
/** A moment of the court with no call (2026-12-19, the owner: "I should be able to create the 3D version of it
 *  wherever I want"): the 3D is made from the court's club cameras alone. `source`: the moment on the club camera's
 *  recording clock (seconds, to a tenth: the court computer's time base); `at`: the same moment on this console's
 *  clock (ms). Its key ends in `source`, as a call's ends in its time, so `sourceTime` works for both. `now`: what is on the
 *  screen, when the moment lies ahead of a playing picture. */
export type Moment = { moment: true; court: string; run: string; key: string; at: number; source: number; now?: number };
export type Target = CourtCall | Moment;
export const isMoment = (t: Target): t is Moment => "moment" in t;
export function momentOf(court: string, wall: number, offsetMs: number): Moment {
  const source = Math.round((wall - offsetMs) / 100) / 10;
  return { moment: true, court, run: "moment:" + court, key: `moment:${court}:${source.toFixed(1)}`, at: source * 1000 + offsetMs, source };
}
export type Review = { call: Target; scene: Scene };
type Model = { seek: (seconds: number) => void; destroy: () => void };
declare global {
  interface Window {
    courtsideModel?: (node: HTMLElement, scene: Scene, key: string) => Model;
    /** makes the page's one 3D ahead of the tap and puts it away (sync3d.js) */
    courtsideWarm?: (scene: Scene) => void;
  }
}
let loadingModel: Promise<void> | undefined;
function loadModel() {
  if (!loadingModel) loadingModel = new Promise<void>((resolve,reject) => {
    // sync3d imports the renderer. Fetch both in the same round trip,
    // only after an explicit request to show the 3D court.
    const renderer = document.createElement("link");
    renderer.rel="modulepreload"; renderer.href="/court/static/court3d.js";
    const script = document.createElement("script");
    script.type="module"; script.src="/court/static/sync3d.js";
    script.onload=()=>resolve();
    script.onerror=()=>{ loadingModel=undefined; renderer.remove(); script.remove(); reject(Error("Court computer unavailable")); };
    document.head.append(renderer,script);
  });
  return loadingModel;
}
/** The stages of making a 3D, by the court computer's word: a dictionary key (`rd.stage.*`) to show it in the
 *  visitor's language. */
const stage: Record<string,Key> = {
  queued:"rd.stage.queued", starting:"rd.stage.starting", waiting:"rd.stage.waiting",
  fetching:"rd.stage.fetching", analysing:"rd.stage.analysing", finishing:"rd.stage.finishing",
};
const id = (call: Target) => call.run+"/"+call.key;
const sourceTime = (call: Target, wall: number) => Number(call.key.split(":").at(-1)) + (wall-call.at)/1000;
const asked = (call:Target):Record<string,string> =>
  isMoment(call) ? {court:call.court,at:call.source.toFixed(1),...(call.now===undefined ? {} : {now:call.now.toFixed(1)})} : {game:call.run ?? "",key:call.key};
/** A 3D shows a moment when it has this much before and after it (the court computer's own rule: quick3d.py COVER). */
const shows = (sc:Scene, t:number) => sc.t0 <= t-.5 && t+1 <= sc.t1;
/** Which of the court computer's two drawings belongs on a club camera: one for each end of the court. The third to ninth
 *  security cameras (`<court>-cam3` ..) have none. */
export const drawnOn = (path:string):"A"|"B"|null => path.endsWith("-south") ? "B" : path.endsWith("-north") ? "A" : null;

async function grow({scene,call}:Review,signal:AbortSignal,said:()=>void){
  let fails=0;
  while(scene.more && !signal.aborted){
    try{
      const query=new URLSearchParams({...asked(isMoment(call) && scene.at ? {...call,source:scene.at,now:undefined} : call),after:"ready:"+(scene.version??1)});
      const res=await fetch("/court/api/calls/3d?"+query,{headers:courtHeaders(),signal,cache:"no-store"});
      const d=res.ok ? await res.json() as Job : null;
      if(signal.aborted)return;
      if(!d)throw Error();
      fails=0;
      if(d.state==="ready" && d.scene && (d.version??1)>(scene.version??1))Object.assign(scene,d.scene);
      scene.more=d.state==="ready" && !!d.more;
      said();
      if(!d.watch)await new Promise(r=>setTimeout(r,1500));
    }catch{
      if(signal.aborted)return;
      // (about twelve seconds without an answer: a website that starts again, a phone that changes its network, are back by then)
      if(++fails>=8){scene.more=false;said();return;}
      await new Promise(r=>setTimeout(r,1500));
    }
  }
}
/** The court computer adds seconds before and after the first ones. The open 3D fetches them itself (sync3d.js writes them
 *  into this same scene); while the drawings are alone on the picture (`on`) this does, whichever way the 3D went. When no
 *  more comes, `more` ends too, and the page offers to go on from there. */
export function useGrowing(review:Review|null,on:boolean){
  const [,setGrown]=useState(0);
  useEffect(()=>{
    if(!on || !review)return;
    const ctrl=new AbortController();
    void grow(review,ctrl.signal,()=>setGrown(n=>n+1));
    return ()=>ctrl.abort();
  },[review,on]);
}

/** The picture still stands where it stood: the 3D itself is made now, in a moment when the page has nothing else to do. */
function warm(scene:Scene,signal:AbortSignal){
  const idle=window.requestIdleCallback ?? ((f:()=>void)=>setTimeout(f,200));
  setTimeout(()=>idle(()=>{ if(!signal.aborted)void loadModel().then(()=>{ if(!signal.aborted)window.courtsideWarm?.(scene); }).catch(()=>{}); }),WARM_MS);
}
const WARM_MS = 500;
const API = "/court/api/calls/3d", KEEP = 16;
/** Somebody has stopped at a moment: how long its 3D is waited for in case they tap. */
const SOON_MS = 40000;

// Only a button handler starts an analysis that somebody waits for. Where the picture has stopped, the court computer is
// told (`prepare`): it makes the first seconds only when it has room, and the tap that may follow finds them here.
export function useCallReview() {
  const T = useT();
  const [review,setReview] = useState<Review|null>(null);
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const work = useRef<{key:string; ctrl:AbortController}|null>(null);
  const cache = useRef(new Map<string,Scene>());
  const soon = useRef<{key:string; ctrl:AbortController}|null>(null);
  const refused = useRef(false);
  useEffect(()=>()=>{ work.current?.ctrl.abort(); soon.current?.ctrl.abort(); },[]);
  function keep(key:string, scene:Scene){
    if(cache.current.size>=KEEP)cache.current.delete(cache.current.keys().next().value!);
    cache.current.set(key,scene);
  }
  /** A 3D that is here already and shows this moment (`now` before the one that is asked for). */
  function known(call:Target):Scene|undefined{
    const own=cache.current.get(id(call));
    if(own || !isMoment(call))return own;
    const near="moment:"+call.court+"/", all=[...cache.current].filter(([k])=>k.startsWith(near)).map(([,sc])=>sc);
    return (call.now===undefined ? undefined : all.find(sc=>shows(sc,call.now!))) ?? all.find(sc=>shows(sc,call.source));
  }
  /** The picture moves on: nothing is made for the place where it stood. */
  function moved(){ soon.current?.ctrl.abort(); soon.current=null; }
  /** The 3D of a moment nobody has asked for yet, fetched when it is there. `make`: it is made, too, when the court computer
   *  has room (the picture has stopped there). Never a word on the page: when it does not work, the tap asks, and says why. */
  async function prepare(call: Moment, make: boolean) {
    if(make)void loadModel().catch(()=>{});
    const key=id(call);
    if(refused.current || work.current || known(call) || soon.current?.key===key)return;
    soon.current?.ctrl.abort();
    const ctrl=new AbortController(),signal=ctrl.signal,until=Date.now()+SOON_MS;
    soon.current={key,ctrl};
    try{
      const params=asked(call);
      let res=await fetch(API,{method:"POST",signal,cache:"no-store",headers:{...courtHeaders(),"Content-Type":"application/json"},
        body:JSON.stringify({...params,soon:make?"make":"look"})});
      while(!signal.aborted){
        // (not signed in, or a package without the 3D: nothing here will ever be made)
        if(res.status===401 || res.status===403 || res.status===409)refused.current=true;
        if(!res.ok)return;
        const d=await res.json() as Job;
        if(d.state==="ready" && d.scene){keep(key,d.scene);if(make)warm(d.scene,signal);return;}
        if(d.state==="none" || d.state==="failed" || !make || !d.watch || Date.now()>until)return;
        res=await fetch(API+"?"+new URLSearchParams({...params,after:d.state}),{headers:courtHeaders(),signal,cache:"no-store"});
      }
    }catch{ /* the tap asks again */ }
    finally{ if(!make && soon.current?.ctrl===ctrl)soon.current=null; }
  }
  function clear(){
    work.current?.ctrl.abort(); work.current=null;
    setMessage(""); setBusy(false); setReview(null);
  }
  /** `needless`: asked first, and the court computer only when it says no (switched off or left meanwhile: nobody is asked). */
  async function request(call: Target | undefined, model: boolean, needless?: () => Promise<boolean>) {
    if(!call?.run){clear();setMessage(T("rd.select"));return;}
    if(model) void loadModel().catch(()=>{});
    const key=id(call);
    soon.current?.ctrl.abort();
    // Opening the 3D pane during tracking reuses the same job and subscription.
    if(work.current?.key===key)return;
    const saved=known(call);
    if(saved && !needless){clear();setReview({scene:saved,call});return;}
    clear();
    const ctrl = new AbortController(),signal=ctrl.signal;
    work.current={key,ctrl};
    try {
      if(needless && (await needless() || signal.aborted))return;
      if(saved){setReview({scene:saved,call});return;}
      setBusy(true);setMessage(T("rd.finding"));
      // a call of a game, or a moment of the court (the court computer makes both: /court/api/calls/3d)
      const params=asked(call);
      const url=API, until=Date.now()+240000;
      let first=true, after="";
      while(!signal.aborted && Date.now()<until){
        const query=new URLSearchParams(params);
        if(after)query.set("after",after);
        const res=await fetch(first?url:url+"?"+query, {
          method:first?"POST":"GET", signal, cache:"no-store",
          headers:{...courtHeaders(),"Content-Type":"application/json"},
          body:first?JSON.stringify(params):undefined
        });
        if(!res.ok){
          const said=res.status===404 && isMoment(call) ? ((await res.json().catch(()=>({}))) as {error?:string}).error : undefined;
          throw Error(res.status===403 || res.status===401?T("rd.signIn"):res.status===404?(said||(isMoment(call)?T("rd.cannotMoment"):T("rd.callGone"))):T("rd.courtDownVideo"));
        }
        const data: Job=await res.json();
        if(signal.aborted)return;
        if(data.state==="ready" && data.scene){
          keep(key,data.scene);
          setReview({scene:data.scene,call});setMessage("");
          return;
        }
        // A previous court controller returns only status for a saved 3D view.
        // Read its scene right away instead of sleeping for the next poll.
        if(data.state==="ready"){
          if(!first)throw Error(T("rd.unavailableCall"));
          first=false;setMessage(T(stage.finishing));continue;
        }
        if(data.state==="failed")throw Error(data.error==="no_footage"?(isMoment(call)?T("rd.noFootageMoment"):T("rd.noFootageCall")):isMoment(call)?T("rd.failedMoment"):T("rd.failedCall"));
        const label = T(stage[data.state]||"rd.stage.default");
        setMessage(label+(data.ahead?" · "+T("rd.ahead",{n:data.ahead}):""));
        first=false;
        // A watch holds the GET until the stage changes. Older court servers
        // still use the original polling interval.
        after=data.watch ? data.state : "";
        if(!after)await new Promise(r=>setTimeout(r,450));
      }
      if(!signal.aborted)setMessage(T(isMoment(call)?"rd.stillMoment":"rd.stillCall"));
    } catch(e) {
      if(!signal.aborted)setMessage(e instanceof Error && e.name==="Error"?e.message:T("rd.courtDownVideo"));
    } finally { if(!signal.aborted){setBusy(false);work.current=null;} }
  }
  return {review,busy,message,request,prepare,moved,clear};
}

/** The court while a 3D is being made, with a ball flying over it. The court is a still picture. The ball, the line it
 *  draws, its shadow and the ring where it lands are finished pieces that review-desk.css only moves, grows and fades,
 *  so nothing is painted again while they run. Keep it so: with the movement inside the picture the browser painted
 *  the page again about 45 times a second, and the court's screen showed black and coloured squares all over the
 *  panel (2026-12-25). All of them are drawn in the picture's own units, 320 x 176. */
function CourtFlight(){
  return <span className="rd-court-art" aria-hidden="true">
    <svg className="rd-fl-shade" viewBox="0 0 320 176"><ellipse cx="70" cy="114" rx="4.6" ry="2.2"/></svg>
    <svg className="rd-fl-ring" viewBox="0 0 320 176"><ellipse cx="246" cy="75" rx="25" ry="11.07"/></svg>
    <span className="rd-fl-line"><span><svg viewBox="0 0 320 176"><path d="M70 98Q158 -31 246 75"/></svg></span></span>
    <span className="rd-fl-ball"><svg viewBox="0 0 320 176"><circle cx="70" cy="98" r="4.35"/></svg></span>
  </span>;
}

/** The court graphic animates independently of video playback. The local
 *  timer measures the user's actual wait and never estimates completion. */
export function FlightWait({message,compact=false}:{message:string;compact?:boolean}){
  const T=useT();
  const [seconds,setSeconds]=useState(0);
  useEffect(()=>{
    const start=performance.now();
    const timer=setInterval(()=>setSeconds(Math.floor((performance.now()-start)/1000)),1000);
    return ()=>clearInterval(timer);
  },[]);
  return <div className={compact?"rd-wait rd-compact":"rd-wait"}>
    <CourtFlight/>
    <div className="rd-progress">
      <span role="status" aria-live="polite" aria-atomic="true">{compact&&message===T(stage.finishing) ? T("rd.stage.default") : message}</span>
      <span className="rd-elapsed" aria-hidden="true">{seconds ? T("rd.elapsed",{time:elapsed(seconds*1000)}) : ""}</span>
    </div>
  </div>;
}

/** Where the video is against the 3D's span: inside it, before it, after it while more is still being made, or after
 *  its end (2026-12-19, the owner: "after it finishes, ask to load more or close"). */
type Side = "in"|"before"|"growing"|"after";
function CourtModel({review,clock,message,busy,retry,here,close,back,camera}:{
  review: Review|null;clock:()=>number|null;message:string;busy:boolean;retry:()=>void;camera:string;
  here?:()=>void;close?:()=>void;back?:()=>void;
}){
  const T=useT();
  const host=useRef<HTMLDivElement>(null);
  const [side,setSide]=useState<{review:Review|null;side:Side}>({review:null,side:"in"});
  const [result,setResult]=useState<{review:Review;failed?:boolean}|null>(null);
  const time=useRef(clock);
  useEffect(()=>{time.current=clock;},[clock]);
  useEffect(()=>{
    if(!review)return;
    const node=host.current!;
    let disposed=false, frame=0, view:Model|undefined;
    void loadModel().then(()=>{
      if(disposed)return;
      view=window.courtsideModel!(node,review.scene,review.call.key);
      let last=-1, was:Side|null=null;
      const update=()=>{
        const wall=time.current();
        if(wall!==null && wall!==last){
          const t=sourceTime(review.call,wall), sc=review.scene;
          // (the scene object grows in place: view.extend)
          const now:Side=t<sc.t0?"before":t<=sc.t1?"in":sc.more?"growing":"after";
          if(now!==was){was=now;setSide({review,side:now});}
          if(now==="in")view?.seek(t-sc.t0);
          last=wall;
        }
        frame=requestAnimationFrame(update);
      };
      update();
      setResult({review});
    }).catch(()=>{if(!disposed)setResult({review,failed:true});});
    return ()=>{disposed=true;cancelAnimationFrame(frame);view?.destroy();node.replaceChildren();};
  },[review]);
  const mounted=review && result?.review===review;
  const failed=mounted&&result?.failed;
  const waiting=busy || (review&&!mounted);
  return <div className="rd-stage">
    {/* (data-camera: the 3D is seen from the end of the camera shown, sync3d.js; a moment has no contact to go to) */}
    <div className="rd-model" data-ready={!!mounted&&!failed} data-camera={camera} data-moment={review&&isMoment(review.call)?"":undefined} ref={host}/>
    {waiting ? <FlightWait message={message||T(stage.finishing)}/> :
      (!review||failed) && <div className="rd-retry" role="status">
        {failed?T("rd.failed3d"):message||T("rd.choose")}
        <button onClick={retry}><RotateCcw size={15}/>{T("c.tryAgain")}</button>
      </div>}
    {review&&mounted&&!failed&&side.review===review&&side.side!=="in"&&<div className="rd-outside" role="status">
      {side.side==="growing" ? <span>{T("rd.loadingMore")}</span> : <>
        <span>{side.side==="after" ? T("rd.end") : T("rd.before")}</span>
        <div className="rd-outside-acts">
          {here&&<button className="rd-more" onClick={here}><Box size={15}/>{side.side==="after" ? T("rd.loadNext") : T("rd.makeHere")}</button>}
          {side.side==="before"&&back&&<button onClick={back}><Crosshair size={15}/>{isMoment(review.call)?T("rd.goMoment"):T("rd.goContact")}</button>}
          {close&&<button onClick={close}><X size={15}/>{T("rd.close3d")}</button>}
        </div>
      </>}
    </div>}
    {review&&mounted&&!failed&&side.side==="in"&&review.scene.club_cams?.length===1&&<div className="rd-onecam">{T("rd.oneCamShort")}</div>}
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
  const T=useT();
  const canvas=useRef<HTMLCanvasElement>(null);
  const getter=useRef(player);
  useEffect(()=>{getter.current=player;},[player]);
  useEffect(()=>{
    const el=canvas.current!,ctx=el.getContext("2d")!;
    const code=drawnOn(path), colors=readColors();
    let frame=0,last="",samples:Sample[]=[],scene:ReturnType<typeof sceneView>|null=null,made=-1;
    const draw=()=>{
      frame=requestAnimationFrame(draw);
      const p=getter.current(), video=p?.video;
      if(!p||!video)return;
      const wall=p.frameTime!==null?p.wallAt(p.frameTime):p.wallNow();
      const width=el.clientWidth,height=el.clientHeight;
      const version=review.scene.version??1;
      if(version!==made){
        // (the scene grows in place)
        made=version;last="";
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
      const t=sourceTime(review.call,wall);
      const ratio=Math.min(width/video.videoWidth,height/video.videoHeight);
      const w=video.videoWidth*ratio,h=video.videoHeight*ratio;
      const x=(s:Sample)=>(width-w)/2+s[1]*w,y=(s:Sample)=>(height-h)/2+s[2]*h;
      if(scene)drawScene(ctx,{w:width,h:height,u:1/zoom,rect:{x:(width-w)/2,y:(height-h)/2,w,h},st:scene.st,view:scene.view,t:t*1000,colors});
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
      const shot=review.scene.shots?.filter(s=>s.t<=t+.025&&t-s.t<1.35).at(-1);
      const speed=shot?.kmh??shot?.speed_kmh;
      if(!shot||speed==null||t>review.scene.t1||w<220)return;
      const label=[speed.toFixed(1)+" "+T("u.kmh"),shot.apex_m!=null && w>380?T("rd.peak",{m:shot.apex_m.toFixed(1)}):"",
        shot.net_clearance_m!=null&&w>460?T("rd.overNet",{m:shot.net_clearance_m.toFixed(2)}):""].filter(Boolean).join("   ·   ");
      ctx.font="600 "+(w<450?12:14)+"px system-ui";const size=ctx.measureText(label).width+24;
      const left=(width-w)/2+(ball && ball[1]>.54?12:w-size-12),top=(height+h)/2-(h>220?78:50);
      ctx.fillStyle="#091017ed";ctx.beginPath();ctx.roundRect(left,top,size,36,6);ctx.fill();
      ctx.fillStyle=lime;ctx.fillText(label,left+12,top+23);
    };
    draw(); return ()=>cancelAnimationFrame(frame);
  },[review,path,frames,lines,T]);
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

export function AnalysisPane({message,busy,review,clock,close,retry,back,here,camera}:{message:string;busy:boolean;review:Review|null;clock:()=>number|null;close:()=>void;retry:()=>void;back:()=>void;here?:()=>void;camera:string}){
  const T=useT();
  return <section className="rd-analysis">
    <div><Box size={17}/><span className="rd-pane-name">{T("rd.pane")}</span>
      {review&&<button className="rd-return" onClick={back}><Crosshair size={15}/> {isMoment(review.call)?T("rd.goMoment"):T("rd.goContact")}</button>}
      <button onClick={close} aria-label={T("rd.close3d")}><X size={18}/></button></div>
    <CourtModel clock={clock} review={review} message={message} busy={busy} retry={retry} here={here} close={close} back={back} camera={camera}/>
  </section>
}

type Marking = { wall:number; path:[number,number][] };
export function Ink({wall,enabled,visible,fps,onDrawn}:{wall:number;enabled:boolean;visible:boolean;fps:number;onDrawn?:()=>void}){
  const T=useT();
  const [lines,setLines]=useState<Marking[]>([]);
  const ink=useRef<Marking|null>(null);
  // (a line belongs to the picture it was drawn on: `wall` is when that one began)
  const draw=lines.filter(m=>Math.abs(m.wall-wall)<500/fps);
  if(!visible || (!enabled && !draw.length))return null;
  return <div className="rd-ink" style={{pointerEvents:enabled?"auto":"none"}}>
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
    {enabled&&draw.length>0&&<button aria-label={T("rd.undoDrawing")} onPointerDown={e=>e.stopPropagation()} onClick={()=>setLines(old=>old.filter(m=>m!==draw.at(-1)))}><Undo2 size={18}/></button>}
  </div>
}
