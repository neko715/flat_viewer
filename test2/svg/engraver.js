(function(root){
'use strict';
const range=n=>Array.from({length:n},(_,i)=>i);
const child=(e,t)=>Array.from(e?.childNodes||[]).filter(n=>n.nodeType===1&&(t==null||n.localName===t));
const one=(e,t)=>child(e,t)[0];
const path=(e,s)=>s.split('/').reduce(one,e);
const val=(e,s,d='')=>path(e,s)?.textContent.trim()??d;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const dia={C:0,D:1,E:2,F:3,G:4,A:5,B:6};
const staffBottom=4*7+2;
function parse(doc,partIndex=0){
 const root=doc.documentElement,p=child(root,'part')[partIndex];
 if(!p||root.localName!=='score-partwise')throw Error('score-partwise MusicXMLが必要です。');
 let divisions=1,clefOct=0,sign='G',beats=4,kind=4,tuning=[],capo=0,transpose=0,staffLines=0;
 return child(p,'measure').map((bar,i)=>{
  let elapsed=0,lastAt=0,slot=-1,notes=[],directions=[],repeat=false,repeatEnd=false,endings=[],heavy=false;
  for(const e of child(bar)){
   if(e.localName==='attributes'){
    const details=child(e,'staff-details').filter(t=>!t.hasAttribute('number')||t.getAttribute('number')==='1');
    const sd=details.at(-1);
    const tune=child(sd,'staff-tuning');
    capo=+val(sd,'capo',capo);
    staffLines=+val(sd,'staff-lines',staffLines);
    const tr=child(e,'transpose').filter(t=>!t.hasAttribute('number')||t.getAttribute('number')==='1').at(-1);
    if(tr)transpose=+val(tr,'chromatic',0)+12*+val(tr,'octave-change',0);
    if(tune.length) tuning=tune.map(t=>({line:+t.getAttribute('line'),step:val(t,'tuning-step'),octave:+val(t,'tuning-octave'),alter:+val(t,'tuning-alter',0)})).sort((a,b)=>b.line-a.line);
    divisions=+val(e,'divisions',divisions);clefOct=+val(e,'clef/clef-octave-change',clefOct);sign=val(e,'clef/sign',sign);beats=+val(e,'time/beats',beats);kind=+val(e,'time/beat-type',kind);
   }
   if(e.localName==='backup'||e.localName==='forward')throw Error('複声部の書式には未対応です。');
   if(e.localName==='direction'){
    const met=val(e,'direction-type/metronome/per-minute'), words=val(e,'direction-type/words'), reh=val(e,'direction-type/rehearsal'), dyn=child(path(e,'direction-type/dynamics')).map(x=>x.localName).join('');
    if(met||words||reh||dyn)directions.push({at:elapsed,met,words,reh,dyn});
   }
   if(e.localName==='barline'){
     const dir=one(e,'repeat')?.getAttribute('direction');
     repeat=dir==='forward'||repeat;repeatEnd=dir==='backward'||repeatEnd;
     const end=one(e,'ending');if(end)endings.push({kind:end.getAttribute('type'),number:end.getAttribute('number')||''});
     heavy=['light-heavy','heavy-heavy','light-light'].includes(val(e,'bar-style'))||heavy;
    }
   if(e.localName!=='note')continue;
   const duration=+val(e,'duration',0)/divisions;
   if(!duration)throw Error('装飾音や特殊な音価は未対応です。');
   const step=val(e,'pitch/step'), octave=+val(e,'pitch/octave',0),chord=!!one(e,'chord');
    if(!chord){lastAt=elapsed;slot++;}
    if(chord&&slot<0)throw Error('和音の先頭が見つかりません。');
   notes.push({i:notes.length,slot,chord,at:lastAt,duration,rest:!!one(e,'rest'),type:val(e,'type'),head:val(e,'notehead'),step,octave,alter:+val(e,'pitch/alter',0),dotted:child(e,'dot').length,acc:val(e,'accidental'),string:+val(e,'notations/technical/string',0),fret:val(e,'notations/technical/fret'),staffStep:step ? 7*(octave-clefOct)+dia[step] : staffBottom+4,beams:Object.fromEntries(child(e,'beam').map(z=>[z.getAttribute('number'),z.textContent.trim()])),ties:child(one(e,'notations'),'tied').map(z=>z.getAttribute('type')),fermata:!!path(e,'notations/fermata'),marks:child(path(e,'notations/articulations')).map(a=>a.localName),trem:+val(e,'notations/ornaments/tremolo',0)});
   if(!chord)elapsed+=duration;
  }
  return {number:bar.getAttribute('number')||String(i+1),notes,directions,repeat,repeatEnd,endings,heavy,sign,clefOct,beats,kind,tuning,capo,transpose,staffLines,total:elapsed};
 });
}
const noteGlyph={whole:'whole',half:'half',quarter:'filled',eighth:'filled','16th':'filled'};
const restGlyph={whole:'wholeRest',half:'halfRest',quarter:'quarterRest',eighth:'eighthRest','16th':'sixteenthRest'};
const glyph=(g,name,x,y,scale=.022)=>g[name]?'<path d="'+g[name]+'" transform="translate('+x+' '+y+') scale('+scale+' '+(-scale)+')"/>':'';
function render(bars,width,g,opts={}){
 width=Math.max(320,Math.round(width));
 const margin=19,R=width-margin,L=margin+35,maxContent=R-L;
 const slots=width>=980?4:width>=685?3:2;
 const systems=[];for(let i=0;i<bars.length;i+=slots)systems.push(bars.slice(i,i+slots));
 const step=8.6,rowH=246,header=opts.title?80:14,H=header+rowH*systems.length+8;
 const out=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+H+'" width="'+width+'" height="'+H+'" role="img" aria-label="五線譜とタブ譜">','<rect width="100%" height="100%" fill="white"/>','<g fill="#101014" font-family="Noto Sans CJK JP, system-ui, sans-serif">'];
 if(opts.title)out.push('<text x="'+margin+'" y="28" font-size="22" font-weight="700">ドンパン節</text><text x="'+margin+'" y="49" font-size="12" fill="#425273">Alto Guitar TP1 / 冒頭8小節 / 自作描画 v0.1</text>');
 const ln=(x1,y1,x2,y2,w=1,color='#101014')=>'<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+color+'" stroke-width="'+w+'"/>';
 const dot=(x,y,r=1.5)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'"/>';
 const all=[]; const systemsMeta=[];
 for(const [si,row] of systems.entries()){
  const top=header+rowH*si,N=top+83,B=N+4*step,T=top+156,tabBottom=T+5*step,rhythmY=tabBottom+27;
  const widthWeights=row.map((m,i)=>1+Math.max(0,m.notes.filter(n=>!n.chord).length-5)*.055+(i===0?.06:0));
  let x=L;
  const total=widthWeights.reduce((a,b)=>a+b,0);
  const systemPos=[];
  const start=si===0?L+19:L;
  for(const [mi,m] of row.entries()){
   const w=maxContent*widthWeights[mi]/total,right=x+w;
   const firstPad=mi===0&&si===0?34:mi===0&&m.repeat?24:m.repeat?19:12;
   const startX=x+firstPad+4, inner=Math.max(20,right-startX-(m.repeatEnd?20:10));
   // Guarantee minimum separation for adjacent TAB numbers and accidentals.
   // Use the remaining width proportionally to the original note onsets.
   const columns=[];
   for(const n of m.notes)(columns[n.slot]??=[]).push(n);
   const minGaps=columns.slice(1).map((cs,j)=>((cs.some(n=>n.fret.length>1)||columns[j].some(n=>n.fret.length>1))?15:12)+(cs.some(n=>n.acc)?4:0));
   const minTotal=minGaps.reduce((a,b)=>a+b,0),extra=Math.max(0,inner-minTotal);
   const minScale=minTotal>inner?inner/minTotal:1;
   const allPoints=[], points=[];let floor=0;
   columns.forEach((cs,i)=>{
    if(i)floor+=minGaps[i-1]*minScale;
    const xx=startX+floor+extra*cs[0].at/(m.total||4);
    const cluster=cs.map(n=>({n,x:xx,y:B-(n.staffStep-staffBottom)*step/2}));
    const lead=cluster[0];
    lead.minY=Math.min(...cluster.map(p=>p.y));lead.maxY=Math.max(...cluster.map(p=>p.y));
    lead.cluster=cluster;points.push(lead);allPoints.push(...cluster);
   });
   systemPos.push({m,x,w,right,points,allPoints});
   x=right;
  }
  systemsMeta.push(row.length);
  for(const s of systemPos){
   let {m,x,w}=s;
   out.push('<g data-bar="'+esc(m.number)+'" id="m-'+esc(m.number)+'">');
   out.push('<rect data-bar-marker="" x="'+x+'" y="'+(top+15)+'" width="'+w+'" height="213" rx="5" fill="'+(opts.selected===m.number?'#edf4ff':'transparent')+'"/>');
   out.push('</g>');
  }
  for(let k=0;k<5;k++)out.push(ln(margin,N+k*step,R,N+k*step,1.12));
  for(let k=0;k<6;k++)out.push(ln(margin,T+k*step,R,T+k*step,1.03,'#15151a'));
  const bx=margin-8,bt=N-7,bb=tabBottom+7;
  out.push('<path d="M '+(bx+12)+' '+(bt-8)+' Q '+(bx+9)+' '+bt+' '+bx+' '+bt+' L '+bx+' '+bb+' Q '+(bx+9)+' '+bb+' '+(bx+12)+' '+(bb+8)+' Q '+(bx+10)+' '+(bb+1)+' '+(bx+3.4)+' '+(bb-2)+' L '+(bx+3.4)+' '+(bt+2)+' Q '+(bx+10)+' '+(bt-1)+' '+(bx+12)+' '+(bt-8)+' Z"/>');
  out.push(ln(margin,N,margin,B,1.05),ln(margin,T,margin,tabBottom,1.05));
  out.push(glyph(g,row[0].sign==='F'?'fclef':row[0].clefOct===-1?'gclef8vb':'gclef',margin+7,N+24,.032));
  if(row[0].clefOct===-2)out.push('<text x="'+(margin+12)+'" y="'+(B+15)+'" font-size="10" font-weight="700">15</text>');
  const serif='Georgia,Times New Roman,Liberation Serif,serif';
  row[0].tuning.forEach((t,i)=>{
   const l=(t.octave>=3?t.step.toLowerCase():t.step)+(t.alter===1?'♯':t.alter===-1?'♭':'')+(t.octave>=4?'′':'');
   const y=T+i*step;
   out.push('<rect x="'+(margin+2)+'" y="'+(y-5.4)+'" width="15" height="10.8" fill="white"/>');
   out.push('<text x="'+(margin+4)+'" y="'+(y+3.3)+'" font-family="'+serif+'" font-size="11.6" fill="#101014">'+esc(l)+'</text>');
  });
  if(si===0) {
   out.push('<text x="'+(L+5)+'" y="'+(N+13)+'" font-family="Georgia,Times New Roman,Liberation Serif,serif" font-size="17" font-weight="700">'+row[0].beats+'</text><text x="'+(L+5)+'" y="'+(N+30)+'" font-family="Georgia,Times New Roman,Liberation Serif,serif" font-size="17" font-weight="700">'+row[0].kind+'</text>');
  }
  for(const [mi,s] of systemPos.entries()){
   const {m,x,w,right,points,allPoints}=s;
   out.push(ln(right,N,right,B,mi===systemPos.length-1?1.2:.85));
   out.push(ln(right,T,right,tabBottom,mi===systemPos.length-1?1.2:.85));
   if(m.repeatEnd||m.heavy){
    for(const [a,b] of [[N,B],[T,tabBottom]]){
      out.push(ln(right-2,a,right-2,b,2.6),ln(right-6,a,right-6,b,.9));
      if(m.repeatEnd)out.push(dot(right-10,a+(b-a)*.39),dot(right-10,a+(b-a)*.63));
    }
   }
   for(const e of m.endings){const ey=top+7;
    if(e.kind==='start')out.push(ln(x+10,ey,right,ey,.9),ln(x+10,ey,x+10,ey+9,.9),'<text x="'+(x+14)+'" y="'+(ey+12)+'" font-size="10" font-family="'+serif+'">'+esc(e.number)+'.</text>');
    if(e.kind==='stop'||e.kind==='discontinue')out.push(ln(x,ey,right-2,ey,.9),...(e.kind==='stop'?[ln(right-2,ey,right-2,ey+9,.9)]:[]));
   }
   if(mi===0||opts.selected===m.number)out.push('<text data-measure-label="" x="'+(mi===0?margin:x+5)+'" y="'+(top+14)+'" font-family="'+serif+'" font-size="15" fill="#101014">'+esc(m.number)+'</text>');
   if(m.repeat){
    for(const [a,b] of [[N,B],[T,tabBottom]])out.push(ln(x+4,a,x+4,b,3),ln(x+8,a,x+8,b,.9),dot(x+12,a+(b-a)*.39),dot(x+12,a+(b-a)*.63));
   }
   let z=0;for(const d of m.directions){
    const p=points.find(p=>p.n.at>=d.at)??points[0];
    if(d.reh){out.push('<rect x="'+(p.x-12)+'" y="'+(top+19)+'" width="18" height="18" rx="2" fill="white" stroke="#273149"/><text x="'+(p.x-3)+'" y="'+(top+32)+'" text-anchor="middle" font-size="12" font-weight="700">'+esc(d.reh)+'</text>');}
    if(d.words){out.push('<text x="'+Math.min(p.x+15,right-71)+'" y="'+(top+27)+'" font-size="10" font-weight="650">'+esc(d.words)+'</text>');}
    if(d.met){out.push('<text x="'+(p.x-3)+'" y="'+(top+(m.repeat?46:30))+'" font-family="Georgia,Times New Roman,Liberation Serif,serif" font-size="14">♩ = '+esc(d.met)+'</text>');}
    if(d.dyn){out.push(d.dyn==='f'?glyph(g,'dynf',p.x-2,B+25,.021):'<text x="'+p.x+'" y="'+(B+24)+'" font-style="italic">'+esc(d.dyn)+'</text>');}
   }
   const groups=[];let pending=[];
   for(const p of points) {
    if(p.n.beams[1]==='begin')pending=[p];
    else if(pending.length&&p.n.beams[1]==='continue')pending.push(p);
    else if(pending.length&&p.n.beams[1]==='end'){pending.push(p);groups.push(pending);pending=[];}
    else pending=[];
   }
   for(const grp of groups){
    const first=grp[0],last=grp.at(-1),down=grp.reduce((a,b)=>a+b.y,0)/grp.length<N+15;
    const slope=Math.max(-9,Math.min(9,last.y-first.y));
    const minHeight=down?Math.max(...grp.map((p,i)=>p.maxY+25-slope*(p.x-first.x)/(last.x-first.x))):Math.min(...grp.map(p=>p.minY-25-slope*(p.x-first.x)/(last.x-first.x)));
    for(const p of grp){p.down=down;p.sx=p.x+(down?-3.5:3.5);p.sy=minHeight+slope*(p.x-first.x)/(last.x-first.x);}
    const beam=(a,b,offset)=>'<path d="M '+a.sx+' '+(a.sy+offset)+' L '+b.sx+' '+(b.sy+offset)+'" stroke="#101014" stroke-width="3.8"/>';
    out.push(beam(first,last,0));
    for(const p of grp){const type=p.n.beams[2];if(type?.includes('hook')){const dir=type.startsWith('forward')?1:-1;const target={sx:p.sx+dir*9,sy:p.sy+dir*1.3};out.push(beam(p,target,down?-5.4:5.4));}}
   }
   // A second rhythm row under TAB uses the same XML beams as the five-line staff.
   out.push('<g aria-hidden="true" data-tab-rhythm="'+esc(m.number)+'">');
   for(const grp of groups){
    const start=grp[0].x,end=grp.at(-1).x;
    out.push(ln(start,rhythmY-2,end,rhythmY-2,4.2));
    const fullSecondary=grp.filter(p=>['begin','continue','end'].includes(p.n.beams[2]));
    if(fullSecondary.length>1)out.push(ln(fullSecondary[0].x,rhythmY-7,fullSecondary.at(-1).x,rhythmY-7,3.6));
    for(const p of grp){
     const hook=p.n.beams[2];
     if(hook?.includes('hook'))out.push(ln(p.x,rhythmY-7,p.x+(hook.startsWith('forward')?8:-8),rhythmY-7,3.6));
    }
   }
   for(const p of points){
    const n=p.n;
    if(n.rest){out.push(glyph(g,restGlyph[n.type]||'quarterRest',p.x-3,rhythmY-11,.022));continue;}
    if(n.type!=='whole')out.push(ln(p.x,rhythmY-19,p.x,rhythmY,1.04));
    if(n.type==='half'||n.type==='whole')out.push(glyph(g,n.type==='half'?'half':'whole',p.x-3,rhythmY,.020));
    else if(!n.beams[1]&&['eighth','16th'].includes(n.type)){
     for(let t=0;t<(n.type==='16th'?2:1);t++)out.push(ln(p.x,rhythmY-1-t*5,p.x+8,rhythmY-1-t*5,3));
    }
    if(n.trem)for(let t=0;t<n.trem;t++)out.push(ln(p.x-4,rhythmY-10+4*t,p.x+4,rhythmY-14+4*t,1.5));
    for(let t=0;t<n.dotted;t++)out.push(dot(p.x+5+t*3.3,rhythmY-11,1.2));
   }
   out.push('</g>');
   for(const lead of points){
    const down=lead.down??(lead.maxY+lead.minY)/2<N+16;
    const d=down?-1:1;
    let prev=Infinity,flip=false;
    for(const pp of [...lead.cluster].sort((a,b)=>down?a.y-b.y:b.y-a.y)){
     if(Math.abs(prev-pp.y)<step*.6)flip=!flip;else flip=false;
     pp.headX=pp.x+(flip?d*6.6:0);prev=pp.y;
    }
   }
   for(const p of allPoints){
    const n=p.n;
    if(n.rest){out.push('<g data-rest="" data-at="'+n.at+'" data-duration="'+n.duration+'">'+glyph(g,restGlyph[n.type]||'quarterRest',p.x-2,N+16,.027)+'</g>');continue;}
    all.push({p,n,si,number:m.number,top,tabY:T+step*(n.string-1),min:L,max:R});
    out.push('<g data-note="" data-bar-number="'+esc(m.number)+'" data-pitch="'+esc(n.step+n.octave)+'" data-accidental="'+n.alter+'" data-string="'+n.string+'" data-fret="'+esc(n.fret)+'" data-at="'+n.at+'" data-duration="'+n.duration+'">');
    const hx=p.headX??p.x;
    if(p.y<N){for(let ly=N-step;ly>=p.y-1;ly-=step)out.push(ln(hx-6,ly,hx+6,ly,.9));}
    if(p.y>B){for(let ly=B+step;ly<=p.y+1;ly+=step)out.push(ln(hx-6,ly,hx+6,ly,.9));}
    if(n.acc){out.push(glyph(g,({sharp:'sharp',flat:'flat',natural:'natural'})[n.acc],hx-12,p.y,.027));}
    if(n.head==='x'){out.push(ln(hx-3.5,p.y-3.5,hx+3.5,p.y+3.5,1.45));out.push(ln(hx-3.5,p.y+3.5,hx+3.5,p.y-3.5,1.45));}
    else out.push(glyph(g,noteGlyph[n.type]||'filled',hx-4.2,p.y,.031));
    if(!n.chord&&n.type!=='whole'){
     const down=p.down??(p.maxY+p.minY)/2<N+16,sx=p.sx??(p.x+(down?-3.5:3.5)),sy=p.sy??(down?p.maxY+27:p.minY-27);
     out.push(ln(sx,down?p.minY:p.maxY,sx,sy,1.05));
     if(p.sy==null&&['eighth','16th'].includes(n.type)){const q=down?-1:1;for(let i=0;i<(n.type==='16th'?2:1);i++){const yy=sy+i*q*5;out.push('<path d="M '+sx+' '+yy+' q 8 '+(q*7)+' 6 '+(q*14)+' q 1 '+(-q*5)+' -6 '+(-q*8)+' Z"/>');}}
     for(let i=0;i<n.trem;i++)out.push(ln(sx-4,sy+(down?-1:1)*(6+i*4)+2,sx+4,sy+(down?-1:1)*(6+i*4)-2,1.8));
    }
    for(let i=0;i<n.dotted;i++)out.push(dot(p.x+8+i*4,p.y+(Math.round((p.y-N)/4)%2===0?-2:0),1.4));
    if(n.fermata)out.push(glyph(g,'fermata',p.x-8,p.y-39,.028));
    for(const mark of n.marks){
     if(mark==='staccato')out.push(dot(hx,p.y-9,1.25));
     else if(mark==='accent')out.push('<path d="M '+(hx-4)+' '+(p.y-14)+' l 8 2.4 l -8 2.4" fill="none" stroke="#101014" stroke-width="1.1"/>');
    }
    const y=T+step*(n.string-1);
    if(n.string>0&&(n.fret!==''||n.head==='x')){
     const label=n.head==='x'?'×':n.fret;
     const pad=label.length>1?7.2:4.6;
     out.push('<rect x="'+(p.x-pad)+'" y="'+(y-6)+'" width="'+(pad*2)+'" height="12" fill="'+(opts.selected===m.number?'#edf4ff':'white')+'"/><text data-tab-glyph="'+esc(label)+'"'+(n.head==='x'?' data-tab-tap=""':' data-fret-number="'+esc(n.fret)+'"')+' x="'+p.x+'" y="'+(y+4.1)+'" text-anchor="middle" font-size="14" font-weight="700" fill="'+(n.ties.includes('stop')?'#797e88':'#101014')+'" font-family="'+serif+'" style="font-variant-numeric:lining-nums tabular-nums">'+esc(label)+'</text>');
    }
    out.push('</g>');
   }
  }
 }
 for(const [i,a] of all.entries()){
  if(!a.n.ties.includes('start'))continue;
  const b=all.slice(i+1).find(k=>k.n.ties.includes('stop')&&k.n.step===a.n.step&&k.n.octave===a.n.octave&&k.n.alter===a.n.alter);
  if(!b)continue;
  const style=' stroke="#39415b" stroke-width="1.35" fill="none"';
  const arc=(x1,y1,x2,y2)=>'<path data-tie="" d="M '+x1+' '+y1+' Q '+((x1+x2)/2)+' '+(Math.min(y1,y2)-12)+' '+x2+' '+y2+'"'+style+'/>';
  if(a.si===b.si){out.push(arc(a.p.x+3,a.p.y-6,b.p.x-5,b.p.y-6),arc(a.p.x+5,a.tabY-10,b.p.x-5,b.tabY-10));}
  else out.push(arc(a.p.x+5,a.p.y-6,a.max-2,a.p.y-6),arc(b.min-8,b.p.y-6,b.p.x-5,b.p.y-6),arc(a.p.x+5,a.tabY-9,a.max-2,a.tabY-9),arc(b.min-8,b.tabY-9,b.p.x-5,b.tabY-9));
 }
 out.push('</g></svg>');
 return {svg:out.join(''),systems:systemsMeta};
}
const api={parse,render};if(typeof module!=='undefined')module.exports=api;else root.MiniEngraver=api;
})(globalThis);
