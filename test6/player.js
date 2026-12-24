import {spacedPageProfile, spacedPageSVG} from "./score-geometry.js?v=4";

export function mountPlayer(embedded, rev, assetURL) {
const $=id=>document.getElementById(id);
const data=embedded.manifest,slots=data.slots;
const numberBand=22;
const state={ctx:null,buffers:new Map(),gains:new Map(),sources:[],windows:[],loading:null,playing:false,base:0,when:0,token:0,loop:false,last:-1,scale:.78};
const controls={};
let rate=1, tempoWorker=null, tempoId=0;
const tempoJobs=new Map();
const stretched=new WeakMap();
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
 window.parent.postMessage({type:'flat-view-test6-loop-save',a:encode('loopStart',loopDraft.a),b:encode('loopEnd',loopDraft.b)},location.origin);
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
 const beats=data.practiceBeatMap||[], duration=window.end-window.at, end=window.media+duration*window.rate;
 for(let i=metroSeekIndex(window.media-.0000005);i<beats.length&&beats[i][0]<end-.0000005;i++){
  if(window.metro.has(i))continue;
  const [time,accent]=beats[i], at=window.at+Math.max(0,time-window.media)/window.rate;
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
 const [beats,normalSeconds]=pulse,seconds=normalSeconds/rate,from=ctx.currentTime+.075;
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
 window.parent.postMessage({type:'flat-view-test6-mark-position',m:slot.m,turn:slot.turn},location.origin);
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
 const rv=document.createElement('input');rv.type='range';rv.min=0;rv.max=100;rv.value=0;
 rv.setAttribute('aria-label',s.label+'のリバーブ');rv.oninput=mix;
 const title=document.createElement('div');title.className='base-stem-title';title.textContent=s.label;
 const faders=document.createElement('div');faders.className='base-faders';
 const makeFader=(text,slider)=>{const row=document.createElement('label');row.append(text,slider);return row;};
 btn.onclick=()=>{toggleStemSolo(s.id);for(const x of Object.values(controls))x.btn.setAttribute('aria-pressed',String(x.btn===btn&&soloSession?.id===s.id));};
 label.textContent='';label.append(c,'ミュート');
 label.title='ミュート';c.setAttribute('aria-label',s.label+'の音を出す');
 controls[s.id]={c,vol,btn,rv};c.onchange=()=>applyPartSelection();vol.oninput=mix;
 faders.append(btn,label,makeFader('音量',vol),makeFader('リバーブ',rv));
 box.append(title,faders);$('mixer').append(box);
}
function mix(){
 if(state.master)state.master.gain.setTargetAtTime(Number(masterVolume.value)/100,state.ctx.currentTime,.018);
 for(const [id,{c,vol,rv}] of Object.entries(controls)){
   const g=state.gains.get(id);
   if(g)g.gain.setTargetAtTime(c.checked?Number(vol.value)*partLevel/100:0,state.ctx.currentTime,.012);
   const send=state.reverbSends?.get(id);
   if(send)send.gain.setTargetAtTime(Number(rv.value)/100*.65,state.ctx.currentTime,.018);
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
  const cv=state.ctx.createConvolver(), samples=Math.floor(state.ctx.sampleRate*1.4);
  const impulse=state.ctx.createBuffer(2,samples,state.ctx.sampleRate);
  for(let ch=0;ch<2;ch++){
   const a=impulse.getChannelData(ch);let noise=483+ch*639;
   for(let i=0;i<samples;i++){noise=(1664525*noise+1013904223)>>>0;a[i]=(noise/2147483648-1)*(1-i/samples)**3.1;}
  }
  cv.buffer=impulse;cv.connect(state.master);state.reverbSends=new Map();
  for(const p of data.stems){const n=state.ctx.createGain(), send=state.ctx.createGain();n.gain.value=0;send.gain.value=0;n.connect(state.master);n.connect(send);send.connect(cv);state.gains.set(p.id,n);state.reverbSends.set(p.id,send);}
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
function readRawStem(i,p){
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
function tempoBuffer(raw,speed){
 if(speed===1)return Promise.resolve(raw);
 let versions=stretched.get(raw);
 if(!versions){versions=new Map();stretched.set(raw,versions);}
 if(versions.has(speed))return versions.get(speed);
 if(!tempoWorker){
  tempoWorker=new Worker(new URL('./tempo-worker.js',import.meta.url));
  tempoWorker.onmessage=({data:x})=>{
   const cb=tempoJobs.get(x.id);if(!cb)return;
   tempoJobs.delete(x.id);
   if(x.error)cb.reject(Error('速度変更の処理に失敗しました。'));
   else cb.resolve(x.channels);
  };
  tempoWorker.onerror=()=>{
   for(const cb of tempoJobs.values())cb.reject(Error('速度変更の処理に失敗しました。'));
   tempoJobs.clear();tempoWorker.terminate();tempoWorker=null;
  };
 }
 const id=++tempoId, channels=Array.from({length:raw.numberOfChannels},(_,i)=>raw.getChannelData(i).slice());
 const promise=new Promise((resolve,reject)=>{
  tempoJobs.set(id,{resolve,reject});
  tempoWorker.postMessage({id,channels,rate:speed,sr:raw.sampleRate},channels.map(x=>x.buffer));
 }).then(pcm=>{
  const out=state.ctx.createBuffer(pcm.length,pcm[0].length,raw.sampleRate);
  pcm.forEach((x,i)=>out.copyToChannel(x,i));return out;
 }).catch(e=>{versions.delete(speed);throw e;});
 versions.clear();versions.set(speed,promise);
 return promise;
}
async function readStem(i,p){
 const speed=rate;
 return tempoBuffer(await readRawStem(i,p),speed);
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
 const elapsed=Math.max(0,Math.min(audioAt,state.scheduledAt)-state.when)*rate;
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
 document.body.classList.add('show-cursor');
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
 const off=Math.max(0,(window.media-window.index*seg)/window.rate+when-window.at),duration=Math.min(window.end-when,buffer.duration-off);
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
 const window={index:indexFor(media),at,media,rate,end:at+(until-media)/rate,voices:new Set(),metro:new Map(),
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
   state.scheduledAt+=(p.end-media)/rate;state.scheduledMedia=p.after;
   trim(new Set([indexFor(clock()),p.i,indexFor(p.after)]));
  }
 }catch(e){
  if(token!==state.token)return;
  const t=clock();++state.token;stop();state.base=t;draw(t,true);$('status').textContent=e.message||'音源を開けません';
 }finally{if(state.pumping===token)state.pumping=null;}
}
async function start(offerCountIn=false){
 if(wantsPlayback())return;
 document.body.classList.add('show-cursor');
 const token=++state.token;const [a,b]=limits();
 if(state.loop&&(state.base<a||state.base>=b))state.base=a;
 if(state.base>=data.duration-.002){state.base=0;clearViewportHold();state.tapViewport=null;draw(0,true);}
 const p=plan(state.base);state.starting=true;$('status').textContent='音源を読み込み中…';
 try{
  const ctx=audioContext();await ctx.resume();if(token!==state.token)return;
  const loading=readSegment(p.i,token);state.loading=loading;
  const buffers=await loading;if(token!==state.token)return;
  state.loading=null;state.starting=false;
  state.when=offerCountIn&&countInOn?cueCountIn(ctx,state.base):ctx.currentTime+.075;state.scheduledAt=state.when+(p.end-state.base)/rate;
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

 if(state.tapViewport!=null&&state.tapViewport!==i)state.tapViewport=null;
 if(vertical)drawPageViewport(t,slot,i,force,turned);
 else{
  const x=paintPlaybackCursor(t,slot,i);
  updateReturnToPlayhead(x);
  if(state.playing){
   if(viewportCanFollow(x)){
    if(state.loop)settleLoopViewport({x});
     else if(x<area.scrollLeft+6||x>area.scrollLeft+area.clientWidth-15)moveScoreViewport(Math.max(0,x-area.clientWidth*.1));
   }
  }else if(force&&!manualViewport&&state.tapViewport==null){
   if(state.loop&&compactZoom)settleLoopViewport({x},true);
   else moveScoreViewport(Math.max(0,x-followInset(area)));
  }
 }
 updateFretboard(t,slot,i);
 if(i===state.last&&!force)return;
 state.last=i;
 $('position').value=String(i);
 refreshLabTransport(slot);refreshRehearsalNav(i);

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

// Flat-style baseline transport, without the experimental practice actions.
state.scale=innerWidth<=600?1.05:.94;
if(data.stems.some(s=>s.id===playerConfig.get('part'))) $('view').value=playerConfig.get('part');
const baselineControls=$('primary-controls');
const bar=document.createElement('div');
bar.className='base-bar';
const icons={
 home:'<path d="M5 5v10m10-10L7 10l8 5z"/>',
 play:'<path d="M6 4.5l10 5.5-10 5.5z" fill="currentColor"/>',
 pause:'<path d="M7 5v10m6-10v10" stroke-width="2.6"/>',
 arrow:'<path d="m5 8 5 5 5-5"/>',
 metro:'<path d="M8 3h4l4 13H4L8 3zM7 13h6m-3-4 5-4"/>',
 volume:'<path d="M3 8h3l4-3v10l-4-3H3zm10 0c2 1 2 3 0 4m2-6c3 2 3 6 0 8"/>',
 visual:'<rect x="3" y="4" width="14" height="12" rx="1"/><path d="M6 4v12m4-12v12m4-12v12M8 4v6m4-6v6"/>',
 more:'<path stroke-width="2.6" d="M4.5 10h.1m5.4 0h.1m5.4 0h.1"/>',
 printer:'<path d="M6 7V3h8v4m-9 8H3V8h14v7h-2m-9-3h8v5H6z"/>',
 screen:'<path d="M8 4H4v4m8-4h4v4m0 4v4h-4m-4 0H4v-4"/>',
 plus:'<circle cx="8" cy="8" r="4"/><path d="m11 11 5 5M6 8h4m-2-2v4"/>',
 minus:'<circle cx="8" cy="8" r="4"/><path d="m11 11 5 5M6 8h4"/>'
};
const glyph=(key)=>'<svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[key]+'</svg>';
function labelButton(b,name,key){b.title=name;b.setAttribute('aria-label',name);b.innerHTML=glyph(key);return b;}
function control(name,key){const b=document.createElement('button');b.type='button';b.className='base-control';return labelButton(b,name,key);}
const home=$('zero');home.className='base-control';labelButton(home,'最初に戻る','home');
const playback=$('play');playback.className='base-control base-play';labelButton(playback,'再生','play');
new MutationObserver(()=>{const playing=playback.dataset.playing==='true';labelButton(playback,playing?'一時停止':'再生',playing?'pause':'play');}).observe(playback,{attributeFilter:['data-playing']});
const speed=control('再生速度','arrow');speed.classList.add('base-speed-toggle');
const fretboard=control('楽器の表示','visual'), metro=control('メトロノーム','metro'), volume=control('音量','volume'), more=control('その他の操作','more');
const mixPanel=$('mix-card');mixPanel.classList.add('base-menu');mixPanel.id='base-volume';
mixPanel.querySelectorAll('#allOn,#allOff,.note,#allOn ~ strong').forEach(e=>e.hidden=true);
mixPanel.querySelector('strong').hidden=true;
const panel=(id)=>{const e=document.createElement('div');e.className='base-menu';e.id=id;return e;};
const menu=panel('base-more'), speedPanel=panel('base-speed'), metroPanel=panel('base-metro');
const popups=new Map([[menu,more],[mixPanel,volume],[speedPanel,speed],[metroPanel,metro]]);
let currentMenu=null;
function positionMenu(){
 if(!currentMenu)return;
 const button=popups.get(currentMenu),dock=baselineControls.getBoundingClientRect(),b=button.getBoundingClientRect();
 const center=(b.left+b.right)/2-dock.left;
 const w=currentMenu.offsetWidth, left=Math.max(8,Math.min(center-w/2,dock.width-w-8));
 currentMenu.style.left=left+'px';currentMenu.style.setProperty('--arrow',(center-left)+'px');
}
function showMenu(target){
 currentMenu=currentMenu===target?null:target;
 for(const [box,button] of popups){box.hidden=box!==currentMenu;button.setAttribute('aria-expanded',String(box===currentMenu));}
 positionMenu();
}
for(const [box,button] of popups){
 box.hidden=true;button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls',box.id);
 button.onclick=()=>showMenu(box);
}
new ResizeObserver(positionMenu).observe(baselineControls);
const menuButton=(box,label,key,action)=>{const b=document.createElement('button');b.type='button';b.innerHTML=glyph(key);b.append(label);b.onclick=action;box.append(b);return b;};
menuButton(menu,'印刷','printer',()=>{showMenu(null);window.print();});
menuButton(menu,'全画面表示','screen',()=>{
 showMenu(null);
 if(document.fullscreenElement) void document.exitFullscreen().catch(()=>{});
 else if(document.documentElement.requestFullscreen) void document.documentElement.requestFullscreen().catch(()=>{});
 else window.parent.postMessage({type:'flat-view-test6-fullscreen'},location.origin);
});
menuButton(menu,'拡大','plus',()=>applyScoreZoom((vertical?pageScale:state.scale)*1.18,zoomPoint()));
menuButton(menu,'縮小','minus',()=>applyScoreZoom((vertical?pageScale:state.scale)/1.18,zoomPoint()));
const speedValue=document.createElement('output');speedValue.textContent='1×';speedValue.setAttribute('aria-live','polite');
const slower=control('再生速度を下げる','minus'), faster=control('再生速度を上げる','plus');
function setRate(next){
 const t=audibleClock(),was=wantsPlayback();
 rate=Math.max(.2,Math.min(2,Math.round(next*10)/10));
 speedValue.textContent=rate+'×';
 slower.disabled=rate<=.2;faster.disabled=rate>=2;
 if(was) jump(t,true,true);
}
slower.onclick=()=>setRate(rate-.1);faster.onclick=()=>setRate(rate+.1);
speedPanel.append('再生速度：',slower,speedValue,faster);
const metroModes=[
 ['カウントイン',true,false],['メトロノーム オン',false,true],['メトロノーム オフ',false,false]
];
const metroButtons=metroModes.map(([label,count,on],i)=>menuButton(metroPanel,label,'metro',()=>{
 countInOn=count;toggleMetronome(on);metro.title=label;metro.dataset.active=String(count||on);
 metroButtons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));showMenu(null);
}));
metroButtons.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===2)));
document.addEventListener('pointerdown',e=>{if(currentMenu&&!baselineControls.contains(e.target))showMenu(null);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&currentMenu){const button=popups.get(currentMenu);showMenu(null);button.focus();}});
const unused=document.createElement('div');unused.hidden=true;
$('follow').checked=true;
for(const key of ['position','follow','view','seek','time','third','sections','loop','loopStart','loopEnd']) unused.append($(key));
bar.append(home,playback,speed,fretboard,metro,volume,more);
baselineControls.replaceChildren(bar,$('status'),mixerFailure,mixPanel,menu,speedPanel,metroPanel,unused);
const baselineStatus=$('status');
new MutationObserver(()=>baselineStatus.classList.toggle('loading-note',!/^(再生中|待機中)(?: · |$)/.test(baselineStatus.textContent))).observe(baselineStatus,{childList:true,characterData:true,subtree:true});
const instrument=document.createElement('section');instrument.className='base-instrument';instrument.hidden=true;
instrument.setAttribute('aria-label','ギターの指板');
const neckView=document.createElement('div');neckView.className='base-neck-view';
instrument.append(neckView);$('scroll').after(instrument);
let neckData=null, diagram=null, pendingNeck=null, lastFingers='';
const markFrets=new Set([3,5,7,9,12,15,17,19,21,24]);
function buildNeck(part,profile){
 const tuning=profile[0], frets=Math.max(24,...profile[1].flat().map(n=>n[3]));
 const wrap=document.createElement('div');wrap.className='base-neck';
 wrap.style.setProperty('--neck-columns',String(frets+1));
 const labels=document.createElement('div');labels.className='base-neck-labels';
 const board=document.createElement('div');board.className='base-neck-board';
 const numbers=document.createElement('div');numbers.className='base-neck-numbers';
 const cellMap=new Map();
 for(let fr=0;fr<=frets;fr++){
  const f=document.createElement('span');f.textContent=fr||'開放';numbers.append(f);
 }
 tuning.forEach((note,index)=>{
  const label=document.createElement('span');label.textContent=note;labels.append(label);
  for(let fr=0;fr<=frets;fr++){
   const cell=document.createElement('span');cell.className='base-neck-cell';
   if(fr===0)cell.classList.add('nut');
   if((fr===12||fr===24)?index===1||index===tuning.length-2:markFrets.has(fr)&&index===Math.floor(tuning.length/2))cell.classList.add('inlay');
   board.append(cell);cellMap.set((index+1)+':'+fr,cell);
  }
 });
 if(data.stems.length>1&&!visible()){
  const pick=document.createElement('select');pick.setAttribute('aria-label','指板に表示するパート');
  for(const s of data.stems)if(Object.hasOwn(neckData,s.label))pick.add(new Option(s.label,s.label));
  pick.value=part;pick.onchange=()=>{buildNeck(pick.value,neckData[pick.value]);draw(audibleClock(),false);};wrap.append(pick);
 }
 wrap.append(labels,board,numbers);neckView.replaceChildren(wrap);
 diagram={profile,cellMap,highlight:[]};lastFingers='';
}
function updateFretboard(t,slot,i){
 if(instrument.hidden||!diagram)return;
 const segments=data.cursorTempo?.[i],played=Math.max(0,t-slot.t);
 const phase=segments?interpolateTrack(segments,played):Math.min(1,played/Math.max(.00001,slot.until-slot.t));
 const notes=diagram.profile[1][slot.m-1]||[];
 const keys=state.playing?notes.filter(n=>n[0]-1e-5<=phase&&phase<n[1]-1e-5).map(n=>n[2]+':'+n[3]):[];
 const code=keys.join(',');
 if(code===lastFingers)return;
 lastFingers=code;diagram.highlight.forEach(x=>x.classList.remove('finger-on'));
 diagram.highlight=keys.map(k=>diagram.cellMap.get(k)).filter(Boolean);
 diagram.highlight.forEach(x=>x.classList.add('finger-on'));
}
fretboard.setAttribute('aria-pressed','false');
fretboard.onclick=async()=>{
 showMenu(null);
 instrument.hidden=!instrument.hidden;
 fretboard.setAttribute('aria-pressed',String(!instrument.hidden));
 if(instrument.hidden)return;
 if(diagram){draw(audibleClock(),false);return;}
 neckView.textContent='指板を読み込み中…';
 try{
  pendingNeck??=fetch('./neck/'+data.song+'-'+rev+'.json',{credentials:'omit',signal:AbortSignal.timeout(8000)})
   .then(x=>{if(!x.ok)throw Error();return x.json();});
  const [version,profiles]=await pendingNeck;
  if(instrument.hidden)return;
  if(version!==rev||!profiles||typeof profiles!=='object')throw Error();
  neckData=profiles;
  const part=visible()?.label||data.stems.find(s=>Object.hasOwn(neckData,s.label))?.label;
  if(!part||!Object.hasOwn(neckData,part)){
   neckView.textContent='このパートには弦・フレット情報がありません。';return;
  }
  buildNeck(part,neckData[part]);draw(audibleClock(),false);
 }catch{pendingNeck=null;neckView.textContent='この版の指板データを読み込めませんでした。';}
};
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
 if(now-cursorVisibleSince<120)return false;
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
  if(!slot)return;
  const i=slots.indexOf(slot), anchors=data.cursorAnchors?.[visible()?.id||'ensemble']?.[slot.m-1]||[];
  let nx;
  if(vertical){
   const [page,left,right]=verticalRow(slot)||[];
   const r=vertical.articles[page]?.getBoundingClientRect();
   if(r)nx=slot.x+slot.w*((e.clientX-r.left)/vertical.ratio-left)/Math.max(.001,right-left);
  }else nx=(e.clientX-$('paper').getBoundingClientRect().left)/state.scale;
  const point=anchors.filter(a=>a[0]<1).reduce((best,a)=>!best||Math.abs(a[1]-nx)<Math.abs(best[1]-nx)?a:best,null);
  const fraction=point?.[0]??0;
  const tempo=data.cursorTempo?.[i];
  const offset=tempo?.length?interpolateTrack(tempo.map(([seconds,phase])=>[phase,seconds]),fraction):fraction*(slot.until-slot.t);
  const target=Math.min(slot.until-.001,slot.t+Math.max(0,offset));
  jump(target,wantsPlayback(),true);
 },{passive:true});
}

