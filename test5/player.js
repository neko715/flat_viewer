import {spacedPageProfile, spacedPageSVG} from "./score-geometry.js?v=4";

export function mountPlayer(embedded, rev, assetURL) {
const $=id=>document.getElementById(id);
const data=embedded.manifest,slots=data.slots;
const numberBand=22;
const state={ctx:null,buffers:new Map(),gains:new Map(),sources:[],windows:[],loading:null,playing:false,base:0,when:0,token:0,loop:false,last:-1,scale:.78};
const controls={};
let soloSession=null;
const missingStems=new Set();
const mixerFailure=document.createElement('aside');mixerFailure.className='lab-mixer-failure';mixerFailure.hidden=true;
const mixerFailureText=document.createElement('span');mixerFailureText.setAttribute('role','status');
const mixerRetry=document.createElement('button');mixerRetry.type='button';mixerRetry.textContent='再試行';
mixerFailure.append(mixerFailureText,mixerRetry);$('status').after(mixerFailure);
mixerRetry.onclick=()=>{
 if(!state.playing){if(!state.starting)start();return;}
 bringInParts([...missingStems].filter(id=>selectedParts.has(id)),state.token);
};
function paintMixerFailure(){
 const ids=[...missingStems].filter(id=>selectedParts.has(id));
 mixerFailure.hidden=!ids.length;
 if(ids.length){
  const labels=ids.map(id=>data.stems.find(p=>p.id===id)?.label||id);
  mixerFailureText.textContent=labels.length===1?labels[0]+' の音源を取得できませんでした。':labels.length+' パートの音源を取得できませんでした。';
 }
}
function failStem(id,token){if(token===state.token&&selectedParts.has(id)){missingStems.add(id);paintMixerFailure();}}
let refreshLoopUI=()=>{};
let paintLoopMarks=()=>{};
const loopDraft={a:false,b:false};
function saveLoopDraft(){
 if(window.parent===window)return;
 const encode=(id,show)=>{
  if(!show)return null;
  const s=slots[Number($(id).value)];
  return s?{m:s.m,turn:s.turn}:null;
 };
 window.parent.postMessage({type:'flat-view-test5-loop-save',a:encode('loopStart',loopDraft.a),b:encode('loopEnd',loopDraft.b)},location.origin);
}
let loopDragRange=null,ignoreScoreTapUntil=0;
let refreshLabTransport=()=>{};
let refreshFocusMix=()=>{};
let refreshRehearsalNav=()=>{};
let updateReturnToPlayhead=()=>{};
let countInOn=false, metronomeOn=false, metroVolume=.38;
let refreshMetroUI=()=>{};
function metroSeekIndex(at){
 const list=data.practiceBeatMap||[];let l=0,r=list.length;
 while(l<r){const mid=(l+r)>>1;if(list[mid][0]<at)l=mid+1;else r=mid;}return l;
}
function clearWindowMetronome(){
 for(const w of state.windows)for(const node of w.metro.values())try{node.stop();}catch{}
 for(const w of state.windows)w.metro.clear();
}
function startWindowMetronome(window){
 if(!metronomeOn||!state.ctx||!state.metroMaster)return;
 const beats=data.practiceBeatMap||[], duration=window.end-window.at, end=window.media+duration;
 for(let i=metroSeekIndex(window.media-.0000005);i<beats.length&&beats[i][0]<end-.0000005;i++){
  if(window.metro.has(i))continue;
  const [time,accent]=beats[i], at=window.at+Math.max(0,time-window.media);
  if(at<state.ctx.currentTime+.004)continue;
  const finish=Math.min(window.end,at+.049);if(finish<=at+.005)continue;
  const osc=state.ctx.createOscillator(),gain=state.ctx.createGain();
  osc.type='sine';osc.frequency.value=accent?1230:845;
  gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(accent?.31:.24,at+.002);
  gain.gain.exponentialRampToValueAtTime(.001,finish);
  osc.connect(gain);gain.connect(state.metroMaster);window.metro.set(i,osc);
  osc.onended=()=>{if(window.metro.get(i)===osc)window.metro.delete(i);osc.disconnect();gain.disconnect();};
  osc.start(at);osc.stop(finish);
 }
}
function toggleMetronome(enabled){
 metronomeOn=Boolean(enabled);refreshMetroUI();
 if(!metronomeOn)clearWindowMetronome();
 else for(const w of state.windows)startWindowMetronome(w);
}
const countInDisplay=document.createElement('div');countInDisplay.className='lab-count-display';countInDisplay.hidden=true;
countInDisplay.setAttribute('aria-hidden','true');$('scroll').after(countInDisplay);
function resetCountIn(){
 for(const click of state.clicks||[]){try{click.stop();}catch{}}
 state.clicks=[];state.countIn=null;countInDisplay.hidden=true;
}
function cueCountIn(ctx,base){
 const index=Math.max(0,slots.findLastIndex(s=>s.t<=base+.0001));
 const pulse=data.practicePulse?.[index];if(!pulse)return ctx.currentTime+.075;
 const [beats,seconds]=pulse,from=ctx.currentTime+.075;
 state.countIn={from,beats,seconds,until:from+beats*seconds};state.clicks=[];
 for(let i=0;i<beats;i++){
  const at=from+i*seconds, end=at+Math.min(.065,seconds*.36);
  const osc=ctx.createOscillator(),gain=ctx.createGain();osc.type='sine';osc.frequency.value=i===0?1220:880;
  gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(i===0?.19:.13,at+.004);gain.gain.exponentialRampToValueAtTime(.001,end);
  osc.connect(gain);gain.connect(state.master);state.clicks.push(osc);
  osc.onended=()=>{osc.disconnect();gain.disconnect();};
  osc.start(at);osc.stop(end);
 }
 return state.countIn.until;
}
function showCountIn(){
 const c=state.countIn;if(!c)return;
 const remain=c.until-heardContextTime(state.ctx);
 if(remain<=0){countInDisplay.hidden=true;state.countIn=null;return;}
 countInDisplay.hidden=false;
 const n=String(Math.min(c.beats,Math.max(1,Math.ceil(remain/c.seconds))));
 if(countInDisplay.textContent!==n)countInDisplay.textContent=n;
}
let sentPracticePosition="";
function recordPracticePosition(slot,t){
 if(window.parent===window||t<.08||slot.m<1||!Number.isInteger(slot.turn))return;
 const current=slot.m+':'+slot.turn;if(sentPracticePosition===current)return;
 sentPracticePosition=current;
 window.parent.postMessage({type:'flat-view-test5-mark-position',m:slot.m,turn:slot.turn},location.origin);
}
let selectedParts=new Set();
const wantsPlayback=()=>state.playing||state.starting;
const checkedParts=()=>new Set(Object.keys(controls).filter(id=>controls[id].c.checked));
const masterRow=document.createElement('div');masterRow.className='master-mix';
const masterLabel=document.createElement('label');masterLabel.htmlFor='master-volume';masterLabel.textContent='マスター音量';
const masterVolume=document.createElement('input');
masterVolume.id='master-volume';masterVolume.type='range';masterVolume.min=0;masterVolume.max=100;masterVolume.value=100;
const masterValue=document.createElement('output');masterValue.htmlFor='master-volume';masterValue.textContent='100%';
masterRow.append(masterLabel,masterVolume,masterValue);$('mix-card').prepend(masterRow);
masterVolume.addEventListener('input',()=>{
 masterValue.textContent=masterVolume.value+'%';mix();
});
// Use the measured mix headroom. The fallback is conservative for unmeasured files.
const partLevel=Number.isFinite(data.mixHeadroom)&&data.mixHeadroom>0&&data.mixHeadroom<=1?data.mixHeadroom:Math.min(.23,.98/Math.max(1,data.stems.length));
const repeats=new Map();
for(const s of slots)repeats.set(s.m,(repeats.get(s.m)||0)+1);
const partLabel=s=>s.m+'小節'+(repeats.get(s.m)>1?'・'+s.turn+'周目':'');
const optionList=()=>slots.map((s,i)=>new Option(partLabel(s),String(i)));
for(const key of ['position','loopStart','loopEnd'])$(key).replaceChildren(...optionList());
$('seek').max=String(data.duration);
const third=data.song==='donpan'?slots.findIndex(s=>s.m===8&&s.turn===3):-1;const head=0;if(third<0)$('third').hidden=true;
$('loopStart').value=String(head);$('loopEnd').value=String(Math.min(head+3,slots.length-1));
for(const [name,m] of Object.entries(data.sections)){
 const btn=document.createElement('button');btn.type='button';btn.className='mini';btn.textContent=name;
 btn.setAttribute('aria-label',name+'・'+m+'小節へ');btn.onclick=()=>jump(slots.find(s=>s.m===m).t,wantsPlayback());$('sections').append(btn);
}
for(const s of data.stems){
 $('view').add(new Option(s.label,s.id));
 const box=document.createElement('div');box.className='stem';box.style.setProperty('--soft',s.fill);
 const label=document.createElement('label'), c=document.createElement('input');
 c.type='checkbox';c.checked=true; c.setAttribute('aria-label',s.label+'を鳴らす');label.append(c,' '+s.label);
 const vol=document.createElement('input');vol.type='range';vol.min=0;vol.max=100;vol.value=100;vol.setAttribute('aria-label',s.label+'の音量');
 const btn=document.createElement('button');btn.type='button';btn.className='mini';btn.textContent='ソロ';btn.setAttribute('aria-label',s.label+'だけ鳴らす');
 btn.setAttribute('aria-pressed','false');
 btn.onclick=()=>{
  if(document.body.classList.contains('dock-ui')){toggleStemSolo(s.id);return;}
  for(const [id,k] of Object.entries(controls))k.c.checked=(id===s.id);
  applyPartSelection();$('view').value=s.id;shape();
 };
 controls[s.id]={c,vol,btn};c.onchange=()=>applyPartSelection();vol.oninput=mix;box.append(label,vol,btn);$('mixer').append(box);
}
function mix(){
 if(state.master)state.master.gain.setTargetAtTime(Number(masterVolume.value)/100,state.ctx.currentTime,.018);
 for(const [id,{c,vol}] of Object.entries(controls)){
   const g=state.gains.get(id);
   if(g)g.gain.setTargetAtTime(c.checked?Number(vol.value)*partLevel/100:0,state.ctx.currentTime,.012);
 }
}
$('allOn').onclick=$('allOff').onclick=e=>{for(const k of Object.values(controls))k.c.checked=e.currentTarget.id==='allOn';applyPartSelection();};
const seg=embedded.segmentSeconds, cache=new Map();
function toggleStemSolo(id){
 if(!controls[id])return;
 if(soloSession?.id===id){
  const remembered=soloSession.previous;
  soloSession=null;
  for(const [key,k] of Object.entries(controls))k.c.checked=remembered.has(key);
 }else{
  const previous=soloSession?.previous||checkedParts();
  if(!soloSession&&previous.size===1&&previous.has(id)){
   for(const k of Object.values(controls))k.c.checked=true;
  }else{
   soloSession={id,previous};
   for(const [key,k] of Object.entries(controls))k.c.checked=key===id;
  }
 }
 applyPartSelection(true);
}
function applyPartSelection(preserveSolo=false){
 if(!preserveSolo)soloSession=null;
 const next=checkedParts(),previous=selectedParts;
 selectedParts=next;mix();paintMixerFailure();refreshFocusMix();
 const added=[...next].filter(id=>!previous.has(id));
 if(state.playing&&added.length)bringInParts(added,state.token);
 else if(state.starting&&added.length){
  const t=state.base;++state.token;stop();state.base=t;start();
 }
 // Stop requests for newly muted parts; leave decoded data available for instant reuse.
 for(const [i,batch] of cache){
  for(const [id,item] of batch)if(!next.has(id)&&!item.done){batch.delete(id);item.abort.abort();}
  if(!batch.size)cache.delete(i);
 }
}
function audioContext(){
 if(!state.ctx){
  state.ctx=new(window.AudioContext||window.webkitAudioContext)({sampleRate:embedded.sampleRate});
  state.master=state.ctx.createGain();
  state.master.gain.value=Number(masterVolume.value)/100;
  state.master.connect(state.ctx.destination);
  state.metroMaster=state.ctx.createGain();state.metroMaster.gain.value=metroVolume;state.metroMaster.connect(state.master);
  for(const p of data.stems){const n=state.ctx.createGain();n.gain.value=0;n.connect(state.master);state.gains.set(p.id,n);}
 }
 return state.ctx;
}
function trim(keep){
 for(const [i,batch] of cache){
  if(keep.has(i))continue;
  cache.delete(i);
  for(const item of batch.values())if(!item.done)item.abort.abort();
 }
}
function indexFor(t){return Math.max(0,Math.min(Math.floor((t+0.000001)/seg),Math.ceil(data.duration/seg)-1));}
const waitForAudioRetry=(ms,signal)=>new Promise((resolve,reject)=>{
 if(signal.aborted){reject(new DOMException('Audio fetch canceled','AbortError'));return;}
 const stop=()=>{clearTimeout(timer);reject(new DOMException('Audio fetch canceled','AbortError'));};
 const timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve();},ms);
 signal.addEventListener('abort',stop,{once:true});
});
async function fetchAudioStem(url,signal,label){
 for(let attempt=0;attempt<3;attempt++){
  const request=new AbortController();
  const forward=()=>request.abort(signal.reason);
  if(signal.aborted)forward();else signal.addEventListener('abort',forward,{once:true});
  const timer=setTimeout(()=>request.abort(new DOMException('Audio request timed out','TimeoutError')),5700);
  try{
   const resp=await fetch(url,{signal:request.signal});
   if(!resp.ok){const err=Error(label+' の音源を取得できません');err.permanent=resp.status<500&&resp.status!==429;throw err;}
   return await resp.arrayBuffer();
  }catch(error){
   if(signal.aborted)throw new DOMException('Audio fetch canceled','AbortError');
   if(error.permanent||attempt===2)throw error;
  }finally{clearTimeout(timer);signal.removeEventListener('abort',forward);}
  await waitForAudioRetry(attempt===0?170:550,signal);
 }
}
function readStem(i,p){
 let batch=cache.get(i);if(!batch){batch=new Map();cache.set(i,batch);}
 const hit=batch.get(p.id);if(hit)return hit.promise;
 const item={abort:new AbortController(),done:false,promise:null};
 item.promise=(async()=>{
  const raw=await fetchAudioStem(embedded.tracks[p.id][i],item.abort.signal,p.label);
  const b=await state.ctx.decodeAudioData(raw);
  if(Math.abs(b.duration-Math.min(seg,data.duration-i*seg))>.017)throw Error(p.label+' の音声長が一致しません');
  item.done=true;return b;
 })().catch(e=>{
  if(batch.get(p.id)===item)batch.delete(p.id);
  throw e;
 });
 batch.set(p.id,item);return item.promise;
}
async function readSegment(i,token){
 let failures=0;
 const buffers=await Promise.all(data.stems.map(p=>!selectedParts.has(p.id)?null:readStem(i,p).catch(e=>{
  if(e.name!=='AbortError'&&selectedParts.has(p.id)){failures++;failStem(p.id,token);}
  return null;
 })));
 if(token===state.token&&failures&&selectedParts.size&&!buffers.some(Boolean))throw Error('音源を開けませんでした。再試行できます。');
 return buffers;
}
function limits(){
 const a=Number($('loopStart').value),b=Number($('loopEnd').value);
 return [slots[a].t,slots[Math.max(a,b)].until];
}
function clock(audioAt=state.ctx?.currentTime){
 if(!state.playing)return state.base;
 const elapsed=Math.max(0,Math.min(audioAt,state.scheduledAt)-state.when);
 if(!state.loop)return Math.min(data.duration,state.base+elapsed);
 const [a,b]=limits(),l=b-a;
 return a+((state.base-a+elapsed)%l+l)%l;
}
function stop(preserveRepeat=false){
 clearInterval(state.timer);
 for(const n of state.sources){try{n.stop();}catch{}n.disconnect();}
 resetViewportFollow();resetCountIn();clearWindowMetronome();updateReturnToPlayhead(null);
 missingStems.clear();paintMixerFailure();
 state.sources=[];state.windows=[];state.playing=false;state.starting=false;state.loading=null;if(!preserveRepeat||repeatZoomBack)cancelRepeatScale();$('play').textContent='▶ 再生';$('play').dataset.playing='false';
}
function jump(t,keep=false,stay=false,pause=false){
 if(!stay&&Math.abs(t-clock())>.08)clearViewportHold();
 ++state.token;stop(pause);state.base=Math.max(0,Math.min(t,data.duration-.001));
 const [a,b]=limits();
 if(state.loop&&(state.base<a||state.base>=b)){state.loop=false;$('loop').setAttribute('aria-pressed','false');}
 const here=plan(state.base);
 trim(new Set(keep?[here.i,indexFor(here.after)]:[here.i]));
 refreshLoopUI();
 state.tapViewport=stay?slots.findLastIndex(s=>s.t<=state.base+.0001):null;
 draw(state.base,true);if(keep)start();
}
// Smooth only the discontinuity at custom A/B boundaries, never file-chunk edges.
function connectLoopVoice(ctx,source,destination,window,when,end){
 const inEnd=window.at+.0012,outStart=end-.0025;
 const fadeIn=window.wrapIn&&when<inEnd-1e-5;
 const fadeOut=window.wrapOut&&Math.abs(window.end-end)<.003;
 if(!fadeIn&&!fadeOut){source.connect(destination);return null;}
 const gain=ctx.createGain(),g=gain.gain;
 const floor=Math.min(end,Math.max(when,inEnd));
 const top=fadeOut?Math.min(end,Math.max(fadeIn?floor:when,outStart)):end;
 g.setValueAtTime(fadeIn?Math.max(0,Math.min(1,(when-window.at)/.0012)):1,when);
 if(fadeIn&&floor>when)g.linearRampToValueAtTime(1,floor);
 if(fadeOut){
  if(top<end){g.setValueAtTime(1,top);g.linearRampToValueAtTime(0,end);}
  else if(end>when)g.linearRampToValueAtTime(0,end);
 }
 source.connect(gain);gain.connect(destination);return gain;
}
function attachWindowStem(window,p,buffer){
 if(!buffer||!selectedParts.has(p.id)||window.voices.has(p.id))return;
 const when=Math.max(window.at,state.ctx.currentTime+.008);
 const off=Math.max(0,window.media-window.index*seg+when-window.at),duration=Math.min(window.end-when,buffer.duration-off);
 if(duration<=.001)return;
 const n=state.ctx.createBufferSource();n.buffer=buffer;
 const edgeGain=connectLoopVoice(state.ctx,n,state.gains.get(p.id),window,when,when+duration);
 window.voices.add(p.id);state.sources.push(n);
 if(missingStems.delete(p.id))paintMixerFailure();
 n.onended=()=>{state.sources=state.sources.filter(x=>x!==n);n.disconnect();edgeGain?.disconnect();};
 n.start(when,off,duration);
}
function schedule(buffers,at,media,until){
 state.windows=state.windows.filter(w=>w.end>state.ctx.currentTime-.1);
 const [a,b]=state.loop?limits():[NaN,NaN];
 const window={index:indexFor(media),at,media,end:at+until-media,voices:new Set(),metro:new Map(),
  wrapIn:Math.abs(media-a)<.000001,wrapOut:Math.abs(until-b)<.000001};
 state.windows.push(window);
 data.stems.forEach((p,j)=>attachWindowStem(window,p,buffers[j]));
 startWindowMetronome(window);
}
function bringInParts(ids,token){
 const active=state.windows.filter(w=>w.end>state.ctx.currentTime+.008);
 for(const id of ids){
  const p=data.stems.find(x=>x.id===id);if(!p)continue;
  for(const window of active){
   if(window.voices.has(id))continue;
   readStem(window.index,p).then(buffer=>{
    if(state.playing&&state.token===token&&state.windows.includes(window))attachWindowStem(window,p,buffer);
   }).catch(e=>{
    if(state.playing&&e.name!=='AbortError')failStem(id,token);
   });
  }
 }
}
function plan(media){
 const i=indexFor(media),[a,b]=limits();
 const end=Math.min((i+1)*seg,state.loop?b:data.duration);
 return {i,end,after:state.loop&&end>=b-0.000001?a:end};
}
async function pump(token){
 if(state.pumping===token||!state.playing||token!==state.token)return;
 if(!state.loop&&state.scheduledMedia>=data.duration-0.000001)return;
 if(state.scheduledAt-state.ctx.currentTime>9)return;
 state.pumping=token;
 try{
  for(let n=0;n<18&&state.playing&&state.token===token&&state.scheduledAt-state.ctx.currentTime<9;n++){
   const media=state.scheduledMedia;if(!state.loop&&media>=data.duration-0.000001)break;
   const p=plan(media),buffers=await readSegment(p.i,token);
   if(token!==state.token||!state.playing)return;
   if(state.scheduledAt<state.ctx.currentTime+.009){
    ++state.token;stop();state.base=media;$('status').textContent='音源の続きを読み込みました';await start();return;
   }
   schedule(buffers,state.scheduledAt,media,p.end);
   state.scheduledAt+=p.end-media;state.scheduledMedia=p.after;
   trim(new Set([indexFor(clock()),p.i,indexFor(p.after)]));
  }
 }catch(e){
  if(token!==state.token)return;
  const t=clock();++state.token;stop();state.base=t;draw(t,true);$('status').textContent=e.message||'音源を開けません';
 }finally{if(state.pumping===token)state.pumping=null;}
}
async function start(offerCountIn=false){
 if(wantsPlayback())return;
 const token=++state.token;const [a,b]=limits();
 if(state.loop&&(state.base<a||state.base>=b))state.base=a;
 if(state.base>=data.duration-.002){state.base=0;clearViewportHold();state.tapViewport=null;draw(0,true);}
 const p=plan(state.base);state.starting=true;$('status').textContent='音源を読み込み中…';
 try{
  const ctx=audioContext();await ctx.resume();if(token!==state.token)return;
  const loading=readSegment(p.i,token);state.loading=loading;
  const buffers=await loading;if(token!==state.token)return;
  state.loading=null;state.starting=false;
  state.when=offerCountIn&&countInOn?cueCountIn(ctx,state.base):ctx.currentTime+.075;state.scheduledAt=state.when+p.end-state.base;
  state.scheduledMedia=p.after;
  trim(new Set([p.i,indexFor(p.after)]));mix();
  schedule(buffers,state.when,state.base,p.end);
  state.playing=true;$('play').textContent='一時停止';$('play').dataset.playing='true';draw(state.base,true);
  state.timer=setInterval(()=>pump(token),250);pump(token);
 }catch(e){if(token!==state.token)return;state.loading=null;state.starting=false;$('status').textContent=e.message||'音源を開けません';}
}
const visible=()=>data.stems.find(p=>p.id===$('view').value);
function shape(redraw=true){
 const box=visible(),scale=state.scale,partSheet=box&&embedded.partViews?.[box.id];
 const top=partSheet?0:box?box.top:0,bottom=partSheet?partSheet.height:box?box.bottom:data.height;
 const width=partSheet?.width||data.width,height=partSheet?.height||data.height;
 const src=partSheet?.file||embedded.score;
 if($('score').getAttribute('src')!==src)$('score').setAttribute('src',src);
 $('paper').style.width=width*scale+'px';$('paper').style.height=((bottom-top)*scale+numberBand)+'px';
 $('score').style.cssText=`width:${width*scale}px;height:${height*scale}px;top:${numberBand-top*scale}px`;
 const strip=$('paper').querySelector('.horizontal-measure-numbers');
 if(strip)strip.style.width=width*scale+'px';
 moveScoreViewport(null,0);if(redraw)draw(audibleClock(),true);
}
$('view').onchange=shape;
function fmt(t){
 return Math.floor(t/60)+':'+(t%60).toFixed(1).padStart(4,'0');
}
function interpolateTrack(knots,input){
 if(input<=knots[0][0])return knots[0][1];
 for(let i=1;i<knots.length;i++){
  const [r,x]=knots[i];if(input<=r){
   const [l,y]=knots[i-1];return y+(x-y)*(input-l)/Math.max(.00001,r-l);
  }
 }
 return knots[knots.length-1][1];
}
function cursorPosition(t,slot,i){
 const segments=data.cursorTempo?.[i],pitch=data.cursorAnchors;
 const played=Math.max(0,t-slot.t);
 const fraction=segments?interpolateTrack(segments,played):Math.min(1,played/Math.max(.00001,slot.until-slot.t));
 const part=visible()?.id||'ensemble';
 const forMeasure=m=>{
  const own=pitch?.[part]?.[m-1];return own?.length?own:pitch?.ensemble?.[m-1];
 };
 if(cursorIntroA!==null&&slot.m<cursorIntroA){
  const next=slots[i+1], continuous=next&&next.m===slot.m+1;
  const end=continuous?next.x:slot.x+slot.w;
  let x=slot.x+(end-slot.x)*fraction;
  // Hand the last beat of the intro to the first note of section A without a
  // jump caused by different barline vs. notehead origins.
  if(continuous&&next.m===cursorIntroA){
   const first=Math.max(slot.x,forMeasure(next.m)?.[0]?.[1]??end);
   const span=Math.max(.12,2.1*Math.max(0,end-first)/Math.max(1,end-slot.x));
   if(span>=1)return slot.x+(first-slot.x)*fraction;
   const blend=Math.max(0,Math.min(1,1+(fraction-1)/span));
   x+=(first-end)*blend*blend;
  }
  return x;
 }
 const points=forMeasure(slot.m);
 const x=points?.length?interpolateTrack(points,fraction):slot.x+slot.w*fraction;
 const next=slots[i+1];
 // A normal bar boundary has a visual gap between its barline and the next note head.
 // Cross it before the next attack, accelerating after the current bar's final anchor.
 if(!next||next.m!==slot.m+1)return x;
 const nextPoints=forMeasure(next.m);
 const nextStart=nextPoints?.length?interpolateTrack(nextPoints,0):next.x;
 const endpoint=points?.length?points[points.length-1][1]:slot.x+slot.w;
 const anchor=points?.length>1?points[points.length-2][0]:.74;
 if(fraction<=anchor)return x;
 const k=Math.max(0,Math.min(1,(fraction-anchor)/Math.max(.00001,1-anchor)));
 return x+(nextStart-endpoint)*k*k;
}
function paintPlaybackCursor(t,slot,i){
 const x=cursorPosition(t,slot,i)*state.scale;
 const mark=$('marker');mark.hidden=false;
 mark.style.transform='translate3d('+x+'px,0,0)';
 return x;
}

