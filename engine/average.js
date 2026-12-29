// SPDX-License-Identifier: GPL-3.0-or-later
// Media mobile centrata di FC e RMSSD: un calcolo per il disegno, gli originali restano come sono.

// Oltre questa interruzione della registrazione la media non passa.
const GAP=5000;
// Il cursore la chiede a ogni movimento: si ricalcola solo se cambiano i tratti letti.
const done=new WeakMap();

// Il canale con i valori mediati su ms millisecondi, NaN se i campioni validi non coprono almeno metà finestra.
export function movingAverage(channel,ms){
 const {segments}=channel,first=segments[0];
 if(!first)return channel;
 let held=done.get(first)?.get(ms);
 if(!held||held.from.length!==segments.length||held.from.some((s,i)=>s!==segments[i])){
  held={from:[...segments],segments:average(segments,ms)};
  if(!done.has(first))done.set(first,new Map());
  done.get(first).set(ms,held);
 }
 // line: anche gli R-R, che da soli sono punti, mediati sono una linea.
 return {...channel,line:true,segments:held.segments};
}

function average(segments,ms){
 const out=segments.map(s=>({...s,values:new Float64Array(s.values.length).fill(NaN),quality:new Uint8Array(s.values.length).fill(1)}));
 // Tutti i campioni in ordine di tempo: center è l'istante, o la metà della finestra RMSSD.
 const all=segments.flatMap((s,n)=>Array.from(s.times,(from,i)=>{const to=s.ends?.[i]??from;return {from,to,center:(from+to)/2,n,i};}))
  .sort((a,b)=>a.from-b.from);
 for(let start=0,end=1;start<all.length;start=end++){
  for(let reach=all[start].to;end<all.length&&all[end].from-reach<=GAP;end++)reach=Math.max(reach,all[end].to);
  // Quanto tempo copre ogni campione valido: fino al successivo, altrimenti il suo periodo. Due registrazioni
  // negli stessi istanti non contano doppio. La FC non arriva esattamente ogni secondo: vale fino a mezzo periodo in più.
  for(let at=end-1,next=Infinity;at>=start;at--){
   const sample=all[at],s=segments[sample.n];
   sample.value=s.quality[sample.i]?s.values[sample.i]:NaN;
   if(!Number.isFinite(sample.value))continue;
   const period=s.dt*1000,gap=next-sample.from;
   sample.cover=gap<=(s.ends?1:1.5)*period?gap:period;next=sample.from;
  }
  let low=start,high=start,sum=0,count=0,covered=0;
  const add=({value,cover},sign)=>{if(Number.isFinite(value)){sum+=sign*value;count+=sign;covered+=sign*cover;}};
  for(let at=start;at<end;at++){
   const {center,n,i}=all[at];
   while(high<end&&all[high].center<=center+ms/2)add(all[high++],1);
   while(all[low].center<center-ms/2)add(all[low++],-1);
   // Il margine assorbe gli arrotondamenti delle somme.
   if(count&&covered>=ms/2-1e-3)out[n].values[i]=sum/count;
  }
 }
 return out;
}