// Print-style part pages share the same audio transport as the horizontal score.
const verticalRoot=document.createElement('div');verticalRoot.className='vertical-sheets';verticalRoot.hidden=true;
const pageMark=document.createElement('span');pageMark.className='vertical-cursor';pageMark.setAttribute('aria-hidden','true');
const layoutStatus=document.createElement('span');layoutStatus.className='vertical-status';layoutStatus.setAttribute('role','status');layoutStatus.hidden=true;
$('scroll').append(verticalRoot,layoutStatus);
let vertical=null,verticalPagePack=null,verticalRequest=null,layoutGeneration=0,pageScale=1;
let pagePreviewZoom=null,pagePreviewSuppressed=null;
const pageGap=12;
const pageLoaders=new WeakMap();
const verticalPrefetch=new IntersectionObserver(entries=>{
 for(const e of entries)if(e.isIntersecting){
  verticalPrefetch.unobserve(e.target);pageLoaders.get(e.target)?.();
 }
},{root:$('scroll'),rootMargin:'750px 0px'});
function pageZoomRatio(){
 const width=sheetZoomZone.clientWidth;
 const gutters=Math.max(14,Math.min(44,Math.round(width*.09)));
 return Math.max(1,Math.min(1280,width-gutters))/vertical.data.pages[0].w*pageScale;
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
// Vertical pages have their own bar geometry. Carry the horizontal note
// anchor across adjacent bars on the same printed staff instead of clamping
// it at the current barline. Row/page turns remain intentional jumps.
function forwardPageRow(slot,i,row){
 const next=slots[i+1];
 if(!next||next.m!==slot.m+1||next.x<=slot.x)return null;
 const r=verticalRow(next);
 if(!r||r[0]!==row[0]||r[1]<=row[1])return null;
 const h=Math.min(row[4]-row[3],r[4]-r[3]);
 const overlap=Math.min(row[4],r[4])-Math.max(row[3],r[3]);
 return h>0&&overlap>=h*.8&&Math.abs(r[3]-row[3])<=Math.max(4,h*.2)?{slot:next,row:r}:null;
}
function projectPageBar(scoreX,slot,i,row,forward=forwardPageRow(slot,i,row)){
 const [n,left,right,top,bottom]=row;
 const end=forward?forward.slot.x:slot.x+slot.w;
 const p=Math.max(0,Math.min(1,(scoreX-slot.x)/Math.max(.00001,end-slot.x)));
 const edge=forward?forward.row[1]:right;
 const blend=forward?Math.max(0,(p-.8)/.2):0;
 return {n,x:left+(edge-left)*p,top:top+(forward?forward.row[3]-top:0)*blend,
  bottom:bottom+(forward?forward.row[4]-bottom:0)*blend};
}
function pageCursorGeometry(t,slot,i){
 const row=verticalRow(slot);if(!row)return null;
 const scoreX=cursorPosition(t,slot,i),forward=forwardPageRow(slot,i,row);
 if(forward&&scoreX>=forward.slot.x)return projectPageBar(scoreX,forward.slot,i+1,forward.row);
 return projectPageBar(scoreX,slot,i,row,forward);
}
function verticalCursor(t,slot,i){
 const mark=pageCursorGeometry(t,slot,i);if(!mark)return null;
 const article=vertical.articles[mark.n],ratio=vertical.ratio;
 const x=mark.x*ratio,y=mark.top*ratio,bottom=mark.bottom*ratio;
 if(pageMark.parentNode!==article)article.append(pageMark);
 pageMark.style.transform='translate3d('+x+'px,'+y+'px,0)';
 pageMark.style.height=(bottom-y)+'px';
 return {x:x+article.offsetLeft,y:y+article.offsetTop,bottom:bottom+article.offsetTop};
}
// Cache printed systems per page layout. Coordinates are in original page units
// so changing zoom or viewport size does not invalidate the system map.
function pageLookahead(slot){
 if(!vertical.systemMap){
  const systems=[],byBar=[];
  for(const row of vertical.data.bars){
   let sys=systems[systems.length-1];
   const h=sys?Math.min(sys.first[4]-sys.first[3],row[4]-row[3]):0;
   const overlap=sys?Math.min(sys.first[4],row[4])-Math.max(sys.first[3],row[3]):0;
   const same=sys&&row[0]===sys.n&&h>0&&overlap>=h*.8&&Math.abs(row[3]-sys.first[3])<=Math.max(4,h*.2);
   if(!same){sys={n:row[0],first:row,top:row[3],bottom:row[4],index:systems.length};systems.push(sys);}
   else{sys.top=Math.min(sys.top,row[3]);sys.bottom=Math.max(sys.bottom,row[4]);}
   byBar.push(sys);
  }
  vertical.systemMap={systems,byBar};
 }
 const {systems,byBar}=vertical.systemMap;
 const current=byBar[slot.m-vertical.firstMeasure],next=current&&systems[current.index+1];
 if(!next||next.n<current.n||next.n===current.n&&next.top<=current.top)return null;
 const ratio=vertical.ratio,article=vertical.articles[current.n],following=vertical.articles[next.n];
 const top=article.offsetTop+current.top*ratio,nextBottom=following.offsetTop+next.bottom*ratio;
 return nextBottom>top?{top,nextBottom,system:current.index,crossPage:next.n>current.n,gap:(next.n-current.n)*pageGap}:null;
}
// Only a page crossing may temporarily change the reader's selected scale.
// Keep the current cursor in place while resizing; the normal follow logic
// then reveals the next system. Restore the manual scale on the next page.
function fitAcrossPages(lookahead,scale,base,height){
 if(!lookahead?.crossPage)return base;
 const span=lookahead.nextBottom-lookahead.top,gap=lookahead.gap;
 const margin=Math.min(12,height*.04);
 const fit=scale*Math.max(1,height-margin*2-gap)/Math.max(1,span-gap);
 return Math.max(.35,Math.min(base,fit));
}
function adjustPagePreviewZoom(t,slot,i,mark,lookahead){
 const system=lookahead?.system??null;
 if(pagePreviewSuppressed!==system)pagePreviewSuppressed=null;
 const base=pagePreviewZoom?.base??pageScale;
 const target=pagePreviewSuppressed!==null?base:fitAcrossPages(lookahead,pageScale,base,sheetZoomZone.clientHeight);
 if(!pagePreviewZoom&&target>=base-.003)return mark;
 pagePreviewZoom??={base};
 const delta=target-pageScale;
 const next=Math.abs(delta)<.003?target:pageScale+delta*.20;
 if(Math.abs(next-pageScale)>.0001){
  const x=mark.x-sheetZoomZone.scrollLeft,y=mark.y-sheetZoomZone.scrollTop;
  pageScale=next;sizePages();
  mark=verticalCursor(t,slot,i)||mark;
  moveScoreViewport(mark.x-x,mark.y-y);
 }
 if(Math.abs(pageScale-base)<.003&&Math.abs(target-base)<.003){
  pageScale=base;pagePreviewZoom=null;
 }
 return mark;
}
function seekPage(mark,force=false,turned=false,lookahead=null){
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
 // Show the following printed system while preserving the current system.
 // If both cannot fit at this zoom, put the current system near the top
 // and reveal as much of the next one as the available space allows.
 if(lookahead){
  const spare=zone.clientHeight-(lookahead.nextBottom-lookahead.top);
  const inset=Math.max(0,Math.min(py,spare/2));
  const reveal=Math.min(lookahead.top-inset,lookahead.nextBottom-zone.clientHeight+inset);
  gy=Math.min(lookahead.top,Math.max(gy,reveal));
 }
 gx=Math.max(0,Math.min(zone.scrollWidth-zone.clientWidth,gx));
 gy=Math.max(0,Math.min(zone.scrollHeight-zone.clientHeight,gy));
 if(force){moveScoreViewport(gx,gy);return;}
 const ease=(from,to)=>from+Math.sign(to-from)*Math.min(Math.abs(to-from),Math.max(1,Math.abs(to-from)*.20));
 if(Math.abs(gx-left)>=1||Math.abs(gy-top)>=1)moveScoreViewport(ease(left,gx),ease(top,gy));
}
function drawPageViewport(t,slot,i,force,turned){
 let mark=verticalCursor(t,slot,i);if(!mark)return;
 updateReturnToPlayhead(mark.x,mark.y,mark.bottom);
 if(state.playing){
  if(viewportCanFollow(mark.x,undefined,mark.y,mark.bottom)){
   if(state.loop)settleLoopViewport(mark);
   else{
    const lookahead=pageLookahead(slot);
    mark=adjustPagePreviewZoom(t,slot,i,mark,lookahead);
    seekPage(mark,turned&&snapPrintedRepeat(i),turned,pageLookahead(slot));
   }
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
 // A manual zoom immediately takes priority for this system.
 pagePreviewSuppressed=state.last>=0?pageLookahead(slots[state.last])?.system??null:null;
 pagePreviewZoom=null;
 const next=Math.max(.35,Math.min(3,scale));if(Math.abs(pageScale-next)<.001)return;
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
   const changed=raw;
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
   if(pagePreviewZoom)pageScale=pagePreviewZoom.base;
   pagePreviewZoom=null;pagePreviewSuppressed=null;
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
  const info=original;
  verticalPagePack=pack;
  const articles=info.pages.map(createVerticalArticle);
  const anchor=manualViewport?readingMeasureAnchor():null;
  vertical={data:info,articles,ratio:1,firstMeasure:1};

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
selectedParts=checkedParts();refreshFocusMix();shape();requestAnimationFrame(tick);

window.addEventListener('message',event=>{
 if(event.origin!==location.origin||event.source!==window.parent||event.data?.type!=='flat-view-test6-dock')return;
 if(event.data.side==='left'||event.data.side==='right')document.body.dataset.dockSide=event.data.side;
});

}