function draw(t,force=false){
 if(!state.playing||!$('seek').matches(':active'))$('seek').value=String(t);
 const time=fmt(t)+' / '+fmt(data.duration);
 if($('time').textContent!==time)$('time').textContent=time;
 let i=slots.findLastIndex(p=>p.t<=t+.0001);if(i<0)i=0;
 const slot=slots[i], area=$('scroll');
 const now=performance.now();
 const previous=state.last>=0?slots[state.last]:null;
 const turned=!force&&state.playing&&previous&&(
  i!==state.last&&slot.m<previous.m||state.loop&&Number.isFinite(lastViewportClock)&&t<lastViewportClock-.04);
 lastViewportClock=t;
 paintPrintedReturnCue(t,i);
 if(!vertical&&compactZoom){
  if(!state.loop&&loopAutoZoom&&!manualViewport)restoreLoopZoom(now);
  if(state.playing&&turned&&viewportFollowing&&!manualViewport){
   if(!state.loop&&snapPrintedRepeat(i))landPrintedRepeat(t,slot,i);
   else if(!reducedScoreMotion.matches){
    if(state.loop)considerLoopZoom(now);
    else centerRepeatPass(i,state.last);
   }
  }
  if(centeredRepeat&&i>centeredRepeat.through){centeredRepeat=null;followEasing=true;}
  advanceLoopZoom(now);
  advanceRepeatZoom(now,t,slot,i);
 }
 if(state.tapViewport!=null&&state.tapViewport!==i)state.tapViewport=null;
 if(vertical)drawPageViewport(t,slot,i,force,turned);
 else{
  const x=paintPlaybackCursor(t,slot,i);
  updateReturnToPlayhead(x);
  if(state.playing){
   if(viewportCanFollow(x)){
    if(state.loop)settleLoopViewport({x});
     else if(!followHeldPrintedRepeat(x,now,i)&&!leadRepeatViewport(t,i))followScoreCursor(x,now);
   }
  }else if(force&&!manualViewport&&state.tapViewport==null){
   if(state.loop&&compactZoom)settleLoopViewport({x},true);
   else moveScoreViewport(Math.max(0,x-followInset(area)));
  }
 }
 if(i===state.last&&!force)return;
 state.last=i;
 $('position').value=String(i);
 refreshLabTransport(slot);refreshRehearsalNav(i);
 if(state.playing||force)recordPracticePosition(slot,t);
 if(!state.starting)$('status').textContent=(state.playing?'再生中':'待機中')+' · '+partLabel(slot);
}
$('play').onclick=()=>wantsPlayback()?jump(audibleClock(),false,true,true):start(true);
$('zero').onclick=()=>jump(0,wantsPlayback());
$('third').onclick=()=>{jump(slots[third].t);start();};
$('position').onchange=()=>jump(slots[Number($('position').value)].t,wantsPlayback());
$('seek').onchange=()=>jump(Number($('seek').value),wantsPlayback());
$('loop').onclick=()=>{
 const t=audibleClock(),playing=wantsPlayback();
 state.loop=!state.loop;
 $('loop').setAttribute('aria-pressed',String(state.loop));const [a,b]=limits();
 jump(state.loop&&!(a<=t&&t<b)?a:t,playing);
};
for(const id of ['loopStart','loopEnd'])$(id).onchange=()=>{
 loopDraft[id==='loopStart'?'a':'b']=true;saveLoopDraft();
 if(!state.loop){refreshLoopUI();return;}
 jump(limits()[0],wantsPlayback());
};
function heardContextTime(ctx, now=performance.now()){
 const renderTime=ctx.currentTime;
 try {
  const stamp=ctx.getOutputTimestamp?.();
  if(stamp&&stamp.contextTime>0&&stamp.performanceTime>0){
   const age=(now-stamp.performanceTime)/1000, sceneTime=stamp.contextTime+age;
   if(age>=-.08&&age<.6&&sceneTime>=renderTime-1&&sceneTime<=renderTime+.08)return Math.max(0,Math.min(renderTime,sceneTime));
  }
 } catch {}
 const base=Number.isFinite(ctx.baseLatency)&&ctx.baseLatency>0?ctx.baseLatency:0;
 const output=Number.isFinite(ctx.outputLatency)&&ctx.outputLatency>0?ctx.outputLatency:0;
 return Math.max(0,renderTime-Math.min(.45,base+output));
}
const visualClocks=new WeakMap();
function stableHeardTime(ctx,now=performance.now()){
 const target=heardContextTime(ctx,now),prev=visualClocks.get(ctx);
 let time=target;
 if(prev&&now>=prev.now&&now-prev.now<=600){
  const delta=(now-prev.now)/1000;
  const expected=prev.time+delta;
  const allowance=Math.min(.012,delta*.10);
  const adjust=Math.max(-allowance,Math.min(allowance,target-expected));
  time=Math.min(ctx.currentTime,Math.max(prev.time,expected+adjust));
 }
 visualClocks.set(ctx,{time,now});
 return time;
}
function audibleClock(){
 return state.playing&&state.ctx?clock(stableHeardTime(state.ctx)):state.base;
}
function tick(){
 if(state.playing){
  showCountIn();
  const t=audibleClock();
  if(!state.loop&&t>=data.duration){stop();state.base=data.duration;draw(state.base,true);}
  else{
   draw(t);
   // The cursor already holds at scheduledAt; tell the reader why instead of leaving “再生中”.
   if(state.pumping===state.token&&state.ctx.currentTime>=state.scheduledAt+.1&&heardContextTime(state.ctx)>=state.scheduledAt){
    const status=$('status'),msg='音源の続きを読み込み中…';
    if(status.textContent!==msg)status.textContent=msg;
   }
  }
 }
 requestAnimationFrame(tick);
}
const playerConfig=new URLSearchParams(location.search);
// Tegami keeps a steady beat through its intro; every other bar uses note anchors.
const firstSectionA=data.song==='tegami'
 ?Object.entries(data.sections||{}).find(([key])=>key.trim().normalize('NFKC').toUpperCase()==='A')?.[1]
 :null;
