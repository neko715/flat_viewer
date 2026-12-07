(function(root){
'use strict';
const chroma={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const pitch=(step,octave,alter=0)=>(octave+1)*12+chroma[step]+alter;
const ident=(start,len,str,fret)=>[Math.round(start*100),Math.round(len*100),str,fret].join(':');
function bindTrack(track,bars,isDonpan=false){
 if(track.staves.length!==1||track.staves[0].bars.length!==bars.length)throw Error('譜面と再生データの段・小節数が一致しません。');
 const staff=track.staves[0], groups=new Map();
 let total=0,min=127,max=0,tabChecked=0;
 for(let i=0;i<bars.length;i++){
  const bar=bars[i], strokeSlots=new Set();
  if(isDonpan){
   // The bundled export has no explicit strum markings. Treat a notated
   // block of at least 3 distinct strings as a stroke, not octave dyads
   // or arbitrary simultaneous notes in different parts.
   const chords=new Map();
   for(const q of bar.notes){
    if(!chords.has(q.slot))chords.set(q.slot,[]);
    chords.get(q.slot).push(q);
   }
   for(const [slot,ns] of chords){
    const strings=new Set(ns.map(q=>q.string));
    if(ns.length>=3&&strings.size===ns.length&&ns.every(q=>!q.rest&&q.head!=='x'&&!q.trem&&q.string>0&&q.fret!==''&&q.ties.length===0))strokeSlots.add(slot);
   }
  }
  const list=staff.bars[i].voices.flatMap(v=>v.beats.flatMap(b=>b.notes.map(n=>({b,n,base:n.calculateRealValue(false,false),used:false}))));
  for(const q of bar.notes.filter(q=>!q.rest)){
   const wr=pitch(q.step,q.octave,q.alter), actual=wr+bar.transpose;
   if(!Number.isInteger(actual)||actual<0||actual>127)throw Error(track.name+' '+bar.number+'小節: 対応外の音高です。');
   const hasTab=q.string>0&&q.fret!=='';
   if(hasTab&&(!Number.isInteger(Number(q.fret))||Number(q.fret)<0))throw Error(track.name+' '+bar.number+'小節: フレット番号が不正です。');
   if(hasTab&&bar.tuning.length){
    const stringLine=(bar.staffLines||bar.tuning[0].line)+1-q.string;
    const line=bar.tuning.find(t=>t.line===stringLine);
    if(!line)throw Error(track.name+' '+bar.number+'小節: TABの弦がチューニングにありません。');
    const tabKey=pitch(line.step,line.octave,line.alter)+Number(q.fret)+bar.capo;
    const mode=(tabKey===wr?1:0)|(tabKey===actual?2:0);
    let group=groups.get(bar.tuning);
    if(!group){group={modes:3};groups.set(bar.tuning,group);}
    group.modes &=mode;
    if(!group.modes)throw Error(track.name+' '+bar.number+'小節: 五線譜とTABの音高が一致しません。');
    tabChecked++;
   }
   const k=ident(q.at*960,q.duration*960,hasTab?q.string:0,hasTab?Number(q.fret):0);
   const hit=list.find(({b,n,base,used})=>{
    if(used)return false;
    const timed=ident(b.displayStart,b.displayDuration,hasTab?(staff.tuning.length||6)+1-n.string:0,hasTab?n.fret:0)===k;
    return timed&&(hasTab||base===wr||base===actual);
   });
   if(!hit)throw Error(track.name+' '+bar.number+'小節: 元の音符または音価と一致しません。');
   hit.used=true;
   const model=hit.n, original=model.calculateRealValue.bind(model), delta=actual-hit.base;
   model.metaTabString=hasTab?q.string:0;model.metaTremolo=q.trem||0;model.metaBrightStrum=strokeSlots.has(q.slot);
   // In Donpan the x heads are hits or muted strokes, except the expressly
   // pitched/arbitrary-pitch string tremolo slide in bars 61–66.
   if(isDonpan&&q.head==='x'&&!q.trem){
    const name=track.name.replace(/\s+/g,' ').trim();
    const alto2=/^Alto Guitar TP2$/i.test(name);
    if(alto2&&i>=7&&i<=11)model.metaBodyTap=q.octave>=4?'top':'bridge';
    else if(alto2&&i>=26&&i<=34)model.metaBodyTap='back';
    else if(/^Alto Guitar TP[12]$/i.test(name)&&((i>=50&&i<=57)||i===87))model.metaBodyTap='top';
    else model.metaBodyTap='bridge';
   }
   // Use one canonical XML-derived key. Keep alphaTab's relative harmonic offsets.
   model.calculateRealValue=(sounding,harmonic)=>original(false,harmonic)+(sounding?delta:0);
   total++; min=Math.min(min,actual); max=Math.max(max,actual);
  }
  if(list.some(x=>!x.used))throw Error(track.name+' '+bar.number+'小節: 再生側に余分な音符があります。');
 }
 // GM program 24, bank 0 on all tracks; the synthesizer shares one sample bank.
 track.playbackInfo.program=24;
 track.playbackInfo.bank=0;
 return {total,tabChecked,min,max};
}
root.ScorePitches={bindTrack,pitch};
})(typeof window==='undefined'?globalThis:window);
