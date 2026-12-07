(() => {
'use strict';
const audio='./vendor/meta-nylon/';
// The normalized FreePats Alto bank runs hotter than Meta. Keep its solo
// audition unchanged; apply headroom to tuned strings only in ensemble.
const ensembleAltoTrim=10**(-10.5/20);
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function lastAt(xs,t,key){
 let lo=0,hi=xs.length;
 while(lo<hi){const m=(lo+hi)>>1;if(xs[m][key]<=t)lo=m+1;else hi=m;}
 return Math.max(0,lo-1);
}
function rng(seed){
 let x=seed>>>0;
 return ()=>{x=(Math.imul(1664525,x)+1013904223)>>>0;return x/4294967296;};
}
function performance(library,model,settings,tuned=false,classic=null){
 const softAltoTracks=new Set(model.tracks.filter(t=>/^Alto Guitar TP[12]$/i.test(tuned?t.name.replace(/\s+/g,' '):t.name)).map(t=>t.index));
 const groups=[];
 const file=new library.midi.MidiFile(), handler=new library.midi.AlphaSynthMidiFileHandler(file);
 const gen=new library.midi.MidiFileGenerator(model,settings,handler);
 let notes=[];let context=null;
 const add=handler.addNote;
 handler.addNote=function(track,start,len,key,vel,ch){
  if(len>0)notes.push({track,tick:start+this.tickShift,len,key,vel,string:context?.note.metaTabString||0,trem:context?.trem||0,groupStart:context?.groupStart===start,stroke:context?.stroke??0,group:context?.group??null,tap:context?.note.metaBodyTap||null,brightStrum:!!context?.note.metaBrightStrum});
  return add.call(this,track,start,len,key,vel,ch);
 };
 const old=gen._generateNote;
 if(typeof old!=='function'||typeof gen._generateTremoloPicking!=='function')throw Error('Meta再生に対応するエンジンを確認できません。');
 gen._generateNote=function(note,...args){
  context={note,trem:0,groupStart:null};
  try{return old.call(this,note,...args);}finally{context=null;}
 };
 gen._generateTremoloPicking=function(note,start,noteDuration,key,vel,channel){
  const marks=note.metaTremolo||note.beat.tremoloPicking.marks;
  if(!marks)return;
  // Tremolo slashes split a quarter into 2^n strokes, even for half/whole notes.
  const track=note.beat.voice.bar.staff.track.index;
  const refined=tuned&&softAltoTracks.has(track);
  const unit=960/(2**marks)*noteDuration.beatDurationFactor*(refined?8/7:1);
  const last=start+noteDuration.untilTieOrSlideEnd;
  if(!(unit>0&&Number.isFinite(last)))return;
  context.trem=marks;context.groupStart=start;
  if(refined){
   context.group={track,voice:note.beat.voice.index,key,string:note.metaTabString||0,start:start+handler.tickShift,end:last+handler.tickShift};
   groups.push(context.group);
  }
  let n=0;
  for(let t=start;t<last-.01;t+=unit){
   context.stroke=n++;
   handler.addNote(track,t,Math.min(unit,last-t),key,vel,channel);
  }
 };
 gen.applyTranspositionPitches=true;gen.generate();
 const bars=gen.tickLookup.masterBars;
 const passes=new Map();
 const visit=bars.map(bar=>{
  const idx=bar.masterBar.index;
  const count=(passes.get(idx)||0)+1;passes.set(idx,count);
  return {tick:bar.start,idx,count};
 });
 // 「3回目から」 applies only to the 8–11 repeated section. Bar 12 is played once.
 notes=notes.filter(n=>{
  if(!n.tap)return true;
  const v=visit[lastAt(visit,n.tick,'tick')];
  return !(v.idx>=7&&v.idx<=10&&v.count<3);
 });
 const tempos=[{tick:0,bpm:120,sec:0}];
 for(const e of file.events)if(e instanceof library.midi.TempoChangeEvent&&Number.isFinite(e.beatsPerMinute)&&e.beatsPerMinute>0){
  const prev=tempos.at(-1);
  if(e.tick===prev.tick)prev.bpm=e.beatsPerMinute;
  else if(e.tick>prev.tick&&e.beatsPerMinute!==prev.bpm)tempos.push({tick:e.tick,bpm:e.beatsPerMinute,sec:prev.sec+(e.tick-prev.tick)*60/(prev.bpm*960)});
 }
 const secFor=tick=>{const p=tempos[lastAt(tempos,tick,'tick')];return p.sec+(tick-p.tick)*60/(p.bpm*960);};
 const tickFor=sec=>{const p=tempos[lastAt(tempos,sec,'sec')];return p.tick+(sec-p.sec)*p.bpm*960/60;};
 const strength=rng(523);
 const byStart=new Map(), byEnd=new Map();
 const groupKey=(g,t)=>[g.track,g.voice,Math.round(t)].join(':');
 function addGroup(map,key,value){if(!map.has(key))map.set(key,[]);map.get(key).push(value);}
 for(const g of groups){addGroup(byStart,groupKey(g,g.start),g);addGroup(byEnd,groupKey(g,g.end),g);}
 function move(a,b){
  if(a?.length!==1||b?.length!==1||a[0].key===b[0].key)return null;
  return a[0].string&&b[0].string&&a[0].string!==b[0].string?'string':'fret';
 }
 for(const g of groups){
  g.in=move(byEnd.get(groupKey(g,g.start)),byStart.get(groupKey(g,g.start)));
  g.out=move(byEnd.get(groupKey(g,g.end)),byStart.get(groupKey(g,g.end)));
 }
 // Only tremolo strokes get timing and gain variation. Preserve notated attack
 // at each new note and scale jitter down at fast tempos.
 notes.sort((a,b)=>a.tick-b.tick||a.track-b.track||a.key-b.key);
 for(const n of notes){
  const base=secFor(n.tick),dur=secFor(n.tick+n.len)-base;
  const spread=Math.min(.012,dur*.12);
  n.time=Math.max(0,base+(n.trem&&!n.groupStart?(strength()*2-1)*spread:0));
  if(n.group){
   const phase=n.stroke%4, last=n.tick+n.len>=n.group.end-.02;
   const nextMove=last?n.group.out:null;
   n.time=Math.max(0,base+Math.min(1,dur/.114)*(phase===0?0:[0,.006,-.004,.007][phase]));
   n.dur=dur;n.gain=.82*10**([0,-3.4,-1.1,-4.1][phase]/20)*(n.vel/85);
   n.filter=n.stroke?[6500,4700,5600,4900][phase]:(n.group.in?8200:0);
   n.attack=n.stroke ? .009+(.004*(n.stroke%2)) : n.group.in ? .014 : .003;
   n.linger=nextMove==='string'?.175:nextMove==='fret'?.045:last?.060:.095;
   n.release=n.linger+(nextMove==='fret'?.018:0);
  }else{
  n.dur=dur;n.gain=(n.vel/100)*(n.trem?10**((strength()*2-1)*2.8/20):1);
  }
 }
 if(tuned&&classic)notes=notes.filter(n=>softAltoTracks.has(n.track)).concat(classic.notes.filter(n=>!softAltoTracks.has(n.track)).map(n=>n.tap?{...n}:n));
 const tapCounts=new Map();
 for(const n of notes)if(n.tap){const tick=Math.round(n.tick);tapCounts.set(tick,(tapCounts.get(tick)||0)+1);}
 for(const n of notes)if(n.tap)n.tapTogether=tapCounts.get(Math.round(n.tick));
 notes.sort((a,b)=>a.time-b.time||a.track-b.track);
 const end=Math.max(secFor(bars.at(-1).end),notes.reduce((m,n)=>Math.max(m,n.time+n.dur),0));
 const ensembleGains=model.tracks.map(track=>{
  const name=track.name.replace(/\s+/g,' ').trim();
  const dB=/^(Bass Guitar|コントラバス(?:ギター)?)$/i.test(name)?5.5:/^Prime Guitar ?[12]?$/i.test(name)?2.5:0;
  return 10**(dB/20);
 });
 return {notes,secFor,tickFor,end,file,softAltoTracks,tuned,ensembleGains};
}
function makeTambourine(ctx){
 const sr=ctx.sampleRate, length=Math.ceil(sr*.21),b=ctx.createBuffer(1,length,sr),data=b.getChannelData(0),random=rng(320199);
 let prev=0;
 for(let i=0;i<length;i++){
  const t=i/sr,n=random()*2-1;
  const bursts=Math.exp(-t/.008)+.65*Math.exp(-Math.abs(t-.018)/.015)+.28*Math.exp(-Math.abs(t-.041)/.026);
  const ring=[2519,3217,4199,5145,6058].reduce((x,h,j)=>x+Math.sin(t*h*Math.PI*2+j)*Math.exp(-t/(.022+.003*j)),0);
  data[i]=(.072*(n-prev)*bursts+.017*ring)*Math.min(1,t/.0015)*(1-Math.max(0,(t-.18)/.03));
  prev=n;
 }
 return b;
}
class Player{
 constructor(onPosition,onState,onFinished){
  this.onPosition=onPosition;this.onState=onState;this.onFinished=onFinished;
  this.offset=0;this.playing=false;this.sources=new Set();
 }
 setScore(score,count){
  this.stop();this.score=score;
  if(this.ctx)this.setTracks(count);else this.count=count;
 }
 setTracks(count){
  for(const g of [...(this.gains||[]),...(this.altoFilters||[]),...(this.stringTrims||[]).filter(Boolean),...(this.strumNodes||[])])g.disconnect();
  this.altoFilters=[];this.strumNodes=[];
  this.gains=Array.from({length:count},(_,i)=>{
   const g=this.ctx.createGain();
   if(this.score?.softAltoTracks.has(i)&&!this.score.tuned){
    const eq=this.ctx.createBiquadFilter();
    eq.type='highshelf';eq.frequency.value=2800;eq.gain.value=-4.5;
    g.connect(eq);eq.connect(this.master);this.altoFilters.push(eq);
   }else g.connect(this.master);
   return g;
  });
  this.strumOutputs=this.gains.map(g=>{
   if(!this.score?.tuned)return null;
   const body=this.ctx.createBiquadFilter();body.type='peaking';
   body.frequency.value=340;body.Q.value=.85;body.gain.value=-1.6;
   const attack=this.ctx.createBiquadFilter();attack.type='highshelf';
   attack.frequency.value=2450;attack.gain.value=3;
   body.connect(attack);attack.connect(g);this.strumNodes.push(body,attack);
   return body;
  });
  this.stringTrims=this.gains.map((g,i)=>{
   if(!this.score?.tuned||!this.score.softAltoTracks.has(i))return null;
   const trim=this.ctx.createGain();trim.gain.value=this.ensemble?ensembleAltoTrim:1;
   trim.connect(g);return trim;
  });
 }
 async prepare(){
  if(!this.ctx){
   const Context=window.AudioContext||window.webkitAudioContext;if(!Context)throw Error('ブラウザの音声機能がありません。');
   this.ctx=new Context();
   this.master=this.ctx.createGain();
   const dynamics=this.ctx.createDynamicsCompressor();dynamics.threshold.value=-12;dynamics.ratio.value=8;dynamics.attack.value=.004;
   this.master.connect(dynamics);dynamics.connect(this.ctx.destination);
   this.setTracks(this.count??0);
  }
  // Called from the play gesture, before awaiting network data for iOS.
  const resumed=this.ctx.state==='running'?Promise.resolve():this.ctx.resume();
  if(!this.load){
   this.load=Promise.all([
    fetch(audio+'samples.json').then(r=>{if(!r.ok)throw Error('Metaの楽器マップを読めません。');return r.json();}),
    fetch(audio+'fingerstyle.mp3').then(r=>{if(!r.ok)throw Error('Metaの録音を読めません。');return r.arrayBuffer();}).then(b=>this.ctx.decodeAudioData(b))
   ]).then(([map,buffer])=>{
    if(!map.samples?.length||map.samples.some(s=>s[2]+s[3]>buffer.duration+.01))throw Error('録音の長さを確認できません。');
    this.samples=map.samples;this.buffer=buffer;this.pickCache=new Map();
   }).catch(err=>{this.load=null;throw err;});
  }
  if(this.score?.tuned&&!this.tunedLoad){
   const root='./vendor/tuned-nylon/';
   this.tunedLoad=Promise.all([
    fetch(root+'samples.json').then(r=>{if(!r.ok)throw Error('調整版の音源マップを読めません。');return r.json();}),
    fetch(root+'alto.mp3').then(r=>{if(!r.ok)throw Error('調整版の音源を読めません。');return r.arrayBuffer();}).then(b=>this.ctx.decodeAudioData(b))
   ]).then(([map,buf])=>{
    if(!map.samples?.length||map.samples.some(s=>s[2]+s[3]>buf.duration+.01))throw Error('調整版の音源の長さが一致しません。');
    this.tunedBank=map.samples;this.tunedBuffer=buf;
   }).catch(e=>{this.tunedLoad=null;throw e;});
  }
  const needsTaps=this.score?.notes.some(n=>n.tap&&n.tap!=='tambourine');
  if(needsTaps&&!this.tapLoad){
   this.tapLoad=fetch('./vendor/guitar-tap/tap02.wav')
    .then(r=>{if(!r.ok)throw Error('ギターの打音を読み込めません。');return r.arrayBuffer();})
    .then(b=>this.ctx.decodeAudioData(b))
    .then(buf=>{if(buf.duration<.1||buf.duration>.6)throw Error('打音の長さを確認できません。');this.tapBuffer=buf;})
    .catch(e=>{this.tapLoad=null;throw e;});
  }
  await Promise.all([resumed,this.load,this.score?.tuned?this.tunedLoad:null,needsTaps?this.tapLoad:null]);
 }
 mix(selected,ensemble){
  this.selected=selected;this.ensemble=ensemble;
  if(!this.ctx)return;
  const now=this.ctx.currentTime;
  for(const [i,g] of this.gains.entries()){
   const boost=ensemble&&this.score?.tuned?(this.score.ensembleGains[i]??1):1;
   g.gain.setTargetAtTime((ensemble?(!this.excluded?.has(i)):selected===i)?boost:0,now,.012);
  }
  for(const g of this.stringTrims)if(g)g.gain.setTargetAtTime(ensemble?ensembleAltoTrim:1,now,.012);
  this.master.gain.setTargetAtTime((ensemble?.70/Math.sqrt(this.gains.length||1):.70),now,.012);
 }
 choose(string,key){
  const k=string+':'+key;
  if(this.pickCache.has(k))return this.pickCache.get(k);
  let sample=null,cost=Infinity;
  for(const s of this.samples){
   const d=Math.abs(key-s[1]);
   // Prefer the right pitch, then the intended string; permit moderate resampling
   // on the intended string for alto/bass tuning and the contrabass low notes.
   const c=d+(string&&s[0]!==string?4:0);
   if(c<cost){sample=s;cost=c;}
  }
  this.pickCache.set(k,sample);return sample;
 }
 play(){
  if(this.playing||!this.buffer||!this.score)return;
  if(this.offset>=this.score.end)this.offset=0;
  this.zero=this.ctx.currentTime+.045-this.offset;
  const a=this.score.notes;
  let lo=0,hi=a.length;
  while(lo<hi){const m=(lo+hi)>>1;if(a[m].time<this.offset-.002)lo=m+1;else hi=m;}
  this.next=lo;this.playing=true;this.onState(true);
  this.step();
  this.timer=setInterval(()=>this.step(),28);
 }
 tickPosition(){return this.score?.tickFor(this.elapsed())??0;}
 elapsed(){return this.playing?Math.max(this.offset,this.ctx.currentTime-this.zero):this.offset;}
 seek(tick){
  if(!this.score)return;
  const active=this.playing;this.pause();this.offset=clamp(this.score.secFor(tick),0,this.score.end);
  if(active)this.play();
 }
 pause(){
  if(this.playing){this.offset=this.elapsed();this.playing=false;this.onState(false);}
  clearInterval(this.timer);
  if(this.ctx){
   const now=this.ctx.currentTime;
   for(const {src,gain,start} of this.sources)try{
    if(start>now)src.stop(now);
    else if(this.score?.tuned){src.stop(now+.02);}
    else {gain.gain.cancelScheduledValues(now);gain.gain.setTargetAtTime(0,now,.007);src.stop(now+.025);}
   }catch{}
  }
  this.sources.clear();
 }
 stop(){this.pause();this.offset=0;}
 step(){
  if(!this.playing)return;
  const now=this.ctx.currentTime, live=this.elapsed();
  if(live>=this.score.end+(this.score.tuned?.22:.10)){this.stop();this.onFinished();return;}
  while(this.next<this.score.notes.length){
   const x=this.score.notes[this.next],t=this.zero+x.time;
   if(t>now+.13)break;
   this.next++;
   if(t<now-.13)continue;
   if(x.tap){
    const g=this.gains[x.track];if(!g)continue;
    const src=this.ctx.createBufferSource(),gain=this.ctx.createGain(),start=Math.max(now+.003,t);
    src.buffer=x.tap==='tambourine'?(this.tambourineBuffer??=makeTambourine(this.ctx)):this.tapBuffer;
    gain.gain.value=x.gain*(x.tap==='top'?.82:.74)/(this.ensemble?Math.max(1,x.tapTogether??1)**.65:1);
    src.connect(gain);gain.connect(g);
    const ref={src,gain,start};this.sources.add(ref);
    src.onended=()=>{this.sources.delete(ref);src.disconnect();gain.disconnect();};
    src.start(start);continue;
   }
   const bright=this.score.tuned&&x.brightStrum;
   const tuned=this.score.tuned&&this.score.softAltoTracks.has(x.track)&&!bright;
   const s=tuned?this.tunedBank.reduce((a,b)=>Math.abs(b[1]-x.key)<Math.abs(a[1]-x.key)?b:a):this.choose(x.string,x.key);
   const g=bright?this.strumOutputs[x.track]:this.stringTrims[x.track]??this.gains[x.track];
   if(!s||!g)continue;
   const start=Math.max(now+.003,t), ratio=2**((x.key-s[1])/12);
   const length=Math.min(s[3]/ratio, Math.max(.017,x.dur+(x.linger??(x.trem?.015:.055))));
   const src=this.ctx.createBufferSource(), gain=this.ctx.createGain();
   src.buffer=tuned?this.tunedBuffer:this.buffer;src.playbackRate.value=ratio;
   let lp=null;
   if(x.filter){lp=this.ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=x.filter;lp.Q.value=-3.01;src.connect(lp);lp.connect(gain);}
   else src.connect(gain);
   gain.connect(g);
   const v=x.gain*(tuned?1.8:1);
   const tail=Math.min(length*.55,(x.release??(x.trem?.015:.055)));
   const attack=x.attack??(this.score.softAltoTracks.has(x.track)?(x.trem && !x.groupStart ? .009 : .005):.002);
   const fadeIn=Math.min(attack,length*.25);
   if(tuned&&x.group){
    const curve=(fall)=>Float32Array.from({length:24},(_,i)=>v*(fall?Math.cos(i/23*Math.PI/2):Math.sin(i/23*Math.PI/2))**2);
    gain.gain.setValueCurveAtTime(curve(false),start,fadeIn);
    gain.gain.setValueCurveAtTime(curve(true),start+length-tail,tail);
   }else{
    gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(v,start+fadeIn);
    gain.gain.setValueAtTime(v,start+length-tail);gain.gain.linearRampToValueAtTime(0,start+length);
   }
   const ref={src,gain,start};this.sources.add(ref);
   src.onended=()=>{this.sources.delete(ref);src.disconnect();lp?.disconnect();gain.disconnect();};
   src.start(start,s[2],length*ratio);
  }
  this.onPosition(this.score.tickFor(live));
 }
}
window.MetaSampler={performance,Player};
})();