const cursorIntroA=Number.isInteger(firstSectionA)&&firstSectionA>1?firstSectionA:null;

if(playerConfig.get('simple')==='1'){
 document.body.classList.add('compact','dock-ui');
 const panel=$('primary-controls'), tool=document.createElement('div');tool.className='compact-toolbar';
 const make=(key,name)=>{
  const b=document.createElement('button');b.type='button';b.className='dock-btn';b.id=key+'-button';b.textContent=name;b.title=name;
  b.setAttribute('aria-expanded','false');b.setAttribute('aria-controls',key+'-popup');
  const pop=document.createElement('section');pop.id=key+'-popup';pop.className='dock-pop';pop.hidden=true;
  pop.setAttribute('aria-label',name);
  const heading=document.createElement('div');heading.className='dock-heading';
  const h=document.createElement('strong');h.textContent=name;
  const x=document.createElement('button');x.type='button';x.textContent='閉じる';x.className='dock-close';
  x.onclick=()=>{showPopup(null);(key==='loop-tools'?$('measures-button'):b)?.focus();};heading.append(h,x);pop.append(heading);
  return {b,pop};
 };
 const bars=make('measures','小節'),mixPanel=make('volume','音量'),loopPanel=make('loop-tools','ループ');
 const volumeTip=document.createElement('span');volumeTip.className='volume-first-tip';volumeTip.hidden=true;
 volumeTip.setAttribute('role','status');volumeTip.textContent='「音量」でパートごとの音量やソロを調整できます';
 let tipUsed=false, tipTimer=0;
 function dismissVolumeTip(){clearTimeout(tipTimer);volumeTip.hidden=true;}
 let opened=null;
 window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==window.parent||e.data?.type!=='flat-view-show-mix-tip'||tipUsed)return;
  tipUsed=true;
  if(opened)return;
  volumeTip.hidden=false;
  const anchor=mixPanel.b.getBoundingClientRect(), tip=volumeTip.getBoundingClientRect();
  const arrow=Math.min(Math.max(12,tip.width-12),Math.max(12,anchor.left+anchor.width/2-tip.left));
  volumeTip.style.setProperty('--fv5-tip-arrow',Math.round(arrow)+'px');
  tipTimer=setTimeout(dismissVolumeTip,5000);
 });
 function showPopup(which){
  if(which){dismissVolumeTip();if(which===mixPanel)tipUsed=true;}
  opened=which;
  bars.b.setAttribute('aria-controls',(which===loopPanel?loopPanel:bars).pop.id);
  for(const x of [bars,mixPanel,loopPanel]){
   x.pop.hidden=x!==which;x.b.setAttribute('aria-expanded',String(x===which||x===bars&&which===loopPanel));
  }
 }
 for(const x of [bars,mixPanel,loopPanel])x.b.onclick=event=>{
  const show=opened!==x;showPopup(show?x:null);
  if(!show)return;
  x.pop.scrollTop=0;
  if(event.detail===0||x===loopPanel)x.pop.querySelector('.dock-close')?.focus({preventScroll:true});
 };
 const barForm=document.createElement('form');barForm.className='measure-number-form';barForm.noValidate=true;
 const barLabel=document.createElement('label');barLabel.htmlFor='measure-number';barLabel.textContent='小節番号';
 const barInput=document.createElement('input');
 barInput.id='measure-number';barInput.type='text';barInput.inputMode='numeric';
 barInput.autocomplete='off';barInput.enterKeyHint='go';barInput.placeholder='例：20';
 const moveButton=document.createElement('button');moveButton.type='button';moveButton.textContent='移動';
 const barError=document.createElement('small');barError.id='measure-number-error';barError.hidden=true;
 let pickup=null;
 const pickupButton=document.createElement('button');pickupButton.type='button';pickupButton.className='lab-pickup';pickupButton.hidden=true;
 pickupButton.onclick=()=>{
  if(!pickup)return;
  clearViewportHold();jump(pickup.t,wantsPlayback());showPopup(null);bars.b.focus({preventScroll:true});
 };
 window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==window.parent||e.data?.type!=='flat-view-test5-pickup')return;
  const {m,turn}=e.data;
  pickup=Number.isInteger(m)&&Number.isInteger(turn)&&slots.find(s=>s.m===m&&s.turn===turn);
  pickupButton.hidden=!pickup;if(pickup)pickupButton.textContent='前回の続き：'+partLabel(pickup)+'へ';
 });
 barError.setAttribute('role','alert');barInput.setAttribute('aria-describedby',barError.id);
 function clearMeasureError(){barError.hidden=true;barError.textContent='';barInput.removeAttribute('aria-invalid');}
 barInput.addEventListener('input',clearMeasureError);
 function submitMeasure(){
  clearMeasureError();
  const text=barInput.value.normalize('NFKC').trim();
  const slot=/^[0-9]+$/.test(text)?chooseMeasureSlot(scoreTapTargets.get(Number(text))):null;
  if(!slot){
   barInput.setAttribute('aria-invalid','true');
   barError.hidden=false;barError.textContent=text?'その小節番号はありません。':'小節番号を入力してください。';
   barInput.focus();return;
  }
  barInput.blur();barInput.value='';clearViewportHold();
  jump(slot.t,wantsPlayback());showPopup(null);bars.b.focus({preventScroll:true});
 }
 moveButton.addEventListener('click',submitMeasure);
 barInput.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();submitMeasure();}});
 barForm.addEventListener('submit',e=>e.preventDefault());
 barForm.append(barLabel,barInput,moveButton,barError);bars.pop.append(pickupButton,barForm);
 const markButtons=document.createElement('div');markButtons.className='dock-rehearsal-buttons';
 const markHint=document.createElement('small');markHint.textContent='練習記号';
 const currentMark=document.createElement('small');currentMark.className='lab-current-section';currentMark.hidden=true;
 const markHeader=document.createElement('div');markHeader.className='lab-rehearsal-title';markHeader.append(markHint,currentMark);
 const chapterOrder=Object.entries(data.sections).filter(([,m])=>slots.some(s=>s.m===m)).sort((a,b)=>a[1]-b[1]);
 const markAt=new Map();
 const buttonRow=document.createElement('div');buttonRow.className='dock-row';
 for(const [mark,measure] of chapterOrder){
  const matches=slots.filter(slot=>slot.m===measure);if(!matches.length)continue;
  const btn=document.createElement('button');btn.type='button';btn.textContent=mark;
  btn.setAttribute('aria-label','練習記号 '+mark+'（'+measure+'小節）');
  const collection=markAt.get(measure)||[];
  collection.push({mark,btn});markAt.set(measure,collection);
  btn.onclick=()=>{
   const match=chooseMeasureSlot(matches);
   clearViewportHold();jump(match.t,wantsPlayback());highlightRehearsalJump(match);showPopup(null);bars.b.focus({preventScroll:true});
  };
  buttonRow.append(btn);
 }
 if(buttonRow.children.length){
  const rehearsalMeasures=new Set(Object.values(data.sections));
  const rehearsalNav=document.createElement('div');rehearsalNav.className='lab-rehearsal-nav';
  let prev=-1,next=-1;
  const navButton=(direction,label)=>{
   const el=document.createElement('button');el.type='button';el.textContent=label;
   el.setAttribute('aria-label',label.replace(/[‹›]/g,'').trim());
   el.onclick=()=>{
    const i=direction<0?prev:next;if(i<0)return;
    clearViewportHold();jump(slots[i].t,wantsPlayback());highlightRehearsalJump(slots[i]);showPopup(null);bars.b.focus({preventScroll:true});
   };return el;
  };
  const back=navButton(-1,'‹ 前の練習記号'),forward=navButton(1,'次の練習記号 ›');
  const marks=slots.flatMap((slot,i)=>rehearsalMeasures.has(slot.m)?[i]:[]);
  refreshRehearsalNav=i=>{
   const m=slots[i]?.m;
   prev=marks.findLast(z=>z<i&&slots[z].m!==m)??-1;next=marks.find(z=>z>i&&slots[z].m!==m)??-1;
   back.disabled=prev<0;forward.disabled=next<0;
   const part=chapterOrder.findLast(([,start])=>start<=m)?.[1];
   currentMark.hidden=part===undefined;
   if(part!==undefined){
    const text='現在：'+markAt.get(part).map(e=>e.mark).join(' / ');
    if(currentMark.textContent!==text)currentMark.textContent=text;
   }
   for(const [at,group] of markAt)for(const entry of group){
    if(at===part)entry.btn.setAttribute('aria-current','location');
    else entry.btn.removeAttribute('aria-current');
   }
  };
  rehearsalNav.append(back,forward);markButtons.append(markHeader,buttonRow,rehearsalNav);bars.pop.append(markButtons);
 }

 const nativeLoop=panel.querySelector('details');
 const loopCard=document.createElement('div');loopCard.className='lab-loop-card';
 const rangeReadout=document.createElement('output');rangeReadout.className='lab-loop-range';rangeReadout.setAttribute('aria-live','polite');
 const loopHint=document.createElement('small');loopHint.textContent='譜面を長押ししてドラッグするか、始点と終点でA・Bを押します。';
 const setRow=document.createElement('div');setRow.className='lab-loop-points';
 const setPoint=(id,f)=>{
  const x=document.createElement('button');x.type='button';x.id=id;x.textContent=f==='a'?'A をここに':'B をここに';
  x.onclick=()=>{
   const curr=Math.max(0,slots.findLastIndex(slot=>slot.t<=audibleClock()+.0001));
   const other=$(f==='a'?'loopEnd':'loopStart');
   if(f==='a'?curr>Number(other.value):curr<Number(other.value))other.value=String(curr);
   $(f==='a'?'loopStart':'loopEnd').value=String(curr);
   loopDraft[f]=true;saveLoopDraft();
   if(state.loop){const [a,b]=limits(),t=audibleClock();jump(a<=t&&t<b?t:a,wantsPlayback());}
   refreshLoopUI();
  };return x;
 };
 setRow.append(setPoint('loop-mark-a','a'),setPoint('loop-mark-b','b'));
 const loopActions=document.createElement('div');loopActions.className='lab-loop-actions';
 const oneBar=document.createElement('button');oneBar.type='button';oneBar.textContent='この1小節だけ';
 oneBar.onclick=()=>{
  const i=Math.max(0,slots.findLastIndex(slot=>slot.t<=audibleClock()+.0001));
  $('loopStart').value=$('loopEnd').value=String(i);
  loopDraft.a=loopDraft.b=true;saveLoopDraft();
  if(!state.loop)$('loop').click();else jump(audibleClock(),wantsPlayback());
 };
 $('loop').classList.add('lab-loop-toggle');
 const eraseLoop=document.createElement('button');eraseLoop.type='button';eraseLoop.className='lab-loop-erase';eraseLoop.textContent='A/Bを消す';eraseLoop.hidden=true;
 eraseLoop.onclick=()=>{
  if(state.loop)$('loop').click();
  const at=Math.max(0,slots.findLastIndex(s=>s.t<=audibleClock()+.0001));
  $('loopStart').value=String(at);$('loopEnd').value=String(Math.min(slots.length-1,at+3));
  loopDraft.a=loopDraft.b=false;refreshLoopUI();saveLoopDraft();
 };
 window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==window.parent||e.data?.type!=='flat-view-test5-loop-restore'||loopDraft.a||loopDraft.b)return;
  const decode=v=>Number.isInteger(v?.m)&&Number.isInteger(v?.turn)?slots.findIndex(s=>s.m===v.m&&s.turn===v.turn):-1;
  const a=decode(e.data.a),b=decode(e.data.b);if(a<0&&b<0||a>=0&&b>=0&&a>b)return;
  $('loopStart').value=String(a>=0?a:b);$('loopEnd').value=String(b>=0?b:a);
  loopDraft.a=a>=0;loopDraft.b=b>=0;refreshLoopUI();
 });
 loopActions.append($('loop'),oneBar,eraseLoop);
 const countOption=document.createElement('label');countOption.className='lab-count-option';
 const countCheck=document.createElement('input');countCheck.type='checkbox';
 countCheck.addEventListener('change',()=>{countInOn=countCheck.checked;});
 countOption.append(countCheck,' 再生前にカウントイン');
 loopCard.append(rangeReadout,loopHint,setRow,loopActions);
 if(data.practicePulse?.length)loopCard.append(countOption);
 if(data.practiceBeatMap?.length){
  const metroOption=document.createElement('label');metroOption.className='lab-count-option';
  const metroCheck=document.createElement('input');metroCheck.type='checkbox';
  metroOption.append(metroCheck,' メトロノーム');
  const metroControl=document.createElement('label');metroControl.className='lab-metro-volume';metroControl.hidden=true;
  const metroScale=document.createElement('input');metroScale.type='range';metroScale.min='0';metroScale.max='100';metroScale.value='38';
  metroControl.append('クリック音量',metroScale);
  metroScale.oninput=()=>{
   metroVolume=Number(metroScale.value)/100;
   if(state.metroMaster)state.metroMaster.gain.setTargetAtTime(metroVolume,state.ctx.currentTime,.02);
  };
  metroCheck.onchange=()=>toggleMetronome(metroCheck.checked);
  refreshMetroUI=()=>{metroCheck.checked=metronomeOn;metroControl.hidden=!metronomeOn;};
  loopCard.append(metroOption,metroControl);
 }
 loopPanel.pop.append(loopCard,nativeLoop);
 const loopBack=document.createElement('button');
 loopBack.type='button';loopBack.className='fv5-loop-back';loopBack.textContent='‹ 小節';
 loopBack.onclick=()=>{showPopup(bars);loopPanel.b.focus({preventScroll:true});};
 loopPanel.pop.querySelector('.dock-heading').prepend(loopBack);
 const entry=document.createElement('div');entry.className='fv5-submenu';
 loopPanel.b.classList.add('fv5-submenu-button');loopPanel.b.textContent='ループ・メトロノーム ›';
 entry.append(loopPanel.b);
 if(window.parent!==window&&playerConfig.get('catalog')!=='1'){
  const classic=document.createElement('button');classic.type='button';classic.className='fv5-legacy-button';classic.textContent='Flat表示';
  classic.onclick=()=>window.parent.postMessage({type:'flat-view-test5-legacy'},location.origin);
  entry.append(classic);
 }
 bars.pop.append(entry);
 refreshLoopUI=()=>{
  const a=Number($('loopStart').value),b=Math.max(a,Number($('loopEnd').value));
  rangeReadout.textContent='A '+partLabel(slots[a])+'   →   B '+partLabel(slots[b]);
  $('loop').textContent=state.loop?'ループを解除':'この区間をループ';
  loopPanel.b.dataset.looping=String(state.loop);bars.b.dataset.looping=String(state.loop);
  loopPanel.b.setAttribute('aria-label',state.loop?'ループ・メトロノーム（動作中）':'ループ・メトロノーム');
  eraseLoop.hidden=!state.loop&&!loopDraft.a&&!loopDraft.b;
  paintLoopMarks();
 };
 const hiddenControls=document.createElement('div');hiddenControls.hidden=true;
 $('follow').checked=true;
 hiddenControls.append($('position'),$('follow'),$('view'),$('seek'),$('time'),$('zero'),$('third'));
 const volSection=$('mix-card');
 const soloFocus=document.createElement('div');soloFocus.className='lab-solo-focus';soloFocus.hidden=true;
 const soloLabel=document.createElement('span'),soloToggle=document.createElement('button');soloToggle.type='button';
 soloFocus.append(soloLabel,soloToggle);masterRow.after(soloFocus);
 const isFocusedSolo=id=>selectedParts.size===1&&selectedParts.has(id);
 refreshFocusMix=()=>{
  for(const part of data.stems){
   const btn=controls[part.id].btn,active=soloSession?.id===part.id;
   btn.setAttribute('aria-pressed',String(active));
   btn.textContent=active?'解除':'ソロ';
   btn.setAttribute('aria-label',part.label+(active?'のソロを解除':'だけ鳴らす'));
  }
  const parted=visible();soloFocus.hidden=!parted;if(!parted)return;
  soloLabel.textContent='表示中：'+parted.label;
  soloToggle.textContent=soloSession?.id===parted.id?'元のミックスに戻す':
    isFocusedSolo(parted.id)?'全パートを鳴らす':'このパートだけ聴く';
 };
 soloToggle.onclick=()=>{const parted=visible();if(parted)toggleStemSolo(parted.id);};
 mixPanel.pop.append(volSection);
 const labPosition=document.createElement('span');labPosition.className='lab-player-position';
 const labPositionLabel=document.createElement('small');labPositionLabel.textContent='現在';
 const labPositionValue=document.createElement('b');
 const mobilePosition=document.createElement('small');mobilePosition.className='lab-measure-pos';bars.pop.querySelector('.dock-heading strong').after(mobilePosition);
 labPosition.append(labPositionLabel,labPositionValue);
 refreshLabTransport=slot=>{
  const text=partLabel(slot);
  labPositionValue.textContent=text;mobilePosition.textContent='現在：'+text;
  labPosition.dataset.playing=String(state.playing);
 };
 tool.append($('play'),bars.b,mixPanel.b);panel.replaceChildren(tool,$('status'),mixerFailure,volumeTip,bars.pop,loopPanel.pop,mixPanel.pop,hiddenControls);
 refreshLoopUI();
 document.addEventListener('pointerdown',e=>{
  if(!opened||panel.contains(e.target))return;
  state.menuDismissPointer=e.pointerId;showPopup(null);
  setTimeout(()=>{if(state.menuDismissPointer===e.pointerId)state.menuDismissPointer=null;},0);
 },true);
 document.addEventListener('keydown',e=>{
  if(!opened||e.defaultPrevented)return;
  const popup=opened;
  if(e.key==='Escape'){
   e.preventDefault();showPopup(null);(popup===loopPanel?bars.b:popup.b).focus({preventScroll:true});return;
  }
  if(e.key!=='Tab'||!popup.pop.contains(e.target)||e.altKey||e.ctrlKey||e.metaKey)return;
  const items=[...popup.pop.querySelectorAll('button,input,select,textarea,a[href],summary,[tabindex]')]
   .filter(node=>node.tabIndex>=0&&!node.disabled&&node.getClientRects().length);
  const edge=e.shiftKey?items[0]:items.at(-1);
  if(e.target!==edge)return;
  const dock=[bars,mixPanel],next=popup===loopPanel?mixPanel:dock[dock.indexOf(popup)+1];
  e.preventDefault();showPopup(null);
  (e.shiftKey?(popup===loopPanel?bars.b:popup.b):next?.b||$('scroll')).focus({preventScroll:true});
 });
 const visualStatus=$('status'), speech=document.createElement('span');
 speech.id='lab-playback-announcement';speech.className='lab-screen-reader';
 speech.setAttribute('role','status');speech.setAttribute('aria-live','polite');speech.setAttribute('aria-atomic','true');
 visualStatus.removeAttribute('aria-live');visualStatus.setAttribute('aria-hidden','true');visualStatus.after(speech);
 let spoken='待機中';
 const announce=()=>{
  const value=visualStatus.textContent.trim(),regular=value.match(/^(待機中|再生中)(?: · |$)/)?.[1];
  visualStatus.classList.toggle('loading-note',Boolean(value&&!regular));
  const message=regular||value;
  if(message&&message!==spoken){spoken=message;speech.textContent=message;}
 };
 new MutationObserver(announce).observe(visualStatus,{childList:true,characterData:true,subtree:true});
 for(const slider of panel.querySelectorAll('input[type="range"]')){
  if(slider===$('seek'))continue;
  const label=()=>slider.setAttribute('aria-valuetext',slider.value+'%');
  label();slider.addEventListener('input',label);slider.addEventListener('change',label);
 }
 masterValue.setAttribute('aria-hidden','true');
 announce();
 state.scale=innerWidth<=600?1.12:.94;
 const part=playerConfig.get('part');
 if(data.stems.some(s=>s.id===part)){
  $('view').value=part;
 }
}
const sheetZoomZone=$('scroll');
const scrollGestures=new Map();
let programViewport=null;
function moveScoreViewport(left,top){
 const zone=$('scroll');
 if(left!=null)zone.scrollLeft=left;
 if(top!=null)zone.scrollTop=top;
 programViewport={x:zone.scrollLeft,y:zone.scrollTop,w:zone.clientWidth,h:zone.clientHeight};
}
let touchScrollStart=null,touchScrolling=false,manualViewport=false,lastViewportMotion=-Infinity;
let cursorVisibleSince=null, viewportFollowing=false, followFrame=null, followEasing=true;
let lastViewportClock=null,centeredRepeat=null,loopAutoZoom=null,loopZoomMotion=null;
const reducedScoreMotion=matchMedia('(prefers-reduced-motion: reduce)');
const repeatLeadSlots=new Array(slots.length).fill(-1),repeatLeadSeconds=1.55;
let leadRepeatPlan=null,repeatAutoScale=null,repeatZoomBack=null;
const printedReturnCue=document.createElement('span');
printedReturnCue.className='lab-printed-return-cue';printedReturnCue.hidden=true;
printedReturnCue.setAttribute('aria-hidden','true');
sheetZoomZone.after(printedReturnCue);
for(let i=slots.length-2,next=-1;i>=0;i--){
 if(slots[i+1].m<slots[i].m)next=i+1;
 repeatLeadSlots[i]=next;
}
function scaleForRepeat(scale){
 if(Math.abs(scale-state.scale)<.0001)return;
 state.fitAtMinimum=false;
 state.scale=scale;
 shape(false);
}
function cancelRepeatScale(){
 if(!repeatAutoScale)return;
 const base=repeatAutoScale,zone=sheetZoomZone;
 repeatAutoScale=null;repeatZoomBack=null;
 const before=zone.clientWidth*.5,source=(zone.scrollLeft+before)/state.scale;
 scaleForRepeat(base.scale);state.fitAtMinimum=base.fit;
 moveScoreViewport(source*state.scale-before);
}
function advanceRepeatZoom(now,t,slot,i){
 if(!repeatAutoScale||vertical||!state.playing)return;
 // Restore after the full printed repeat, not at the start of a second pass.
 if(!repeatZoomBack&&i>repeatAutoScale.through)repeatZoomBack={start:now,from:state.scale};
 if(!repeatZoomBack)return;
 const anim=repeatZoomBack,z=sheetZoomZone;
 const f=Math.max(0,Math.min(1,(now-anim.start)/1050));
 if(!f)return;
 const scoreX=cursorPosition(t,slot,i);
 const before=scoreX*state.scale-z.scrollLeft;
 scaleForRepeat(anim.from+(repeatAutoScale.scale-anim.from)*(f*f*(3-2*f)));
 moveScoreViewport(scoreX*state.scale-before);
 if(f===1){
  state.fitAtMinimum=repeatAutoScale.fit;
  repeatAutoScale=null;repeatZoomBack=null;
 }
}
function readabilityRepeat(next){
 const dest=slots[next],before=slots[next-1],width=sheetZoomZone.clientWidth;
 if(vertical||!dest||!before||!width||dest.m<=1)return false;
 const measures=before.m-dest.m;
 // Keep short repeats in view. For wider passages an aggressive zoom would
 // make the score unreadable, so keep the current scale and turn on the beat.
 if(measures<7||measures>12)return false;
 const needed=(before.x+before.w-dest.x)*(repeatAutoScale?.scale??state.scale);
 const usable=width-2*Math.min(width*.04,24);
 return needed>usable/.72;
}
function paintPrintedReturnCue(t,i){
 const next=repeatLeadSlots[i],dest=slots[next];
 const soon=dest&&dest.t-t>0&&dest.t-t<=1.2;
 const show=Boolean(compactZoom&&state.playing&&!state.loop&&viewportFollowing&&!manualViewport&&
  !loopDragRange&&$('follow').checked&&soon&&readabilityRepeat(next));
 printedReturnCue.hidden=!show;
 if(show&&printedReturnCue.dataset.measure!==String(dest.m)){
  printedReturnCue.dataset.measure=String(dest.m);
  printedReturnCue.textContent='↶ '+dest.m;
 }
}
function snapPrintedRepeat(next){
 const from=slots[next],before=slots[next-1];
 if(!from||!before)return false;
 if(from.m<=1||before.m-from.m>12||readabilityRepeat(next))return true;
 const width=sheetZoomZone.clientWidth;
 return !vertical&&width>0&&Math.abs(before.x+before.w-from.x)*(repeatAutoScale?.scale??state.scale)>width*3;
}
function landPrintedRepeat(t,slot,i){
 leadRepeatPlan=null;cancelRepeatScale();
 const z=sheetZoomZone,x=cursorPosition(t,slot,i)*state.scale;
 centeredRepeat=null;followEasing=false;
 moveScoreViewport(x-followInset(z));
}
function printedRepeatThrough(next){
 const first=slots[next].m,last=slots[next-1].m;
 let through=next;
 while(through+1<slots.length){
  const measure=slots[through+1].m;
  if(measure<first||measure>last)break;
  through++;
 }
 return through;
}
function leadRepeatViewport(t,i){
 if(reducedScoreMotion.matches)return false;
 const next=repeatLeadSlots[i],z=sheetZoomZone;
 if(next<0||snapPrintedRepeat(next)){leadRepeatPlan=null;return false;}
 const arrival=slots[next],left=arrival.t-t,w=z.clientWidth;
 if(left>repeatLeadSeconds||left<=0||w<=0){leadRepeatPlan=null;return false;}
 const destination=cursorPosition(arrival.t,arrival,next);
 const endSlot=slots[next-1],previous=cursorPosition(Math.max(endSlot.t,arrival.t-.00002),endSlot,next-1);
 if(!leadRepeatPlan||next!==leadRepeatPlan.next){
  leadRepeatPlan={next,at:t,from:z.scrollLeft,scale:state.scale};
  const widthNeeded=Math.abs(previous-destination);
  const base=repeatAutoScale?.scale??state.scale;
  const gutter=Math.min(w*.04,24);
  // Use nearly the entire viewport for the two positions. Centering the
  // destination before the jump would otherwise shrink the score about twice as much.
  const target=Math.min(base,Math.max(.035,base*.15,(w-2*gutter)/Math.max(1,widthNeeded)));
  if(target<base*.995){
   const holding=repeatAutoScale&&!repeatZoomBack&&next<=repeatAutoScale.through;
   const through=printedRepeatThrough(next);
   repeatAutoScale??={scale:base,fit:state.fitAtMinimum,through};
   if(!holding)Object.assign(repeatAutoScale,{from:next,left:Math.min(destination,previous),right:Math.max(destination,previous),motion:null});
   repeatAutoScale.through=Math.max(repeatAutoScale.through,through);
   repeatZoomBack=null;
   // On later passes keep this zoom; only a tighter fit may shrink it further.
   leadRepeatPlan.zoom=holding?Math.min(state.scale,target):target;
  }
 }
 const plan=leadRepeatPlan;
 const f=Math.min(1,Math.max(0,(t-plan.at)/Math.max(.05,arrival.t-plan.at)));
 const eased=f*f*(3-2*f);
 if(plan.zoom){
  const zf=Math.min(1,f/.82),ze=zf*zf*(3-2*zf);
  scaleForRepeat(plan.scale+(plan.zoom-plan.scale)*ze);
 }
 const line=paintPlaybackCursor(t,slots[i],i);
 const dest=destination*state.scale;
 const room=Math.min(w*.04,24);
 const low=line-w+room,high=line-room;
 const bothLow=Math.max(low,dest-w+room),bothHigh=Math.min(high,dest-room);
 const goal=bothLow<=bothHigh?Math.max(bothLow,Math.min(bothHigh,dest-w*.5)):dest-w*.5;
 const proposed=(plan.from*state.scale/plan.scale)*(1-eased)+goal*eased;
 // Keep the audible cursor visible during approach, and preserve both endpoints
 // once the pan is nearly complete. Center gently after the actual repeat.
 const pinBoth=f>=.86&&bothLow<=bothHigh;
 moveScoreViewport(Math.max(0,Math.min(z.scrollWidth-w,pinBoth?bothHigh:high,Math.max(pinBoth?bothLow:low,proposed))));
 return true;
}
function returnPadding(view){return Math.min(56,Math.round(view*.105));}
function considerLoopZoom(now){
 if(loopAutoZoom||loopZoomMotion)return;
 const box=activeLoopFootprint(),z=sheetZoomZone;
 if(!box||box.left===Infinity)return;
 const w=z.clientWidth,pad=Math.min(23,Math.round(w*.045)),span=box.right-box.left;
 if(w<=0||span<=w-2*pad)return;
 const aim=Math.max(minimumScoreScale(),state.scale*(w-2*pad)/span);
 if(aim>=state.scale*.995||aim<state.scale*.90||span*aim/state.scale>w-2*pad+.5)return;
 loopAutoZoom={base:state.scale,applied:aim};
 loopZoomMotion={from:state.scale,to:aim,start:now};
}
function restoreLoopZoom(now){
 const base=loopAutoZoom.base;
 loopAutoZoom=null;
 loopZoomMotion={from:state.scale,to:base,start:now};
}
function advanceLoopZoom(now){
 const m=loopZoomMotion;
 if(!m)return;
 if(vertical||manualViewport){loopZoomMotion=null;return;}
 const f=Math.min(1,Math.max(0,(now-m.start)/230));
 if(f===0)return;
 const z=sheetZoomZone,w=z.clientWidth,from=state.scale;
 const pivot=Math.min(w*.25,118);
 const source=(z.scrollLeft+pivot)/from;
 state.scale=m.from+(m.to-m.from)*(f*f*(3-2*f));
 shape(false);
 moveScoreViewport(source*state.scale-pivot);
 if(f===1)loopZoomMotion=null;
}
let layoutReadingAnchor=null;
function resetViewportFollow(){
 cursorVisibleSince=null;viewportFollowing=false;followFrame=null;followEasing=true;centeredRepeat=null;leadRepeatPlan=null;
}
function userMoveViewport(){
 layoutReadingAnchor=null;manualViewport=true;loopAutoZoom=null;loopZoomMotion=null;repeatAutoScale=null;repeatZoomBack=null;lastViewportMotion=performance.now();resetViewportFollow();
}
function clearViewportHold(){
 layoutReadingAnchor=null;manualViewport=false;lastViewportMotion=-Infinity;resetViewportFollow();
}
function followInset(zone){
 return Math.max(24,Math.min(72,Math.round(zone.clientWidth*.10)));
}
function viewportCanFollow(x,now=performance.now(),top=null,bottom=null){
 const zone=$('scroll');
 if(!$('follow').checked||loopDragRange||now<(state.followAfter||0)||
  touchScrolling||[...scrollGestures.values()].some(g=>g.active)||now-lastViewportMotion<240){
  resetViewportFollow();return false;
 }
 if(viewportFollowing)return true;
 const local=x-zone.scrollLeft;
 if(local<-.5||local>zone.clientWidth-.5||!zone.clientWidth||top!==null&&(bottom<zone.scrollTop||top>zone.scrollTop+zone.clientHeight)){cursorVisibleSince=null;return false;}
 if(cursorVisibleSince===null)cursorVisibleSince=now;
 if(now-cursorVisibleSince<2000)return false;
 layoutReadingAnchor=null;manualViewport=false;viewportFollowing=true;return true;
}
// Only printed backward repeats opt into centered tracking. An A/B region that is
// already visible keeps its quiet viewport, and dragging cancels all tracking.
function centerRepeatPass(from,to){
 const plan=leadRepeatPlan;
 leadRepeatPlan=null;
 if(plan){
  const dest=cursorPosition(slots[from].t,slots[from],from)*state.scale,z=sheetZoomZone;
  const local=dest-z.scrollLeft;
  if(local<5||local>z.clientWidth-5)moveScoreViewport(dest-z.clientWidth*.40);
 }
 const endBar=slots[to].m;
 let through=from;
 while(through+1<slots.length){
  const here=slots[through],next=slots[through+1];
  if(next.m<here.m||next.m>endBar)break;
  through++;
 }
 centeredRepeat={through,speed:null};
 followEasing=true;
}
function followHeldPrintedRepeat(x,now,i){
 const repeat=repeatAutoScale,z=sheetZoomZone,w=z.clientWidth;
 if(!repeat||repeatZoomBack||i<repeat.from||i>repeat.through||!w)return false;
 const scale=state.scale,max=Math.max(0,z.scrollWidth-w),pad=Math.min(5,w*.018);
 const l=Math.max(0,repeat.right*scale-w+pad),r=Math.min(max,repeat.left*scale-pad);
 if(l>r)return false; // Resize made the held span too wide; use normal visibility rules.
 const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
 const target=clamp(x-w*.5,l,r), old=repeat.motion;
 const dt=old?clamp(now-old.at,0,40):0;
 const from=old&&Math.abs(old.left-z.scrollLeft)<1.1?old.left:z.scrollLeft;
 const limit=clamp(w*.07,18,36)*dt/1000;
 const drift=clamp((target-from)*(1-Math.exp(-dt/1400)),-limit,limit);
 // Preserve fractional movement on browsers whose scrollLeft is an integer.
 let position=clamp(from+drift,0,max);
 if(x<position||x>position+w)position=clamp(position,Math.max(0,x-w+1),Math.min(max,x-1));
 repeat.motion={at:now,left:position};
 followFrame=null;leadRepeatPlan=null;
 if(Math.abs(position-z.scrollLeft)>=.55)moveScoreViewport(position);
 return true;
}
function followScoreCursor(x,now=performance.now()){
 const zone=$('scroll'),width=zone.clientWidth;
 const centered=centeredRepeat;
 const target=Math.max(0,Math.min(zone.scrollWidth-width,x-(centered?width*.5:followInset(zone))));
 const error=target-zone.scrollLeft;
 const dt=followFrame===null?16:Math.max(1,Math.min(40,now-followFrame.at));
 if(followFrame&&Math.abs(target-followFrame.target)>Math.max(35,width*.12))followEasing=true;
 followFrame={at:now,target};
 if(Math.abs(error)<1)return;
 if(centered&&centered.speed===null)centered.speed=Math.max(width*1.30,Math.abs(error)*1.55);
 if(followEasing&&Math.abs(error)<Math.max(4,width*.02))followEasing=false;
 const tau=centered?225:110;
 const maxStep=centered?centered.speed*dt/1000:Infinity;
 const easingStep=Math.max(1,Math.min(maxStep,Math.abs(error)*(1-Math.exp(-dt/tau))),dt*.16);
 const step=followEasing?Math.sign(error)*Math.min(Math.abs(error),easingStep):error;
 moveScoreViewport(zone.scrollLeft+step);
}
function installViewportInputs(zone){
 zone.tabIndex=0;zone.setAttribute('role','region');
 zone.setAttribute('aria-label','譜面。左右キーで小節移動、スペースで再生または一時停止');
 zone.setAttribute('aria-keyshortcuts','ArrowLeft ArrowRight Space');
 zone.addEventListener('wheel',e=>{if(e.deltaX||e.deltaY)userMoveViewport();},{passive:true});
 zone.addEventListener('scroll',()=>{
  const expected=programViewport;
  if(expected&&(zone.clientWidth!==expected.w||zone.clientHeight!==expected.h||
   Math.abs(zone.scrollLeft-expected.x)<1&&Math.abs(zone.scrollTop-expected.y)<1))return;
  userMoveViewport();
 },{passive:true});
 zone.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  const rect=zone.getBoundingClientRect();
  const thumb=e.pointerType==='mouse'&&(e.clientX>=rect.left+zone.clientWidth||e.clientY>=rect.top+zone.clientHeight);
  scrollGestures.set(e.pointerId,{x:e.clientX,y:e.clientY,active:thumb});
  if(thumb)userMoveViewport();
 },{passive:true});
 zone.addEventListener('pointermove',e=>{
  const g=scrollGestures.get(e.pointerId);if(!g||e.pointerType==='mouse'&&!g.active)return;
  if(g.active||Math.hypot(e.clientX-g.x,e.clientY-g.y)>5){g.active=true;userMoveViewport();}
 },{passive:true});
 for(const kind of ['pointerup','pointercancel'])window.addEventListener(kind,e=>{
  const g=scrollGestures.get(e.pointerId);if(g?.active)lastViewportMotion=performance.now();
  scrollGestures.delete(e.pointerId);
 },{passive:true});
 zone.addEventListener('touchstart',e=>{
  if(e.touches.length>=2){touchScrolling=true;userMoveViewport();}
  else if(e.touches.length===1)touchScrollStart=[e.touches[0].clientX,e.touches[0].clientY];
 },{passive:true});
 zone.addEventListener('touchmove',e=>{
  if(touchScrolling||e.touches.length>1||touchScrollStart&&e.touches.length&&Math.hypot(e.touches[0].clientX-touchScrollStart[0],e.touches[0].clientY-touchScrollStart[1])>5){
   touchScrolling=true;userMoveViewport();
  }
 },{passive:true});
 for(const kind of ['touchend','touchcancel'])window.addEventListener(kind,e=>{
  if(e.touches?.length)return;
  if(touchScrolling)lastViewportMotion=performance.now();
  touchScrolling=false;touchScrollStart=null;
 },{passive:true});
 zone.addEventListener('keydown',e=>{
  if(e.target===zone&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){
   if(e.code==='Space'){
    e.preventDefault();if(!e.repeat)$('play').click();return;
   }
   if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
    e.preventDefault();
    const i=Math.max(0,Math.min(slots.length-1,state.last+(e.key==='ArrowLeft'?-1:1)));
    clearViewportHold();jump(slots[i].t,wantsPlayback());return;
   }
  }
  if(/^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Home|End|PageUp|PageDown)$/.test(e.key))userMoveViewport();
 });
}
function minimumScoreScale(){
 const zone=$('scroll'), selected=visible();
 const partSize=selected&&(embedded.partViews?.[selected.id]?.height||selected.bottom-selected.top);
 const fit=(zone.clientHeight-10-numberBand)/Math.max(1,partSize||data.height);
 return Math.max(.035,Math.min(.5,fit));
}

