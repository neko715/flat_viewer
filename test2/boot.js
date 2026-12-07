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
 const str=sessionStorage.getItem("flat-view:test2:key");
 if(!str){fail("試聴リンクから開いてください。");return;}
 window.readTestScore=async ({url,id})=>{
   const raw=Uint8Array.from(atob(str.replace(/-/g,"+").replace(/_/g,"/")+"="),c=>c.charCodeAt(0));
   const key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["decrypt"]);
   const r=await fetch(url);
   if(!r.ok)throw Error("楽譜を読み込めませんでした。");
   const bytes=new Uint8Array(await r.arrayBuffer());
   let plain;
   try {plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(0,12),additionalData:new TextEncoder().encode(id)},key,bytes.slice(12));}
   catch {throw Error("試聴リンクが一致しません。チャットのリンクから開き直してください。");}
   return unzip(plain);
 };
 (async()=>{
   const r=await fetch("./vendor/alphaTab-meta.gz");
   if(!r.ok)throw Error("engine");
   const script=URL.createObjectURL(new Blob([await unzip(await r.arrayBuffer())],{type:"text/javascript"}));
   try {await loadScript(script);}finally{URL.revokeObjectURL(script);}
   await loadScript("./svg/audition.js");
 })().catch(()=>fail("再生エンジンを読み込めませんでした。再読み込みしてください。"));
})();
