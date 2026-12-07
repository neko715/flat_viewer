(() => {
'use strict';
const get=id=>document.getElementById(id), paper=get('paper'), width=get('width'), jumpMenu=get('bar'), audioStatus=get('audio-status');
const params=new URLSearchParams(location.search);
const library=window.alphaTab, NOT_PLAYING='M7 4.8c0-.8.9-1.3 1.6-.9l12 7.2a1 1 0 0 1 0 1.8l-12 7.2c-.7.4-1.6-.1-1.6-.9Z', PLAYING='M7 4h4v16H7zM14 4h4v16h-4z';
let native=null,nativeCue=null,useNative=false, visibleTracks=[],rows, allRows, glyphs, score, midi, timeline, output, synth, scoreName, stats, request=0, musicReady=false, selected=null, active=null, lastWidth=0, want=false, pendingBar=null, stamp=0;
const presets={tuned:{name:'アルト余韻調整版'},meta:{name:'Meta Nylon Guitar'},nylon:{name:'録音ナイロン弦',url:'./vendor/soundfont/freepats-nylon-gm24.sf2'},gm:{name:'旧音源・SONiVOX',url:'./vendor/soundfont/sonivox.sf2'}};
const banks=new Map();let preferredSampler='tuned',customFont=null, fontName=presets.tuned.name, fault='', metaPerf=null, meta=null, metaRequest=0;
function useMeta(){return !!metaPerf&&!customFont&&['meta','tuned'].includes(get('built-in').value);}
function samplePerf(){return get('built-in').value==='tuned'?metaPerf?.tuned:metaPerf?.classic;}
function fontCoversScore(){return customFont||get('built-in').value!=='nylon'||!stats?.some(p=>p.min<24||p.max>96);}
function say(t){if(audioStatus.textContent!==t)audioStatus.textContent=t;}
function fontDefault(){
 const id=get('built-in').value, preset=presets[id];
 if(!banks.has(id))banks.set(id,fetch(preset.url).then(r=>{if(!r.ok)throw Error('内蔵音源を開けません。');return r.arrayBuffer();}).then(b=>new Uint8Array(b)).catch(e=>{banks.delete(id);throw e;}));
 return banks.get(id);
}
function nativeMark(label,scroll){
 const index=rows?.findIndex(x=>x.number===label);
 const box=index>=0?native?.boundsLookup?.findMasterBarByIndex(index)?.visualBounds:null;
 nativeCue?.remove();nativeCue=null;
 if(!box)return;
 const cue=document.createElement('div');cue.className='native-cue';cue.setAttribute('aria-hidden','true');
 cue.style.cssText='left:'+box.x+'px;top:'+box.y+'px;width:'+box.w+'px;height:'+box.h+'px';
 paper.firstElementChild?.append(cue);nativeCue=cue;
 if(scroll){
  const outer=paper.getBoundingClientRect(),hit=cue.getBoundingClientRect();
  if(hit.top<outer.top+10||hit.bottom>outer.bottom-10||label===selected)paper.scrollTop+=hit.top-outer.top-12;
  if(hit.left<outer.left+10||hit.right>outer.right-10)paper.scrollLeft+=hit.left-outer.left-12;
 }
}
function markBar(value,scroll=false){
 const last=active;active=value;
 if(useNative){nativeMark(value,scroll);return;}
 if(last!=null)paper.querySelector('[id="m-'+CSS.escape(last)+'"] [data-bar-marker]')?.setAttribute('fill','transparent');
 if(value==null)return;
 const rect=paper.querySelector('[id="m-'+CSS.escape(value)+'"] [data-bar-marker]');
 if(rect){rect.setAttribute('fill','#dfeaff');if(scroll){
    const a=rect.getBoundingClientRect(), b=paper.getBoundingClientRect();
    if(a.top<b.top+10||a.bottom>b.bottom-14||value===selected)paper.scrollTop+=a.top-b.top-12;
 }}
}
function disposeNative(){native?.destroy();native=null;nativeCue=null;}
function draw(force=false){
 if(!rows||!score)return;
 const px=Math.min(paper.clientWidth,width.value==='auto'?Infinity:+width.value);
 if(!px||!force&&px===lastWidth)return;
 const top=paper.scrollTop;lastWidth=px;
 if(useNative){
  const horizontal=get('layout').value==='horizontal';
  if(!native){
   const holder=document.createElement('div');holder.className='native-score';paper.replaceChildren(holder);
   holder.style.width=px+'px';
   const settings=new library.Settings();
   settings.core.useWorkers=false;settings.core.includeNoteBounds=true;
   settings.core.fontDirectory=new URL('./vendor/font/',location.href).href;
   settings.player.playerMode=library.PlayerMode.Disabled;
   settings.display.staveProfile=library.StaveProfile.ScoreTab;
   settings.display.scale=px<540?.82:1;
   settings.display.layoutMode=horizontal?library.LayoutMode.Horizontal:library.LayoutMode.Page;
   native=new library.AlphaTabApi(holder,settings);
   native.postRenderFinished.on(()=>{if(active!=null)nativeMark(active,false);});
   native.error.on(e=>say('譜面の描画エラー: '+(e?.message||'再読み込みしてください')));
  }else{
   paper.firstElementChild.style.width=px+'px';
   native.settings.display.scale=px<540?.82:1;
   native.settings.display.layoutMode=horizontal?library.LayoutMode.Horizontal:library.LayoutMode.Page;
   native.updateSettings();
  }
  native.renderScore(score,partValue()<0?visibleTracks:[partValue()]);
 }else{
  disposeNative();paper.innerHTML=MiniEngraver.render(rows,px,glyphs).svg;
  if(active!=null)markBar(active,false);
 }
 paper.scrollTop=top;
}
const symbol=playing=>{get('play').dataset.playing=String(playing);get('play').setAttribute('aria-label',playing?'一時停止':'再生');get('play').title=playing?'一時停止':'再生';get('play-icon').setAttribute('d',playing?PLAYING:NOT_PLAYING);};
const partValue=()=>get('part').value==='all'?-1:Number(get('part').value);
const atIndex=()=>rows.findIndex(b=>b.number===jumpMenu.value);
function firstTick(i){
 const p=timeline.masterBars.find(b=>b.masterBar.index===i);
 return p?.start??null;
}
function atTick(t){
 if(!timeline)return null;
 let lo=0, hi=timeline.masterBars.length-1;
 while(lo<hi){const mid=(lo+hi+1)>>1;if(timeline.masterBars[mid].start<=t)lo=mid;else hi=mid-1;}
 return timeline.masterBars[lo];
}
function selectBar(i){
 if(!rows?.[i])return;
 const label=rows[i].number;selected=label;markBar(label,true);
 jumpMenu.value=label;
 const start=firstTick(i);
 if(start!=null&&useMeta()){if(meta)meta.seek(start);else pendingBar=i;}
 else if(start!=null&&synth?.isReadyForPlayback)synth.tickPosition=start;
 else pendingBar=i;
 say(label+'小節に移動');
}
function playingAt(e){
 if(!timeline||!Number.isFinite(e.currentTick))return;
 const detected=atTick(e.currentTick);
 if(!detected)return;
 const label=rows[detected.masterBar.index]?.number;
 if(!label)return;
 if(useMeta()?meta?.playing:synth?.state===library.synth.PlayerState.Playing){
  if(label!==active){selected=null;markBar(label,get('follow').checked);jumpMenu.value=label;}
  say('再生中 · '+label+'小節');
 }
}
function configurePlayer(){
 if(synth)return;
 output=new library.synth.AlphaSynthScriptProcessorOutput();
 synth=new library.synth.AlphaSynth(output,800);
 synth.masterVolume=.8;
 synth.readyForPlayback.on(()=>{
    if(useMeta())return;
    musicReady=true;fault='';applyMix();say(fontName+' · 再生できます');
    if(pendingBar!=null){const start=firstTick(pendingBar);if(start!=null&&synth.isReadyForPlayback){synth.tickPosition=start;pendingBar=null;}}
    if(want&&synth.isReadyForPlayback)synth.play();
 });
 synth.soundFontLoadFailed.on(()=>{musicReady=false;want=false;say('このSoundFontは開けませんでした。SF2 / SF3を確認してください。');});
 synth.midiLoadFailed.on(()=>{fault='譜面を再生データに変換できませんでした。';say(fault);});
 synth.positionChanged.on(playingAt);
 synth.stateChanged.on(e=>{const playing=e.state===library.synth.PlayerState.Playing;symbol(playing);if(!playing&&musicReady&&!fault)say(active?'一時停止 · '+active+'小節':fontName+' · 再生できます');});
 synth.finished.on(()=>{want=false;say('曲の終わり');});
 synth.loadMidiFile(midi);
}
async function setFont(allowAutoPlay){
 if(!synth||useMeta())return;
 const now=++stamp;
 synth.pause();musicReady=false;
 if(!allowAutoPlay)want=false;
 if(!fontCoversScore()){want=false;say('内蔵の録音音源はC1–C7までです。別のSoundFontを選んでください。');return;}
 const buffer=customFont?customFont.bytes:await fontDefault();
 if(now!==stamp)return;
 applyMix();
 synth.loadSoundFont(buffer,false);
}
async function playMeta(startTick=null){
 if(meta?.playing){meta.pause();say(active?'一時停止 · '+active+'小節':'一時停止');return;}
 if(!meta){meta=new MetaSampler.Player(t=>playingAt({currentTick:t}),symbol,()=>say('曲の終わり'));meta.setScore(samplePerf(),score.tracks.length);}
 const ticket=++metaRequest;
 get('play').disabled=true;
 say(fontName+'を読み込み中…');
 try{
  await meta.prepare();
  if(ticket!==metaRequest||!useMeta())return;
  if(startTick!=null){meta.seek(startTick);pendingBar=null;}
  else if(pendingBar!=null){const t=firstTick(pendingBar);if(t!=null)meta.seek(t);pendingBar=null;}
  applyMix();meta.play();
 }catch(e){if(ticket===metaRequest)say(e.message||'Metaの音源を読み込めませんでした。');}
 finally{if(ticket===metaRequest&&midi)get('play').disabled=false;}
}
function onPlay(){
 if(!midi||fault)return;
 if(useMeta()){playMeta();return;}
 if(!fontCoversScore()){say('内蔵の録音音源はC1–C7までです。別のSoundFontを選んでください。');return;}
 if(synth?.state===library.synth.PlayerState.Playing){want=false;synth.pause();return;}
 want=true;
 if(!synth){try{configurePlayer();}catch(e){say('音声機能を初期化できませんでした。');return;}}
 // A browser gesture is required on iPhone. Unlock before awaiting a file.
 output.activate();
 if(musicReady&&synth.isReadyForPlayback){synth.play();return;}
 say(fontName+'を読み込み中…');
 setFont(true).catch(()=>{want=false;say('音源を読み込めませんでした。もう一度再生を押してください。');});
}
get('play').addEventListener('click',onPlay);
get('tap-demo').addEventListener('click',()=>{
 if(!midi||!metaPerf)return;
 const third=timeline.masterBars.filter(b=>b.masterBar.index===7)[2];
 const part=score.tracks.findIndex(t=>/^Alto\s+Guitar\s+TP2$/i.test(t.name));
 if(!third||part<0)return;
 get('built-in').value='tuned';get('ensemble').checked=false;
 get('part').value=String(part);showPart(part);chooseBuiltIn();
 selectBar(7);
 playMeta(third.start);
});

get('stop').addEventListener('click',()=>{want=false;metaRequest++;meta?.stop();if(synth)synth.stop();if(midi)get('play').disabled=false;selectBar(0);});
get('go').addEventListener('click',()=>selectBar(atIndex()));
width.addEventListener('change',()=>{draw(true);if(active)markBar(active,true);});
get('layout').addEventListener('change',()=>showPart(partValue()));
get('soundfont').addEventListener('change',async e=>{
 const f=e.target.files[0];if(!f)return;
 if(f.size>50*1024*1024){say('この試作では50MBまでです。');return;}
 const bytes=new Uint8Array(await f.arrayBuffer());
 if(bytes.length<16||String.fromCharCode(...bytes.subarray(0,4))!=='RIFF'||String.fromCharCode(...bytes.subarray(8,12))!=='sfbk'){say('SF2 / SF3のSoundFontを選んでください。');return;}
 const p=atIndex();metaRequest++;meta?.pause();pendingBar=p<0?null:p;get('play').disabled=!midi;
 customFont={bytes};fontName=f.name;musicReady=false;
 if(synth){say('音源を切り替えています…');setFont(false).catch(()=>say('音源を読み込めませんでした。'));}
 else say(fontName+' · 再生を押してください');
});
function chooseBuiltIn(){
 const p=atIndex();metaRequest++;meta?.pause();pendingBar=p<0?null:p;get('play').disabled=!midi;
 customFont=null;get('soundfont').value='';fontName=presets[get('built-in').value].name;musicReady=false;
 if(useMeta()){want=false;synth?.pause();stamp++;if(meta)meta.setScore(samplePerf(),score.tracks.length);if(meta&&pendingBar!=null){meta.seek(firstTick(pendingBar)??0);pendingBar=null;}say(fontName+' · 再生を押してください');return;}
 if(synth){say(fontName+'を読み込み中…');setFont(false).catch(()=>say('内蔵音源を開けません。もう一度再生を押してください。'));}
 else say(fontName+' · 再生を押してください');
}
get('built-in').addEventListener('change',()=>{const bank=get('built-in');bank.dataset.autoNylon='0';if(['meta','tuned'].includes(bank.value))preferredSampler=bank.value;chooseBuiltIn();});
get('reset-font').addEventListener('click',chooseBuiltIn);
new ResizeObserver(()=>draw()).observe(paper);
const demo=Object.fromEntries(CATALOG.map(([id,name,,,note])=>[id,{name,note,url:'./scores/'+id+'.bin',id}]));
get('score-file').replaceChildren(...CATALOG.map(([id,name])=>new Option(name,id)));
function applyMix(){
 if(!score)return;
 const p=partValue(),ensemble=p<0||get('ensemble').checked;
 if(useMeta()){
  if(meta){meta.excluded=new Set(score.tracks.map(t=>t.index).filter(i=>!visibleTracks.includes(i)));meta.mix(p,ensemble);}
  return;
 }
 if(!synth)return;
 for(const [i,t] of score.tracks.entries()){
  for(const ch of new Set([t.playbackInfo.primaryChannel,t.playbackInfo.secondaryChannel]))synth.setChannelMute(ch,!visibleTracks.includes(i)||!ensemble&&i!==p);
 }
 synth.masterVolume=(customFont||get('built-in').value==='gm'?.8:.65)/(ensemble?Math.sqrt(visibleTracks.length):1);
}
function showPart(index){
 if(!allRows?.length)return;
 const canMini=index>=0&&scoreName==='ドンパン節'&&get('layout').value==='page';
 useNative=!canMini;
 rows=allRows[index>=0?index:visibleTracks[0]];
 if(!rows)return;
 active=null;selected=null;lastWidth=0;paper.scrollTop=0;paper.scrollLeft=0;
 get('score-title').textContent=scoreName+' | '+(index<0?'全パート':score.tracks[index].name);
 get('score-meta').textContent=rows.length+'小節 · '+(useNative?'五線譜／TAB':'自作譜面')+(get('score-file').value==='aladdin'?' · フルート非表示':'');
 jumpMenu.replaceChildren(...rows.map(b=>new Option(b.number,b.number)));
 draw(true);applyMix();
 if(useMeta()?meta?.playing:synth?.state===library.synth.PlayerState.Playing){
   const bar=atTick(useMeta()?meta.tickPosition():synth.tickPosition);
   if(bar)markBar(rows[bar.masterBar.index]?.number,true);
 }
}
get('part').addEventListener('change',()=>showPart(partValue()));
get('ensemble').addEventListener('change',applyMix);
get('score-file').addEventListener('change',()=>{const url=new URL(location.href);url.searchParams.set('song',get('score-file').value);history.replaceState(null,'',url);loadScore();});
get('local-score').addEventListener('change',e=>{const f=e.target.files[0];if(f)loadScore(f);});
function compile(bytes,{isDonpan=false}={}){
 const doc=new DOMParser().parseFromString(new TextDecoder().decode(bytes),'application/xml');
 if(doc.querySelector('parsererror')||doc.documentElement.localName!=='score-partwise')throw Error('score-partwise形式のMusicXMLを選んでください。');
 const parts=[...doc.documentElement.children].filter(e=>e.localName==='part');
 if(!parts.length||parts.length>7||parts.some(p=>p.querySelector('staves')?.textContent.trim()>1))throw Error('この試作は1パート1段、最大7パートのMusicXMLに対応しています。');
 const parsed=isDonpan?parts.map((_,i)=>MiniEngraver.parse(doc,i)):CatalogScore.scan(doc);
 const settings=new library.Settings();
 const model=library.importer.ScoreLoader.loadScoreFromBytes(bytes,settings);
 if(model.tracks.length!==parts.length||parsed.some(b=>b.length!==model.masterBars.length))throw Error('元譜と再生データの小節構成が一致しません。');
 const report=model.tracks.map((t,i)=>isDonpan?ScorePitches.bindTrack(t,parsed[i],true):CatalogScore.bind(t,parsed[i]));
 model.tracks.forEach((t,i)=>{
  const offsets=new Set(isDonpan?parsed[i].map(b=>b.transpose):parsed[i].flatMap(b=>b.events).filter(e=>e.key!==null).map(e=>e.actual-e.key));
  if(offsets.size===1&&report[i].unmapped!==report[i].total)t.staves[0].displayTranspositionPitch=[...offsets][0];
 });
 const channels=model.tracks.flatMap(t=>[...new Set([t.playbackInfo.primaryChannel,t.playbackInfo.secondaryChannel])]);
 // MusicXML can explicitly use the same channel for multiple instruments. Give every
 // guitar two isolated channels so muting a part cannot mute or unmute another.
 if(channels.includes(9)||new Set(channels).size!==channels.length){
   const pool=[0,1,2,3,4,5,6,7,8,10,11,12,13,14,15];
   model.tracks.forEach((t,i)=>{t.playbackInfo.primaryChannel=pool[2*i];t.playbackInfo.secondaryChannel=pool[2*i+1];});
 }
 const file=new library.midi.MidiFile();
 const maker=new library.midi.MidiFileGenerator(model,settings,new library.midi.AlphaSynthMidiFileHandler(file));
 maker.applyTranspositionPitches=true;maker.generate();
 const classic=MetaSampler.performance(library,model,settings);
 const repairs=isDonpan?0:CatalogScore.patchPlayback(classic,maker.tickLookup,parsed,report);
 const tuned=isDonpan?MetaSampler.performance(library,model,settings,true,classic):null;
 return {parsed,model,report,file,timeline:maker.tickLookup,meta:{classic,tuned},repairs};
}
async function loadScore(local){
 const id=++request, source=demo[get('score-file').value]??demo.donpan;
 const isDonpan=!local&&source===demo.donpan;
 const oldBank=get('built-in').value;
 const autoMeta=['meta','tuned'].includes(oldBank)||get('built-in').dataset.autoNylon==='1';
 get('tap-demo').hidden=true;
 if(local)get('score-file').selectedIndex=-1;
 want=false;pendingBar=null;midi=null;metaRequest++;meta?.stop();disposeNative();
 if(synth)synth.stop();
 get('play').disabled=true;get('stop').disabled=true;get('part').disabled=true;
 fault='';say('譜面を読み込み中…');
 try{
  if(local?.size>8*1024*1024)throw Error('MusicXMLは8MBまでです。');
  const needGlyphs=glyphs??fetch('./svg/glyphs.json').then(r=>{if(!r.ok)throw Error('描画データを読み込めません。');return r.json();});
  const [g,buffer]=await Promise.all([needGlyphs,local?local.arrayBuffer():window.readTestScore(source)]);
  if(id!==request)return;
  const c=compile(new Uint8Array(buffer),{isDonpan});
  metaPerf=c.meta;
  const bank=get('built-in'), mo=bank.querySelector('option[value=meta]');
  mo.disabled=!metaPerf;bank.querySelector('option[value=tuned]').disabled=!metaPerf?.tuned;
  if(autoMeta){bank.value=metaPerf?(preferredSampler==='tuned'&&metaPerf.tuned?'tuned':'meta'):'nylon';bank.dataset.autoNylon=metaPerf?'0':'1';}
  if(!customFont)fontName=presets[bank.value].name;
  if(meta)meta.setScore(samplePerf(),c.model.tracks.length);
  glyphs=g;scoreName=local?local.name.replace(/\.musicxml$|\.xml$/i,''):source.name;
  allRows=c.parsed;score=c.model;stats=c.report;midi=c.file;timeline=c.timeline;
  visibleTracks=score.tracks.filter(t=>source!==demo.aladdin||local||!(/flute|フルート/i.test(t.name))).map(t=>t.index);
  get('part').replaceChildren(new Option('全パート','all'),...visibleTracks.map(i=>new Option(score.tracks[i].name,i)));
  const wanted=params.get('part');
  get('part').value=wanted==='all'?'all':wanted!==null&&visibleTracks.includes(Number(wanted))?wanted:'all';
  get('layout').value=get('part').value==='all'||params.get('layout')==='horizontal'?'horizontal':'page';
  get('part').disabled=visibleTracks.length<2;get('ensemble-label').hidden=visibleTracks.length<2;get('ensemble').checked=false;
  const message=local?'持ち込み譜面 · テスト再生':source.note;
  const renderNote=c.report.some(r=>r.repairBars?.length)?(c.repairs?'一部の小節は元XMLから再生。表示と音は要照合。':'一部の小節は元譜と表示・再生の一致が未確認。'):'';
  get('song-notice').textContent=[message,renderNote].filter(Boolean).join(' · ');
  get('song-notice').hidden=!get('song-notice').textContent;
  showPart(partValue());
  if(synth){const switchingFromMeta=useMeta()||autoMeta;if(switchingFromMeta)musicReady=false;synth.loadMidiFile(midi);if(!useMeta()&&autoMeta)musicReady=false;applyMix();}
  else if(useMeta())applyMix();
  get('play').disabled=false;get('stop').disabled=false;get('tap-demo').hidden=!metaPerf?.tuned;
  say(rows.length+'小節 · ▶︎ で試聴');
 }catch(e){
  if(id!==request)return;
  rows=null;allRows=null;score=null;midi=null;timeline=null;paper.replaceChildren();jumpMenu.replaceChildren();get('ensemble-label').hidden=true;
  fault=e.message;say(fault);
 }
}
window.addEventListener("message",e=>{
 if(e.origin!==location.origin||e.source!==parent||e.data?.type!=="test2-layout")return;
 const layout=e.data.layout==="horizontal"?"horizontal":"page";
 params.set("layout",layout);
 if(get("part").value==="all")return;
 if(get("layout").value!==layout){get("layout").value=layout;showPart(partValue());}
});
const linkedScore=params.get('song');
if(Object.hasOwn(demo,linkedScore))get('score-file').value=linkedScore;
loadScore();
})();