const compactZoom=playerConfig.get('simple')==='1';
let touchZoom=null, gestureZoom=null, lastTouchZoom=0;
function zoomPoint(x,y){
 const box=sheetZoomZone.getBoundingClientRect();
 return {x:Number.isFinite(x)?Math.max(0,Math.min(sheetZoomZone.clientWidth,x-box.left)):sheetZoomZone.clientWidth/2,y:Number.isFinite(y)?Math.max(0,Math.min(sheetZoomZone.clientHeight,y-box.top)):sheetZoomZone.clientHeight/2};
}
function zoomAnchor(p){
 if(vertical)return pageZoomAnchor(p);
 return {x:(sheetZoomZone.scrollLeft+p.x)/state.scale,y:(sheetZoomZone.scrollTop+p.y)/state.scale,scale:state.scale};
}
function applyScoreZoom(scale,p,anchor=zoomAnchor(p),manual=true){
 if(vertical){zoomPage(scale,p,anchor);return;}
 const min=minimumScoreScale(),newScale=Math.max(min,Math.min(3,scale));
 state.fitAtMinimum=newScale<=min+.0001;
 if(Math.abs(state.scale-newScale)<.00001)return;
 if(manual&&compactZoom)userMoveViewport();
 state.scale=newScale; state.followAfter=performance.now()+700;
 shape();
 moveScoreViewport(anchor.x*state.scale-p.x,anchor.y*state.scale-p.y);
}
function midpoint(a,b){return zoomPoint((a.clientX+b.clientX)/2,(a.clientY+b.clientY)/2);}
function separation(a,b){return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);}
if(compactZoom){
 installViewportInputs(sheetZoomZone);
 new ResizeObserver(()=>{
  if(vertical||!state.fitAtMinimum)return;
  const min=minimumScoreScale();if(Math.abs(min-state.scale)>.001)applyScoreZoom(min,zoomPoint(),undefined,false);
 }).observe(sheetZoomZone);
 sheetZoomZone.addEventListener('touchstart',e=>{
  if(e.touches.length!==2)return;
  const [a,b]=Array.from(e.touches),span=separation(a,b);
  if(span<6)return;
  e.preventDefault(); lastTouchZoom=performance.now();
  touchZoom={anchor:zoomAnchor(midpoint(a,b)),span}; gestureZoom=null;
 },{passive:false});
 sheetZoomZone.addEventListener('touchmove',e=>{
  if(!touchZoom||e.touches.length!==2)return;
  e.preventDefault();lastTouchZoom=performance.now();
  const [a,b]=Array.from(e.touches),{anchor,span}=touchZoom;
  applyScoreZoom(anchor.scale*separation(a,b)/span,midpoint(a,b),anchor);
 },{passive:false});
 const endTouch=e=>{if(e.touches.length<2)touchZoom=null;};
 sheetZoomZone.addEventListener('touchend',endTouch,{passive:true});
 sheetZoomZone.addEventListener('touchcancel',()=>touchZoom=null,{passive:true});
 sheetZoomZone.addEventListener('wheel',e=>{
   if(!e.ctrlKey&&!e.metaKey)return;
   e.preventDefault();
   applyScoreZoom((vertical?pageScale:state.scale)*Math.exp(-Math.max(-160,Math.min(160,e.deltaY))*.003),zoomPoint(e.clientX,e.clientY));
 },{passive:false});
 sheetZoomZone.addEventListener('gesturestart',e=>{
  e.preventDefault();if(touchZoom||performance.now()-lastTouchZoom<180)return;
  gestureZoom=zoomAnchor(zoomPoint(e.clientX,e.clientY));
 },{passive:false});
 sheetZoomZone.addEventListener('gesturechange',e=>{
  e.preventDefault();if(!gestureZoom||touchZoom||!Number.isFinite(e.scale)||e.scale<=0)return;
  applyScoreZoom(gestureZoom.scale*e.scale,zoomPoint(e.clientX,e.clientY),gestureZoom);
 },{passive:false});
 sheetZoomZone.addEventListener('gestureend',e=>{e.preventDefault();gestureZoom=null;},{passive:false});
}

