"use client";

import { useEffect, useRef, useState } from "react";
import type { CameraPlayer } from "@/lib/replay-player";
import type { CourtCall, CourtPoint } from "./points-strip";
import { Box, Clock3, Crosshair, RotateCcw, Undo2, X } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/dictionary";

type Sample = [number, number, number, boolean, number?];
type Shot = { t: number; kmh?: number; speed_kmh?: number; type?: string; apex_m?: number; net_clearance_m?: number };
type Scene = {
  t0: number; t1: number; shots?: Shot[]; projections?: { A?: Sample[]; B?: Sample[] };
  people?: unknown[]; contacts?: unknown[]; flights?: unknown[];
  /** more stretches still coming (the court computer grows the 3D; view.extend updates this object) */
  more?: boolean;
  /** the club cameras it was made from: one gives the players only, no ball flight */
  club_cams?: string[];
};
type Job = { state: string; scene?: Scene; error?: string; elapsed?: number; ahead?: number; watch?: boolean };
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
export type Review = { call: Target; scene: Scene };
type Model = { seek: (seconds: number) => void; destroy: () => void };
declare global {
  interface Window { courtsideModel?: (node: HTMLElement, scene: Scene, key: string) => Model }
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

// Only a button handler can start an analysis. Playing or scrubbing across another call never starts one.
export function useCallReview() {
  const T = useT();
  const [review,setReview] = useState<Review|null>(null);
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const work = useRef<{key:string; ctrl:AbortController}|null>(null);
  const cache = useRef(new Map<string,Scene>());
  useEffect(()=>()=>{ work.current?.ctrl.abort(); },[]);
  function clear(){
    work.current?.ctrl.abort(); work.current=null;
    setMessage(""); setBusy(false); setReview(null);
  }
  async function request(call: Target | undefined, model: boolean) {
    if(!call?.run){clear();setMessage(T("rd.select"));return;}
    if(model) void loadModel().catch(()=>{});
    const key=id(call);
    // Opening the 3D pane during tracking reuses the same job and subscription.
    if(work.current?.key===key)return;
    const saved=cache.current.get(key);
    if(saved){clear();setReview({scene:saved,call});return;}
    clear();
    const ctrl = new AbortController(),signal=ctrl.signal;
    work.current={key,ctrl};
    setBusy(true);setMessage(T("rd.finding"));
    try {
      // a call of a game, or a moment of the court (the court computer makes both: /court/api/calls/3d)
      const params: Record<string,string>=isMoment(call) ? {court:call.court,at:call.source.toFixed(1)} : {game:call.run,key:call.key};
      const url="/court/api/calls/3d", until=Date.now()+240000;
      let first=true, after="";
      while(!signal.aborted && Date.now()<until){
        const query=new URLSearchParams(params);
        if(after)query.set("after",after);
        const res=await fetch(first?url:url+"?"+query, {
          method:first?"POST":"GET", signal, cache:"no-store",
          headers:{"X-Padel":"1","Content-Type":"application/json"},
          body:first?JSON.stringify(params):undefined
        });
        if(!res.ok){
          const said=res.status===404 && isMoment(call) ? ((await res.json().catch(()=>({}))) as {error?:string}).error : undefined;
          throw Error(res.status===403 || res.status===401?T("rd.signIn"):res.status===404?(said||(isMoment(call)?T("rd.cannotMoment"):T("rd.callGone"))):T("rd.courtDownVideo"));
        }
        const data: Job=await res.json();
        if(signal.aborted)return;
        if(data.state==="ready" && data.scene){
          if(cache.current.size>=8)cache.current.delete(cache.current.keys().next().value!);
          cache.current.set(key,data.scene);
          setReview({scene:data.scene,call});setMessage("");return;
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
  return {review,busy,message,request,clear};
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
    <span className="rd-court-art" aria-hidden="true"/>
    <div className="rd-progress">
      <span role="status" aria-live="polite" aria-atomic="true">{compact&&message===T(stage.finishing) ? T("rd.stage.default") : message}</span>
      <span className="rd-elapsed" aria-hidden="true">{seconds ? T("rd.elapsed",{time:elapsed(seconds*1000)}) : ""}</span>
    </div>
  </div>;
}

/** Where the video is against the 3D's span: inside it, before it, after it while more is still being made, or after
 *  its end (2026-12-19, the owner: "after it finishes, ask to load more or close"). */
type Side = "in"|"before"|"growing"|"after";
function CourtModel({review,clock,message,busy,retry,here,close,back}:{
  review: Review|null;clock:()=>number|null;message:string;busy:boolean;retry:()=>void;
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
    <div className="rd-model" data-ready={!!mounted&&!failed} ref={host}/>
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
    {review&&mounted&&!failed&&(review.scene.club_cams?.length===1)&&<div className="rd-onecam">{T("rd.oneCam")}</div>}
  </div>;
}

export function Flight({review,path,player}:{review:Review;path:string;player:()=>CameraPlayer|undefined}){
  const T=useT();
  const canvas=useRef<HTMLCanvasElement>(null);
  const getter=useRef(player);
  useEffect(()=>{getter.current=player;},[player]);
  useEffect(()=>{
    const el=canvas.current!,ctx=el.getContext("2d")!;
    const samples=review.scene.projections?.[path.endsWith("-north")?"A":"B"]||[];
    let frame=0,last="";
    const draw=()=>{
      frame=requestAnimationFrame(draw);
      const p=getter.current(), video=p?.video;
      if(!p||!video)return;
      const wall=p.frameTime!==null?p.wallAt(p.frameTime):p.wallNow();
      const width=el.clientWidth,height=el.clientHeight;
      const key=[wall,width,height,video.paused,video.seeking,video.videoWidth].join("/");
      if(key===last)return;
      last=key;
      if(!width||!height)return;
      const dpr=Math.min(2,devicePixelRatio||1);
      if(el.width!==Math.round(width*dpr)||el.height!==Math.round(height*dpr)){
        el.width=Math.round(width*dpr);el.height=Math.round(height*dpr);
      }
      ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
      if(wall==null||!video.videoWidth||video.seeking)return;
      const t=sourceTime(review.call,wall);
      const ratio=Math.min(width/video.videoWidth,height/video.videoHeight);
      const w=video.videoWidth*ratio,h=video.videoHeight*ratio;
      const x=(s:Sample)=>(width-w)/2+s[1]*w,y=(s:Sample)=>(height-h)/2+s[2]*h;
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
            if(Math.abs(a[0]-b[0])>.05||Math.abs(b[0]-t)>.72||a[4]!==b[4]||Math.hypot(a[1]-b[1],a[2]-b[2])>.18)break;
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
  },[review,path,T]);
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
export function MatchRail({from,to,wall,seek,points,match,startScrub,scrub,finishScrub}:{
  from:number; to:number; wall:number; seek:(ms:number)=>void; points:CourtPoint[]; match:boolean;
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
  const [error,setError]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const length=to-from;
  const raw=Math.max(0,Math.min(length,(drag??wall)-from));
  // Video seeks can land one decoded frame before a requested whole second.
  const position=Math.min(length,raw%1000>=960 ? Math.ceil(raw/1000)*1000 : raw);
  const score=points.filter(p=>p.at<=wall).at(-1);
  return <div className="rd-rail">
    <div className="rd-time"><b>{elapsed(position)}</b> / {elapsed(length)}</div>
    <span className="rd-label">{match?T("rd.fullMatch"):T("rd.recording")}</span>
    <input type="range" aria-label={match?T("rd.fullMatch"):T("rd.recording")} min={from} max={to} step={40}
      value={from+position} aria-valuetext={elapsed(position)} style={{background:"linear-gradient(to right,var(--accent) "+position/length*100+"%, #40474f 0)"}}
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
      onPointerUp={e=>{if(e.isPrimary)finish(Number(e.currentTarget.value));}}
      onKeyUp={e=>{
        if(origin.current===null && drag!==null){seek(Number(e.currentTarget.value));setDrag(null);}
      }}
      onPointerCancel={()=>finish(null)} onBlur={()=>finish(null)} />
    {/* the score at this moment, without a point number: the strip below counts the point being played (UX C084) */}
    {score&&<span className="rd-score" title={T("rd.scoreNow")}>{scoreLabel(score.score,T)}</span>}
    <button type="button" className="rd-goto" onClick={()=>{
      setError(false);
      const form=dialog.current?.querySelector("form");
      if(form){
        (form.elements.namedItem("minutes") as HTMLInputElement).value=String(Math.floor(position/60000));
        (form.elements.namedItem("seconds") as HTMLInputElement).value=String(Math.floor(position/1000)%60);
      }
      dialog.current?.showModal();
    }}><Clock3 size={16}/>{T("rd.goTime")}</button>
    <dialog className="rd-dialog" ref={dialog}>
      <form onSubmit={e=>{
        e.preventDefault();const values=new FormData(e.currentTarget);
        const time=Number(values.get("minutes"))*60+Number(values.get("seconds"));
        if(!Number.isFinite(time)||time<0||time*1000>length){setError(true);return;}
        dialog.current?.close();seek(from+time*1000);
      }}>
        <h2>{T("rd.goTime")}</h2><p>{match?T("rd.match"):T("rd.recording")} · 0:00 – {elapsed(length)}</p>
        <div><label>{T("rd.minutes")}<input required autoFocus type="number" name="minutes" inputMode="numeric" min="0" max={Math.floor(length/60000)} defaultValue={Math.floor(position/60000)}/></label>
          <label>{T("rd.seconds")}<input required type="number" name="seconds" inputMode="numeric" min="0" max="59" defaultValue={Math.floor(position/1000)%60}/></label></div>
        {error&&<p role="alert">{T("rd.timeError")}</p>}
        <div><button type="button" onClick={()=>dialog.current?.close()}>{T("c.cancel")}</button><button className="btn-accent">{T("rd.goTime")}</button></div>
      </form>
    </dialog>
  </div>
}

export function AnalysisPane({message,busy,review,clock,close,retry,back,here}:{message:string;busy:boolean;review:Review|null;clock:()=>number|null;close:()=>void;retry:()=>void;back:()=>void;here?:()=>void}){
  const T=useT();
  return <section className="rd-analysis">
    <div><Box size={17}/> {T("rd.pane")}
      <button onClick={close} aria-label={T("rd.close3d")}><X size={18}/></button></div>
    <CourtModel clock={clock} review={review} message={message} busy={busy} retry={retry} here={here} close={close} back={back}/>
    {review&&<button className="rd-return" onClick={back}><Crosshair size={15}/> {isMoment(review.call)?T("rd.goMoment"):T("rd.goContact")}</button>}
  </section>
}

type Marking = { frame:number; path:[number,number][] };
export function Ink({wall,enabled,visible,fps}:{wall:number;enabled:boolean;visible:boolean;fps:number}){
  const T=useT();
  const [lines,setLines]=useState<Marking[]>([]);
  const frame=Math.round(wall*fps/1000), ink=useRef<Marking|null>(null);
  const draw=lines.filter(m=>m.frame===frame);
  if(!visible || (!enabled && !draw.length))return null;
  return <div className="rd-ink" style={{pointerEvents:enabled?"auto":"none"}}>
    <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" onPointerDown={e=>{
      e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);ink.current={frame,path:[]};
    }} onPointerMove={e=>{
      if(!ink.current||!e.currentTarget.hasPointerCapture(e.pointerId))return;
      const b=e.currentTarget.getBoundingClientRect(),line=ink.current;
      const fresh:Marking={frame,path:[...line.path,[(e.clientX-b.left)/b.width*1000,(e.clientY-b.top)/b.height*1000]]};
      ink.current=fresh;setLines(old=>[...old.filter(v=>v!==line).slice(-99),fresh]);
    }} onPointerUp={()=>{ink.current=null;}} onPointerCancel={()=>{ink.current=null;}}>
      {draw.map((m,k)=><polyline key={k} points={m.path.map(p=>p.join(",")).join(" ")} fill="none" stroke="#e4f655" strokeWidth={3} strokeLinecap="round" vectorEffect="non-scaling-stroke"/>)}
    </svg>
    {enabled&&draw.length>0&&<button aria-label={T("rd.undoDrawing")} onPointerDown={e=>e.stopPropagation()} onClick={()=>setLines(old=>old.filter(m=>m!==draw.at(-1)))}><Undo2 size={18}/></button>}
  </div>
}
