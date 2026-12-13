// Synchronized, pitch-preserving time stretching of one pre-rendered segment.
// Each grain is anchored near its target source position; correlation aligns
// the overlap without letting drift accumulate from one grain to the next.
function stretch(channels, rate, sr) {
 const length=channels[0].length, target=Math.max(1,Math.round(length/rate));
 const hop=Math.round(sr*.024), grain=hop*2, radius=Math.round(sr*.010);
 if(length<grain*2) return channels.map(a=>{
  const out=new Float32Array(target);out.set(a.subarray(0,target));return out;
 });
 const out=channels.map(a=>{const dst=new Float32Array(target);dst.set(a.subarray(0,Math.min(grain,target)));return dst;});
 const a=channels[0], b=out[0], max=length-grain;
 for(let outAt=hop;outAt<target;outAt+=hop){
  const expected=Math.min(max,Math.round(outAt*rate));
  let best=expected, score=-Infinity;
  const compare=(pos, stride)=>{
   let cross=0,power=1e-10;
   for(let i=0;i<hop&&outAt+i<target;i+=stride){
    const v=a[pos+i]; cross+=b[outAt+i]*v;power+=v*v;
   }
   return cross/Math.sqrt(power)-Math.abs(pos-expected)*1e-7;
  };
  for(let pos=Math.max(0,expected-radius);pos<=Math.min(max,expected+radius);pos+=8){
   const v=compare(pos,12);if(v>score){score=v;best=pos;}
  }
  const coarse=best;score=-Infinity;
  for(let pos=Math.max(0,coarse-7);pos<=Math.min(max,coarse+7);pos++){
   const v=compare(pos,6);if(v>score){score=v;best=pos;}
  }
  for(let c=0;c<out.length;c++){
   const src=channels[c],dst=out[c],n=Math.min(grain,target-outAt);
   for(let i=0;i<n;i++){
    const w=Math.min(1,i/hop);
    dst[outAt+i]=dst[outAt+i]*(1-w)+src[best+i]*w;
   }
  }
 }
 return out;
}
self.onmessage=({data:x})=>{
 try{
  const channels=stretch(x.channels,x.rate,x.sr);
  self.postMessage({id:x.id,channels},channels.map(a=>a.buffer));
 }catch{self.postMessage({id:x.id,error:true});}
};