const scoreTapTargets=new Map();
for(const s of slots){if(!scoreTapTargets.has(s.m))scoreTapTargets.set(s.m,[]);scoreTapTargets.get(s.m).push(s);}
const scoreTapOrder=[...scoreTapTargets.values()].sort((a,b)=>a[0].x-b[0].x);
function tapToSlot(clientX,clientY){
 const rect=$('paper').getBoundingClientRect();
 const x=(clientX-rect.left)/state.scale,y=(clientY-rect.top)/state.scale;
 if(x<0||y<0||x>=rect.width/state.scale||y>=rect.height/state.scale)return null;
 const before=scoreTapOrder.findLast(a=>x>=a[0].x);
 const choices=before&&(x<before[0].x+before[0].w)?before:(!before?scoreTapOrder[0]:null);
 return chooseMeasureSlot(choices);
}
function chooseMeasureSlot(choices){
 if(!choices?.length)return null;
 const now=audibleClock(), cur=slots.findLast(s=>s.t<=now+.0001)||slots[0];
 if((scoreTapTargets.get(cur.m)?.length||0)>1){
  const repeat=choices.find(s=>s.turn===cur.turn);
  if(repeat)return repeat;
 }
 return choices.reduce((a,b)=>Math.abs(now-b.t)<Math.abs(now-a.t)?b:a);
}
if(compactZoom){
 let scoreTap=null;
 const zone=$('scroll');
 zone.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||state.menuDismissPointer===e.pointerId){scoreTap=null;return;}
  if(e.button!==0||e.target.closest('button')||!(vertical?verticalRoot:$('paper')).contains(e.target)){scoreTap=null;return;}
  scoreTap={id:e.pointerId,x:e.clientX,y:e.clientY,left:zone.scrollLeft,top:zone.scrollTop,at:performance.now()};
 },{passive:true});
 zone.addEventListener('pointermove',e=>{
  if(scoreTap?.id===e.pointerId&&Math.hypot(scoreTap.x-e.clientX,scoreTap.y-e.clientY)>9)scoreTap=null;
 },{passive:true});
 zone.addEventListener('pointercancel',()=>scoreTap=null,{passive:true});
 zone.addEventListener('touchstart',e=>{if(e.touches.length>1)scoreTap=null;},{passive:true});
 zone.addEventListener('gesturestart',()=>scoreTap=null,{passive:true});
 zone.addEventListener('pointerup',e=>{
  const tap=scoreTap;scoreTap=null;
  if(!tap||performance.now()<ignoreScoreTapUntil||tap.id!==e.pointerId||!(vertical?verticalRoot:$('paper')).contains(e.target))return;
  if(performance.now()-tap.at>500||Math.hypot(tap.x-e.clientX,tap.y-e.clientY)>9)return;
  if(Math.abs(zone.scrollLeft-tap.left)>4||Math.abs(zone.scrollTop-tap.top)>4)return;
  if(touchZoom||gestureZoom)return;
  const slot=vertical?pageSlotFromTap(e.clientX,e.clientY):tapToSlot(e.clientX,e.clientY);
  if(slot&&(Math.abs(clock()-slot.t)>.001||wantsPlayback()))jump(slot.t,wantsPlayback(),true);
 },{passive:true});
}

