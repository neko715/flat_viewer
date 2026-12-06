// Cloudflare Pages Function. Do not put the Linux hostname or token in client HTML.
const SITE = 'https://flat-view.pages.dev';
const PATH = '/flat-view-measure/v1/jump';
const output=(error,status)=>Response.json({error},{status,headers:{'Cache-Control':'no-store'}});
export async function onRequest({request,env}){
  if(request.method!=='POST')return output('method',405);
  if(request.headers.get('Origin')!==SITE||new URL(request.url).origin!==SITE)return output('origin',403);
  if(request.headers.get('Content-Type')!=='application/json')return output('request',400);
  const len=request.headers.get('Content-Length');
  if(!/^\d{1,3}$/.test(len||'')|| +len>350)return output('request',400);
  if(!env.MEASURE_UPSTREAM||!env.MEASURE_AUTH_TOKEN)return output('config',503);
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),20500);
  try{
    const endpoint=new URL(env.MEASURE_UPSTREAM);
    if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.pathname!==PATH||endpoint.search||endpoint.hash)return output('upstream',503);
    const resp=await fetch(endpoint.href,{method:'POST',headers:{'Content-Type':'application/json','X-Flat-Measure-Token':env.MEASURE_AUTH_TOKEN},redirect:'manual',body:await request.text(),signal:controller.signal});
    if(![200,400,404,429,503].includes(resp.status))return output('upstream',503);
    const headers=new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    const retry=resp.headers.get('Retry-After');if(retry)headers.set('Retry-After',retry);
    return new Response(resp.body,{status:resp.status,headers});
  }catch(e){
    const msg=String(e?.message||'');
    const reason=/redirect/i.test(msg)?'fetch_redirect':/dns|resolve/i.test(msg)?'fetch_dns':/tls|certificate/i.test(msg)?'fetch_tls':/abort/i.test(msg)?'fetch_timeout':'upstream_fetch';
    return output(reason,503);
  }
  finally{clearTimeout(timeout);}
}
