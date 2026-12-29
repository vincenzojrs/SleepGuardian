// SPDX-License-Identifier: GPL-3.0-or-later
// Medie delle ultime 14 notti, confrontate con le 14 prima e con il solito (SG-50).
const DAY=86400000,SPAN=14,USUAL=90,MIN_PERIOD=7,MIN_USUAL=30;
const METRICS=['events','leak','usage','pressure','flow','glasgow'];

const perNight={events:r=>r.usage>0&&Number.isFinite(r.apnea)&&Number.isFinite(r.hypopnea)?(r.apnea+r.hypopnea)/r.usage:null};
for(const key of METRICS.slice(1))perNight[key]=r=>Number.isFinite(r[key])?r[key]:null;

const sum=values=>values.reduce((a,b)=>a+b,0);
function period(rows,key){
 const counted=rows.filter(r=>perNight[key](r)!==null);
 // Eventi per ora: totale su totale. La media dei rapporti notturni darebbe un altro numero.
 const value=!counted.length?null:key==='events'?sum(counted.map(r=>r.apnea+r.hypopnea))/sum(counted.map(r=>r.usage)):sum(counted.map(r=>r[key]))/counted.length;
 return {value,nights:counted.length};
}
function percentile(sorted,p){
 const x=(sorted.length-1)*p,a=Math.floor(x);
 return sorted[a]+(sorted[Math.ceil(x)]-sorted[a])*(x-a);
}

// rows: {key, usage, apnea, hypopnea, leak, pressure, flow, glasgow}, in ordine di data. null: assente. glasgow undefined: in calcolo.
export function recap(rows){
 const to=rows.at(-1)?.key??null,end=Date.parse(to);
 const day=ago=>new Date(end-ago*DAY).toISOString().slice(0,10);
 // Le notti da from a until giorni prima dell'ultima, estremi compresi.
 const between=(from,until)=>to===null?[]:rows.filter(r=>r.key>=day(until)&&r.key<=day(from));
 const current=between(0,SPAN-1),previous=between(SPAN,2*SPAN-1),usual=between(SPAN,SPAN+USUAL-1);
 const metrics=Object.fromEntries(METRICS.map(key=>{
  const {value,nights}=period(current,key);
  const waiting=key==='glasgow'?[...current,...usual].filter(r=>r.glasgow===undefined).length:0;
  const found={value,nights,waiting,prev:null,usual:null,verdict:null};
  if(waiting)return [key,found];
  const before=period(previous,key),values=usual.map(perNight[key]).filter(v=>v!==null).sort((a,b)=>a-b);
  if(nights>=MIN_PERIOD&&before.nights>=MIN_PERIOD)found.prev=before.value;
  if(values.length>=MIN_USUAL)found.usual=[percentile(values,.1),percentile(values,.9)];
  if(found.usual&&nights>=MIN_PERIOD){
   // Gli estremi sono compresi: la tolleranza assorbe gli arrotondamenti della media.
   const [lo,hi]=found.usual;
   found.verdict=value>hi+1e-9?'more':value<lo-1e-9?'less':'same';
  }
  return [key,found];
 }));
 return {from:to===null?null:day(SPAN-1),to,nights:current.length,metrics};
}