// Print-style part pages share the same audio transport as the horizontal score.
const verticalRoot=document.createElement('div');verticalRoot.className='vertical-sheets';verticalRoot.hidden=true;
const pageMark=document.createElement('span');pageMark.className='vertical-cursor';pageMark.setAttribute('aria-hidden','true');
const layoutStatus=document.createElement('span');layoutStatus.className='vertical-status';layoutStatus.setAttribute('role','status');layoutStatus.hidden=true;
$('scroll').append(verticalRoot,layoutStatus);
let vertical=null,verticalPagePack=null,verticalRequest=null,layoutGeneration=0,pageScale=1;
const pageGap=12;
const pageLoaders=new WeakMap();
const verticalPrefetch=new IntersectionObserver(entries=>{
 for(const e of entries)if(e.isIntersecting){
  verticalPrefetch.unobserve(e.target);pageLoaders.get(e.target)?.();
 }
},{root:$('scroll'),rootMargin:'750px 0px'});
if(compactZoom){
 const backTo=document.createElement('button');
 backTo.type='button';backTo.className='lab-back-to-cursor';backTo.textContent='再生位置へ';backTo.setAttribute('aria-label','再生位置へ');backTo.hidden=true;
 $('scroll').after(backTo);
 let offSince=null;
 updateReturnToPlayhead=(x,top=null,bottom=null,now=performance.now())=>{
  const z=sheetZoomZone;
  const off=x!==null&&state.playing&&manualViewport&&(
   x<z.scrollLeft-1||x>z.scrollLeft+z.clientWidth+1||
   top!==null&&(bottom<z.scrollTop||top>z.scrollTop+z.clientHeight));
  if(!off){offSince=null;backTo.hidden=true;return;}
  if(offSince===null)offSince=now;
  if(now-offSince>200)backTo.hidden=false;
 };
 backTo.onclick=()=>{
  realignActiveLayout();state.followAfter=0;viewportFollowing=true;
  updateReturnToPlayhead(null);sheetZoomZone.focus({preventScroll:true});
 };
}
function pageZoomRatio(){
 const width=sheetZoomZone.clientWidth;
 const gutters=Math.max(14,Math.min(44,Math.round(width*.09)));
 return Math.max(1,Math.min(950,width-gutters))/vertical.data.pages[0].w*pageScale;
}
function sizePages(){
 const ratio=pageZoomRatio();vertical.ratio=ratio;
 for(const [i,article] of vertical.articles.entries()){
  const page=vertical.data.pages[i];
  article.style.width=page.w*ratio+'px';article.style.height=page.h*ratio+'px';
 }
}
function verticalRow(slot){return vertical.data.bars[slot.m-vertical.firstMeasure];}
let rehearsalFlash=null;
function highlightRehearsalJump(slot){
 rehearsalFlash?.remove();
 const region=vertical?verticalRow(slot):[-1,slot.x,slot.x+slot.w,0,1];
 if(!region)return;
 const [p,l,r,t,b]=region,info=vertical?.data.pages[p];
 const layer=info?vertical.articles[p]:$('paper');
 const w=info?.w||embedded.partViews?.[visible()?.id]?.width||data.width,h=info?.h||1;
 const mark=document.createElement('span');mark.className='lab-rehearsal-flash';mark.setAttribute('aria-hidden','true');
 Object.assign(mark.style,{
  left:Math.max(0,l/w*100)+'%',width:Math.max(0,(Math.min(w,r)-l)/w*100)+'%',
  top:Math.max(0,t/h*100)+'%',height:Math.max(0,(Math.min(h,b)-t)/h*100)+'%',
 });
 layer.append(mark);rehearsalFlash=mark;
 setTimeout(()=>{mark.remove();if(rehearsalFlash===mark)rehearsalFlash=null;},1450);
}
function verticalCursor(t,slot,i){
 const row=verticalRow(slot);if(!row)return null;
 const [n,left,right,top,bottom]=row,article=vertical.articles[n],ratio=vertical.ratio;
 const p=Math.max(0,Math.min(1,(cursorPosition(t,slot,i)-slot.x)/slot.w));
 const x=(left+(right-left)*p)*ratio,y=top*ratio;
 if(pageMark.parentNode!==article)article.append(pageMark);
 pageMark.style.transform='translate3d('+x+'px,'+y+'px,0)';
 pageMark.style.height=(bottom-top)*ratio+'px';
 return {x:x+article.offsetLeft,y:y+article.offsetTop,bottom:bottom*ratio+article.offsetTop};
}
function seekPage(mark,force=false,turned=false){
 const zone=sheetZoomZone, left=zone.scrollLeft, top=zone.scrollTop;
 const px=Math.min(turned?52:28,zone.clientWidth*(turned?.14:.085)), py=Math.min(48,zone.clientHeight*.10);
 const right=left+zone.clientWidth-px, bottom=top+zone.clientHeight-py;
 let gx=left, gy=top;
 if(mark.x<left+px)gx=mark.x-px;
 if(mark.x>right)gx=mark.x-zone.clientWidth+px;
 if(force||mark.y<top+py)gy=mark.y-py;
 else if(mark.bottom>bottom){
  const maxY=mark.y-py, minY=mark.bottom-zone.clientHeight+py;
  gy=Math.min(maxY,minY);
 }
 gx=Math.max(0,Math.min(zone.scrollWidth-zone.clientWidth,gx));
 gy=Math.max(0,Math.min(zone.scrollHeight-zone.clientHeight,gy));
 if(force){moveScoreViewport(gx,gy);return;}
 const ease=(from,to)=>from+Math.sign(to-from)*Math.min(Math.abs(to-from),Math.max(1,Math.abs(to-from)*.20));
 if(Math.abs(gx-left)>=1||Math.abs(gy-top)>=1)moveScoreViewport(ease(left,gx),ease(top,gy));
}
function drawPageViewport(t,slot,i,force,turned){
 const mark=verticalCursor(t,slot,i);if(!mark)return;
 updateReturnToPlayhead(mark.x,mark.y,mark.bottom);
 if(state.playing){
  if(viewportCanFollow(mark.x,undefined,mark.y,mark.bottom)){
   if(state.loop)settleLoopViewport(mark);
   else seekPage(mark,turned&&snapPrintedRepeat(i),turned);
  }
 }else if(force&&!manualViewport&&state.tapViewport==null){
  if(state.loop)settleLoopViewport(mark,true);else seekPage(mark,true);
 }
}
function pageSlotFromTap(x,y){
 const page=vertical.articles.findIndex(e=>{const r=e.getBoundingClientRect();return y>=r.top&&y<=r.bottom&&x>=r.left&&x<=r.right;});
 if(page<0)return null;
 const r=vertical.articles[page].getBoundingClientRect(), k=vertical.ratio;
 const nx=(x-r.left)/k,ny=(y-r.top)/k;
 const bars=vertical.data.bars;
 const i=bars.findIndex(([n,l,rr,t,b])=>n===page&&nx>=l&&nx<=rr&&ny>=t&&ny<=b);
 return i>=0?chooseMeasureSlot(scoreTapTargets.get(i+vertical.firstMeasure)):null;
}
function zoomPage(scale,point,anchor){
 const next=Math.max(1,Math.min(3,scale));if(Math.abs(pageScale-next)<.001)return;
 userMoveViewport();state.followAfter=performance.now()+700;
 pageScale=next;sizePages();
 const el=anchor.article;
 if(el)moveScoreViewport(el.offsetLeft+vertical.ratio*anchor.x-point.x,el.offsetTop+vertical.ratio*anchor.y-point.y);
}
function pageZoomAnchor(p){
 const x=sheetZoomZone.scrollLeft+p.x,y=sheetZoomZone.scrollTop+p.y;
 const article=vertical.articles.find((e,i)=>i===vertical.articles.length-1||y<e.offsetTop+e.offsetHeight+pageGap);
 return {article,x:(x-article.offsetLeft)/vertical.ratio,y:(y-article.offsetTop)/vertical.ratio,scale:pageScale};
}
// Preserve the reading position when changing layout, independently of the playhead.
function readingMeasureAnchor(){
 if(layoutReadingAnchor)return layoutReadingAnchor;
 const z=sheetZoomZone,w=z.clientWidth,h=z.clientHeight;
 const x=z.scrollLeft+w*.5,y=z.scrollTop+h*.45;
 if(!vertical){
  const n=x/state.scale;
  const item=scoreTapOrder.findLast(a=>n>=a[0].x)||scoreTapOrder[0];
  const bar=item?.[0];if(!bar)return null;
  return {m:bar.m,f:Math.max(0,Math.min(1,(n-bar.x)/bar.w))};
 }
 const ratio=vertical.ratio,articles=vertical.articles;
 const distance=(v,l,r)=>Math.max(l-v,v-r,0);
 const page=articles.reduce((best,el,i)=>distance(y,el.offsetTop,el.offsetTop+el.offsetHeight)<best.d
  ?{n:i,d:distance(y,el.offsetTop,el.offsetTop+el.offsetHeight)}:best,{n:0,d:Infinity}).n;
 const article=articles[page],sx=(x-article.offsetLeft)/ratio,sy=(y-article.offsetTop)/ratio;
 let best=null;
 for(const [i,[n,l,r,t,b]] of vertical.data.bars.entries()){
  if(n!==page)continue;
  // First prefer the nearest stave, then the bar under the horizontal centre.
  const dy=distance(sy,t,b),dx=distance(sx,l,r);
  if(!best||dy<best.dy||dy===best.dy&&dx<best.dx)best={m:i+vertical.firstMeasure,f:Math.max(0,Math.min(1,(sx-l)/(r-l))),dy,dx};
 }
 return best;
}
function restoreReadingMeasure(anchor){
 if(!anchor){realignActiveLayout();return;}
 const z=sheetZoomZone;
 state.tapViewport=null;lastViewportMotion=performance.now();resetViewportFollow();layoutReadingAnchor=anchor;
 if(vertical){
  const row=vertical.data.bars[anchor.m-vertical.firstMeasure];
  if(!row){realignActiveLayout();return;}
  const [n,l,r,t,b]=row,el=vertical.articles[n],k=vertical.ratio;
  moveScoreViewport(el.offsetLeft+(l+(r-l)*anchor.f)*k-z.clientWidth*.5,
   el.offsetTop+(t+b)*.5*k-z.clientHeight*.45);
 }else{
  const bar=scoreTapTargets.get(anchor.m)?.[0];
  if(!bar){realignActiveLayout();return;}
  moveScoreViewport((bar.x+bar.w*anchor.f)*state.scale-z.clientWidth*.5,0);
 }
 paintLoopMarks();draw(audibleClock(),false);
}
function realignActiveLayout(){
 paintLoopMarks();
 const t=audibleClock(),i=Math.max(0,slots.findLastIndex(s=>s.t<=t+.0001));
 clearViewportHold();state.tapViewport=null;
 if(vertical){
  const m=verticalCursor(t,slots[i],i);if(m){if(state.loop)settleLoopViewport(m,true);else seekPage(m,true);}
 }else{
  const x=paintPlaybackCursor(t,slots[i],i);
  if(state.loop)settleLoopViewport({x},true);else moveScoreViewport(Math.max(0,x-followInset(sheetZoomZone)),0);
 }
}
function verifyPageProfile(info){
 if(!info||!Array.isArray(info.pages)||!Array.isArray(info.bars)||!info.pages.length||info.pages.length>80||info.bars.length!==data.measureCount)return false;
 return info.pages.every(p=>/^\.\/page-p[1-9]\d?-\d{2}\.svg$/.test(p.file)&&p.w>0&&p.h>0)&&
  info.bars.every(b=>b.length===5&&b.every(Number.isFinite)&&info.pages[b[0]]&&b[1]>=0&&b[2]>b[1]&&b[2]<=info.pages[b[0]].w+2&&b[3]>=0&&b[4]>b[3]&&b[4]<=info.pages[b[0]].h+1);
}
async function loadVerticalPack(cancel){
 for(let i=0;i<2;i++){
  const request=new AbortController(),stop=()=>request.abort();
  if(cancel.aborted)throw new DOMException('縦表示をキャンセル','AbortError');
  cancel.addEventListener('abort',stop,{once:true});
  const timeout=setTimeout(stop,5200);
  try{
   const response=await fetch(assetURL('./vertical.json'),{signal:request.signal,cache:i?'reload':'default'});
   if(!response.ok){
    const err=Error('縦譜データを取得できません');
    err.permanent=response.status>=400&&response.status<500&&![408,429].includes(response.status);
    throw err;
   }
   return await response.json();
  }catch(e){
   if(cancel.aborted||e.permanent||i===1)throw e;
  }finally{clearTimeout(timeout);cancel.removeEventListener('abort',stop);}
  await waitForAudioRetry(220,cancel);
 }
}
function measureNumber(n,x,y){
 const tag=document.createElement('span');
 tag.className='score-measure-number';tag.dataset.measure=String(n);tag.textContent=String(n);
 Object.assign(tag.style,{left:x+'%',top:y+'%'});
 return tag;
}
function showHorizontalNumbers(){
 const bars=embedded.engravedBars||scoreTapOrder.map(([s])=>s.x);
 const strip=document.createElement('div');
 strip.className='score-measure-numbers horizontal-measure-numbers';strip.setAttribute('aria-hidden','true');
 const width=embedded.partViews?.[visible()?.id]?.width||data.width;
 strip.replaceChildren(...bars.map((x,i)=>measureNumber(embedded.engravedBars?i+1:scoreTapOrder[i][0].m,x/width*100,0)));
 $('paper').append(strip);
}
function showVerticalNumbers(info,articles){
 const layers=articles.map(el=>{
  const layer=document.createElement('div');layer.className='score-measure-numbers vertical-measure-numbers';
  layer.setAttribute('aria-hidden','true');el.append(layer);return layer;
 });
 for(const [i,[n,l,_r,t]] of info.bars.entries()){
  const p=info.pages[n];
  layers[n].append(measureNumber(i+1,l/p.w*100,t/p.h*100));
 }
}
function createVerticalArticle(page,i){
 const el=document.createElement('article');el.className='score-style-page';
 const img=document.createElement('img');img.loading='lazy';img.decoding='async';img.draggable=false;
 img.alt=(i+1)+'ページ目の楽譜';
 const fallback=document.createElement('div');fallback.className='lab-sheet-retry';fallback.hidden=true;
 const label=document.createElement('span');label.textContent=(i+1)+'ページ目を読み込めませんでした。';
 const retry=document.createElement('button');retry.type='button';retry.textContent='再試行';
 fallback.append(label,retry);el.append(img,fallback);
 let tries=0, ownedURL=null;
 const showError=()=>{
  img.hidden=true;fallback.hidden=false;retry.disabled=false;
  label.textContent=(i+1)+'ページ目を読み込めませんでした。';
 };
 const refresh=async()=>{
  const attempt=tries++;
  try{
   const url=assetURL(page.file)+(attempt?'?retry='+attempt:'');
   const res=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(12000)});
   if(!res.ok)throw Error('Score page unavailable');
   const raw=await res.text();
   if(raw.length>6000000)throw Error('Score page too large');
   const changed=spacedPageSVG(raw,page);
   if(!el.isConnected)return;
   if(ownedURL)URL.revokeObjectURL(ownedURL);
   ownedURL=URL.createObjectURL(new Blob([changed],{type:'image/svg+xml'}));
   img.loading='eager';img.src=ownedURL;
  }catch{
   if(!el.isConnected)return;
   if(tries===1)refresh();else showError();
  }
 };
 retry.onclick=()=>{retry.disabled=true;label.textContent='読み込み中…';refresh();};
 img.onload=()=>{
  if(ownedURL){URL.revokeObjectURL(ownedURL);ownedURL=null;}
  if(document.activeElement===retry)sheetZoomZone.focus({preventScroll:true});
  fallback.hidden=true;img.hidden=false;
 };
 img.onerror=()=>{
  if(ownedURL){URL.revokeObjectURL(ownedURL);ownedURL=null;}
  if(!el.isConnected)return;
  if(tries===1)refresh();else showError();
 };
 pageLoaders.set(el,refresh);return el;
}
async function requestPlayerLayout(layout){
 const generation=++layoutGeneration;
 if(layout==='page')cancelRepeatScale();
 if(layout==='page'&&loopAutoZoom){state.scale=loopAutoZoom.base;loopAutoZoom=null;loopZoomMotion=null;shape(false);}
 if(layout!=='page'||!compactZoom||!visible()){
  if(verticalRequest){verticalRequest.cancel.abort();verticalRequest=null;}
  if(vertical){
   const anchor=manualViewport?readingMeasureAnchor():null;
   for(const article of vertical.articles)verticalPrefetch.unobserve(article);
   vertical=null;verticalRoot.hidden=true;verticalRoot.replaceChildren();$('paper').hidden=false;
   sheetZoomZone.classList.remove('vertical-mode');
   if(anchor)restoreReadingMeasure(anchor);else realignActiveLayout();
  }
  layoutStatus.hidden=true;return;
 }
 if(vertical)return;
 layoutStatus.hidden=false;layoutStatus.textContent='縦ページを読み込み中…';
 try{
  if(!verticalPagePack&&!verticalRequest){
   const cancel=new AbortController(),pending={cancel,promise:null};
   pending.promise=loadVerticalPack(cancel.signal).finally(()=>{if(verticalRequest===pending)verticalRequest=null;});
   verticalRequest=pending;
  }
  const pack=verticalPagePack||await verticalRequest.promise;if(generation!==layoutGeneration)return;
  const part=visible()?.id, original=pack.parts?.[part];
  if(!verifyPageProfile(original)||pack.rev!==rev)throw Error('Incompatible page layout');
  const info=spacedPageProfile(original);
  verticalPagePack=pack;
  const articles=info.pages.map(createVerticalArticle);
  const anchor=manualViewport?readingMeasureAnchor():null;
  vertical={data:info,articles,ratio:1,firstMeasure:1};
  showVerticalNumbers(info,articles);
  verticalRoot.replaceChildren(...articles);verticalRoot.hidden=false;$('paper').hidden=true;
  sheetZoomZone.classList.add('vertical-mode');sizePages();
  for(const article of articles)verticalPrefetch.observe(article);
  layoutStatus.hidden=true;
  if(anchor)restoreReadingMeasure(anchor);else realignActiveLayout();
 }catch(e){
  if(generation!==layoutGeneration)return;
  layoutStatus.hidden=false;layoutStatus.textContent='縦ページを開けませんでした。横表示のまま続けます。';
  window.parent.postMessage({type:'flat-view-layout-status',layout:'track'},location.origin);
 }
}
if(compactZoom&&visible()){
 let lastSize=null;
 new ResizeObserver(()=>{
  const size={w:sheetZoomZone.clientWidth,h:sheetZoomZone.clientHeight},prev=lastSize;
  lastSize=size;
  if(!prev||size.w===prev.w&&size.h===prev.h)return;
  if(!vertical){moveScoreViewport(null,null);return;}
  if(!manualViewport){sizePages();realignActiveLayout();return;}
  if(layoutReadingAnchor){sizePages();restoreReadingMeasure(layoutReadingAnchor);return;}
  const point=zoomPoint(),anchor=pageZoomAnchor({x:prev.w/2,y:prev.h/2});
  sizePages();
  moveScoreViewport(anchor.article.offsetLeft+anchor.x*vertical.ratio-point.x,
   anchor.article.offsetTop+anchor.y*vertical.ratio-point.y);
 }).observe(sheetZoomZone);
 window.addEventListener('message',event=>{
  if(event.origin!==location.origin||event.source!==window.parent||event.data?.type!=='flat-view-set-layout'||!['page','track'].includes(event.data.layout))return;
  requestPlayerLayout(event.data.layout);
 });
 if(playerConfig.get('layout')==='page')requestPlayerLayout('page');
}


