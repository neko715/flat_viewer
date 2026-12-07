"use strict";
(() => {
 const text=document.getElementById("audio-status");
 const unzip=async bytes=>new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
 const loadScript=src=>new Promise((ok,fail)=>{
   const tag=document.createElement("script");
   tag.src=src;tag.onload=ok;tag.onerror=fail;
   document.head.append(tag);
 });
 const fail=(message)=>{text.textContent=message;};
 window.readTestScore=async ({url})=>{
   const r=await fetch(url+"?v=public1");
   if(!r.ok)throw Error("楽譜を読み込めませんでした。");
   return unzip(await r.arrayBuffer());
 };
 (async()=>{
   const r=await fetch("./vendor/alphaTab-meta.gz");
   if(!r.ok)throw Error("engine");
   const script=URL.createObjectURL(new Blob([await unzip(await r.arrayBuffer())],{type:"text/javascript"}));
   try {await loadScript(script);}finally{URL.revokeObjectURL(script);}
   await loadScript("./svg/audition.js");
 })().catch(()=>fail("再生エンジンを読み込めませんでした。再読み込みしてください。"));
})();
