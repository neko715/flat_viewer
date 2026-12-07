(function(root){
'use strict';
const child=(n,tag)=>[...(n?.childNodes??[])].filter(x=>x.nodeType===1&&(tag===undefined||x.localName===tag));
const at=(node,path)=>path.split('/').reduce((p,k)=>child(p,k)[0],node);
const val=(node,path,d='')=>at(node,path)?.textContent.trim()??d;
const pc={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const num=(n,p,d=0)=>+val(n,p,d);
const pitch=n=>12*(num(n,'octave')+1)+pc[val(n,'step')]+num(n,'alter');
function scan(doc){
 return child(doc.documentElement,'part').map(p=>{
  let div=1,tx=0;
  return child(p,'measure').map((m,i)=>{
   let time=0,prev=0,ev=[];
   for(const x of child(m)){
    if(x.localName==='attributes'){
     div=num(x,'divisions',div);const tr=at(x,'transpose');
     if(tr)tx=num(tr,'chromatic')+num(tr,'octave-change')*12;
    }
    if(x.localName==='backup'||x.localName==='forward')time+=num(x,'duration')*960/div*(x.localName==='backup'?-1:1);
    if(x.localName!=='note')continue;
    const len=num(x,'duration')*960/div,chord=!!at(x,'chord'),tick=chord?prev:time;
    if(!chord){prev=time;time+=len;}
    const pp=at(x,'pitch'),unpitched=!!at(x,'unpitched');
    if(!pp&&!unpitched)continue;
    ev.push({tick,len,key:pp?pitch(pp):null,actual:pp?pitch(pp)+tx:null,string:num(x,'notations/technical/string'),fret:num(x,'notations/technical/fret',-1),voice:num(x,'voice',1),grace:!!at(x,'grace'),tap:val(x,'notehead')==='x',tie:child(x,'tie').map(n=>n.getAttribute('type')),trem:num(x,'notations/ornaments/tremolo'),unpitched});
   }
   return {number:m.getAttribute('number')||String(i+1),events:ev};
  });
 });
}
function bind(track,part){
 const rep={total:0,matched:0,offTime:0,unmapped:0,extra:0,repairBars:[]};
 const percussive=/タンバリン|tambourine/i.test(track.name);
 for(let i=0;i<part.length;i++){
  const events=part[i].events;const oldDrift=rep.offTime+rep.unmapped+rep.extra;
  const st=track.staves[0],bar=st?.bars[i];
  if(!bar){rep.unmapped+=events.length;rep.total+=events.length;continue;}
  const all=bar.voices.flatMap(v=>v.beats.flatMap(b=>b.notes.map(n=>({b,n,voice:v.index+1,base:n.calculateRealValue(false,false),instead:n.calculateRealValue(true,false),str:n.isStringed?(st.tuning.length||6)+1-n.string:0,grace:b.graceType!==0}))));
  const exact=[];
  function cost(e,q){
   if(e.grace!==q.grace)return 1e7;
   const t=Math.abs(q.b.displayStart-e.tick);
   const stringOK=e.string>0&&e.string===q.str&&e.fret===q.n.fret;
   const pitchOK=e.key===q.base||e.actual===q.instead||e.actual===q.base;
   if(!stringOK&&!pitchOK&&!e.unpitched)return 1e7;
   return (q.voice===e.voice?0:2e4)+(!stringOK&&e.string?4e3:0)+t+(!e.grace?Math.min(600,.15*Math.abs(q.b.displayDuration-e.len)):0)+(!pitchOK&&!e.unpitched?40:0);
  }
  for(const e of events){
   rep.total++;
   const candidates=all.filter(q=>!q.used).map(q=>({q,c:cost(e,q)})).sort((a,b)=>a.c-b.c);
   const best=candidates[0];
   if(!best||best.c>=1e7){rep.unmapped++;continue;}
   const q=best.q;
   q.used=true;rep.matched++;
   if(!e.grace&&Math.abs(q.b.displayStart-e.tick)>2)rep.offTime++;
   exact.push([e,q]);
  }
  rep.extra+=all.filter(q=>!q.used).length;
  if(rep.offTime+rep.unmapped+rep.extra!==oldDrift)rep.repairBars.push(i);
  for(const [e,q] of exact){
   const n=q.n;
   if(!e.unpitched&&Number.isInteger(e.actual)){
    const orig=n.calculateRealValue.bind(n),delta=e.actual-q.base;
    n.calculateRealValue=(sounding,harmonic)=>orig(false,harmonic)+(sounding?delta:0);
   }
   n.metaTabString=e.string;n.metaTremolo=e.trem;
   if(e.unpitched&&percussive)n.metaBodyTap='tambourine';
   else if(e.tap&&!e.trem)n.metaBodyTap='top';
  }
 }
 return rep;
}
function patchPlayback(perf,lookup,rows,reports){
 const patches=new Map(), inject=[];
 for(const [track,rep] of reports.entries()){
  for(const i of rep.repairBars){
   const source=rows[track][i]?.events;
   if(!source?.length||source.some(e=>e.grace||e.tie.length||e.actual===null||!e.len||e.trem))continue;
   for(const entry of lookup.masterBars.filter(b=>b.masterBar.index===i)){
    const a=patches.get(track)||[];
    a.push([entry.start,entry.end]);patches.set(track,a);
    for(const e of source){
     const tick=entry.start+e.tick;if(tick>=entry.end)continue;
     const time=perf.secFor(tick),len=Math.min(e.len,entry.end-tick);
     inject.push({track,tick,len,key:e.actual,string:e.string,vel:78,gain:.78,time,dur:perf.secFor(tick+len)-time,tap:e.tap?'top':null});
    }
   }
  }
 }
 if(!inject.length)return 0;
 perf.notes=perf.notes.filter(n=>!patches.get(n.track)?.some(([a,b])=>n.tick>=a&&n.tick<b)).concat(inject).sort((a,b)=>a.time-b.time||a.track-b.track);
 return inject.length;
}
const api={scan,bind,patchPlayback};
if(typeof module!=='undefined')module.exports=api;else root.CatalogScore=api;
})(globalThis);