let renderedLoopMarks=[], loopFootCache=null;
function activeLoopFootprint(){
 if(!renderedLoopMarks.length)return null;
 const zone=sheetZoomZone,k=(vertical?.ratio||state.scale)+':'+zone.clientWidth+':'+zone.clientHeight;
 if(loopFootCache?.key===k)return loopFootCache;
 const r=zone.getBoundingClientRect(),originX=r.left-zone.scrollLeft,originY=r.top-zone.scrollTop;
 const box={key:k,left:Infinity,right:-Infinity,top:Infinity,bottom:-Infinity};
 for(const layer of renderedLoopMarks)for(const shape of layer.children){
  const v=shape.getBoundingClientRect();if(!v.width||!v.height)continue;
  box.left=Math.min(box.left,v.left-originX);box.right=Math.max(box.right,v.right-originX);
  box.top=Math.min(box.top,v.top-originY);box.bottom=Math.max(box.bottom,v.bottom-originY);
 }
 return Number.isFinite(box.left)?(loopFootCache=box):null;
}
function settleLoopViewport(mark,force=false){
 const bounds=activeLoopFootprint(),zone=sheetZoomZone;
 if(!bounds){if(vertical)seekPage(mark,force);else followScoreCursor(mark.x);return;}
 const left=zone.scrollLeft,top=zone.scrollTop;
 function closest(origin,view,capacity,l,r,point,pointEnd){
  const fits=r-l<=view+.6;
  // Keep a fitting loop still. Give it gutter space only when moving anyway;
  // for a long loop, do not push a visible cursor toward the middle.
  const slack=Math.max(0,view-(r-l));
  const margin=fits?Math.min(returnPadding(view),slack/2):returnPadding(view);
  if(!fits){l=point;r=pointEnd;}
  let goal=origin;
  if(fits?l<origin-.5:l<origin+margin)goal=l-margin;
  else if(fits?r>origin+view+.5:r>origin+view-Math.min(15,view*.035))goal=fits?Math.min(l-margin,r-view+margin):r-view+Math.min(15,view*.035);
  return Math.max(0,Math.min(capacity-view,goal));
 }
 const x=closest(left,zone.clientWidth,zone.scrollWidth,bounds.left,bounds.right,mark.x,mark.x);
 const y=vertical?closest(top,zone.clientHeight,zone.scrollHeight,bounds.top,bounds.bottom,mark.y,mark.bottom):top;
 const ease=(a,b)=>a+Math.sign(b-a)*Math.min(Math.abs(b-a),Math.max(1,Math.min(45,Math.abs(b-a)*.16)));
 if(Math.abs(x-left)>=1||Math.abs(y-top)>=1)moveScoreViewport(force?x:ease(left,x),force?y:ease(top,y));
}
paintLoopMarks=()=>{
 for(const el of renderedLoopMarks)el.remove();
 renderedLoopMarks=[];loopFootCache=null;
 const filled=state.loop||!!loopDragRange;
 if(!compactZoom||!filled&&!(loopDraft.a||loopDraft.b))return;
 const a=loopDragRange?.[0]??Number($('loopStart').value),b=loopDragRange?.[1]??Math.max(a,Number($('loopEnd').value));
 const rows=new Map(),seen=new Set(), endBar=slots[b].m, startBar=slots[a].m;
 const markA=filled||loopDraft.a,markB=filled||loopDraft.b;
 const layers=new Map();
 for(let i=a;i<=b;i++){
  const s=slots[i];if(!filled&&!(markA&&i===a||markB&&i===b)||seen.has(s.m))continue;seen.add(s.m);
  const p=vertical?verticalRow(s):[-1,s.x,s.x+s.w,0,1];
  if(!p)continue;
  const [page,x,right,top,bottom]=p,key=page+'/'+top+'/'+bottom;
  if(!rows.has(key))rows.set(key,{page,top,bottom,bars:[]});
  rows.get(key).bars.push({x,right,m:s.m});
 }
 const attach=(group,row)=>{
  const p=row.page, isPage=p>=0, container=isPage?vertical.articles[p]:$('paper');
  if(!layers.has(p)){
   const layer=document.createElement('div');layer.className='lab-loop-marks';layer.setAttribute('aria-hidden','true');
   container.append(layer);layers.set(p,layer);renderedLoopMarks.push(layer);
  }
  const [w,h]=isPage?[vertical.data.pages[p].w,vertical.data.pages[p].h]:[embedded.partViews?.[visible()?.id]?.width||data.width,1];
  const mark=document.createElement('i');mark.className=filled?'lab-loop-range-mark':'lab-loop-range-mark lab-loop-draft';
  Object.assign(mark.style,{
   left:Math.max(0,group.x/w*100)+'%',top:Math.max(0,row.top/h*100)+'%',
   width:Math.max(0,Math.min(w,group.right)-group.x)/w*100+'%',
   height:Math.max(0,Math.min(h,row.bottom)-row.top)/h*100+'%'
  });
  for(const entry of group.bars){
   if(markA&&entry.m===startBar){
    const chip=document.createElement('span');chip.className='lab-loop-endpoint';
    chip.textContent=markB&&startBar===endBar?'A–B':'A';chip.style.left=Math.max(0,(entry.x-group.x)/(group.right-group.x)*100)+'%';mark.append(chip);
   }
   if(markB&&entry.m===endBar&&(!markA||endBar!==startBar)){
    const chip=document.createElement('span');chip.className='lab-loop-endpoint lab-loop-end';
    chip.textContent='B';chip.style.left=Math.min(100,(entry.right-group.x)/(group.right-group.x)*100)+'%';mark.append(chip);
   }
  }
  layers.get(p).append(mark);
 };
 for(const row of rows.values()){
  row.bars.sort((x,y)=>x.x-y.x);
  let region=null;
  for(const bar of row.bars){
   if(region&&bar.x>region.right+.75){attach(region,row);region=null;}
   if(!region)region={x:bar.x,right:bar.right,bars:[]};
   region.right=Math.max(region.right,bar.right);region.bars.push(bar);
  }
  if(region)attach(region,row);
 }
};
// A short tap still seeks; a moved finger past slop still uses native scrolling.
if(compactZoom){
 const zone=sheetZoomZone,HOLD=425,SLOP=9;
 let gesture=null,edgeFrame=0;
 const isScore=target=>(vertical?verticalRoot:$('paper')).contains(target)&&!target.closest?.('button');
 const at=(x,y)=>vertical?pageSlotFromTap(x,y):tapToSlot(x,y);
 function abortGesture(commit=false){
  if(!gesture)return;
  const g=gesture,range=loopDragRange;
  clearTimeout(g.timer);cancelAnimationFrame(edgeFrame);edgeFrame=0;gesture=null;
  loopDragRange=null;zone.classList.remove('loop-dragging');
  if(!g.active)return;
  ignoreScoreTapUntil=performance.now()+160;lastViewportMotion=performance.now();
  if(commit&&range){
   $('loopStart').value=String(range[0]);$('loopEnd').value=String(range[1]);
   loopDraft.a=loopDraft.b=true;saveLoopDraft();
   if(state.loop){
    const [start,end]=limits(),t=audibleClock();
    jump(start<=t&&t<end?t:start,wantsPlayback());
   }
   refreshLoopUI();
  }else paintLoopMarks();
 }
 function pointRange(g){
  const r=zone.getBoundingClientRect();
  const x=Math.max(r.left+1,Math.min(r.right-1,g.x)),y=Math.max(r.top+1,Math.min(r.bottom-1,g.y));
  const candidate=at(x,y);if(!candidate)return;
  const start=slots[g.index], choices=scoreTapTargets.get(candidate.m)||[candidate];
  const direction=Math.sign(candidate.m-start.m);
  const valid=choices.filter(s=>direction===0?s===start:direction*(s.t-start.t)>=0);
  if(!valid.length)return;
  const best=valid.find(s=>s.turn===start.turn)||valid.reduce((a,b)=>Math.abs(a.t-start.t)<=Math.abs(b.t-start.t)?a:b);
  const end=slots.indexOf(best),a=Math.min(g.index,end),b=Math.max(g.index,end);
  if(loopDragRange?.[0]===a&&loopDragRange?.[1]===b)return;
  loopDragRange=[a,b];paintLoopMarks();
 }
 function startEdge(){
  if(edgeFrame)return;
  const frame=()=>{
   edgeFrame=0;
   if(!gesture?.active)return;
   const g=gesture,r=zone.getBoundingClientRect(), edge=24;
   const step=(v,a,b)=>v<a+edge?-Math.min(12,(a+edge-v)*.25):v>b-edge?Math.min(12,(v-b+edge)*.25):0;
   const dx=step(g.x,r.left,r.right),dy=vertical?step(g.y,r.top,r.bottom):0;
   if(dx||dy){moveScoreViewport(zone.scrollLeft+dx,zone.scrollTop+dy);pointRange(g);}
   edgeFrame=requestAnimationFrame(frame);
  };
  edgeFrame=requestAnimationFrame(frame);
 }
 function begin(source,id,x,y,target){
  if(gesture||!isScore(target))return;
  const slot=at(x,y);if(!slot)return;
  const g=gesture={source,id,x,y,x0:x,y0:y,left:zone.scrollLeft,top:zone.scrollTop,index:slots.indexOf(slot),active:false,timer:0};
  g.timer=setTimeout(()=>{
   if(gesture!==g)return;
   if(Math.abs(zone.scrollLeft-g.left)>4||Math.abs(zone.scrollTop-g.top)>4||touchZoom||gestureZoom){abortGesture();return;}
   g.active=true;loopDragRange=[g.index,g.index];ignoreScoreTapUntil=performance.now()+650;
   userMoveViewport();zone.classList.add('loop-dragging');
   if(g.source==='pointer')try{zone.setPointerCapture(g.id);}catch{}
   paintLoopMarks();startEdge();
  },HOLD);
 }
 function move(source,id,x,y,e){
  const g=gesture;if(!g||g.source!==source||g.id!==id)return;
  if(!g.active){
   if(Math.hypot(x-g.x0,y-g.y0)>SLOP)abortGesture();
   return;
  }
  if(e.cancelable)e.preventDefault();
  g.x=x;g.y=y;pointRange(g);
 }
 function end(source,id,x,y,e){
  if(!gesture||gesture.source!==source||gesture.id!==id)return;
  if(gesture.active){
   if(e.cancelable)e.preventDefault();
   gesture.x=x;gesture.y=y;pointRange(gesture);
  }
  abortGesture(true);
 }
 zone.addEventListener('touchstart',e=>{
  if(e.touches.length!==1){abortGesture();return;}
  const t=e.changedTouches[0];if(t)begin('touch',t.identifier,t.clientX,t.clientY,e.target);
 },{passive:true});
 zone.addEventListener('touchmove',e=>{
  if(e.touches.length!==1){abortGesture();return;}
  const t=e.touches[0];move('touch',t.identifier,t.clientX,t.clientY,e);
 },{passive:false});
 zone.addEventListener('touchend',e=>{
  const t=[...e.changedTouches].find(t=>t.identifier===gesture?.id);if(t)end('touch',t.identifier,t.clientX,t.clientY,e);
 },{passive:false});
 zone.addEventListener('touchcancel',()=>abortGesture(),{passive:true});
 zone.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='touch'&&e.isPrimary&&e.button===0)begin('pointer',e.pointerId,e.clientX,e.clientY,e.target);
 });
 window.addEventListener('pointermove',e=>move('pointer',e.pointerId,e.clientX,e.clientY,e));
 window.addEventListener('pointerup',e=>end('pointer',e.pointerId,e.clientX,e.clientY,e));
 window.addEventListener('pointercancel',e=>{if(gesture?.source==='pointer'&&gesture.id===e.pointerId)abortGesture();});
 zone.addEventListener('contextmenu',e=>{if(isScore(e.target))e.preventDefault();});
 zone.addEventListener('gesturestart',()=>abortGesture(),{passive:true});
 window.addEventListener('blur',()=>abortGesture());
 window.addEventListener('keydown',e=>{if(e.key==='Escape'&&gesture)abortGesture();});
}


selectedParts=checkedParts();refreshFocusMix();showHorizontalNumbers();shape();requestAnimationFrame(tick);

window.addEventListener('message',event=>{
 if(event.origin!==location.origin||event.source!==window.parent||event.data?.type!=='flat-view-test5-dock')return;
 if(event.data.side==='left'||event.data.side==='right')document.body.dataset.dockSide=event.data.side;
});

}
