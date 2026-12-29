// SPDX-License-Identifier: GPL-3.0-or-later
// La colonna accanto al Recap (SG-53): la notte scelta, o l'ultima, senza aprirla.
import {createClient} from './night.js';
import {eventGroups} from './events.js';
import {createEventSymbol} from './symbols.js';
import {METRICS} from './latest.js';
import {number,dateTitle,nightSummary} from './format.js';

const $=id=>document.getElementById(id);
const CURVES={leak:['Leak.2s','PRS1.TotalLeak'],pressure:['Press.2s','PRS1.Pressure']};
const WIDTH=200,HEIGHT=36;

const make=(tag,className,...content)=>{const e=document.createElement(tag);if(className)e.className=className;e.append(...content);return e;};
const svg=(tag,attributes)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attributes))e.setAttribute(k,v);return e;};

// Il tracciato di una finestra di segnale: minimo e massimo per colonna, o i campioni.
function path({lo,hi,extremes,segments},start,end){
 const y=v=>HEIGHT-2-(hi>lo?(v-lo)/(hi-lo):.5)*(HEIGHT-4),x=t=>(t-start)/(end-start)*WIDTH;
 let d='';
 if(extremes)for(let i=0,pen=false;i<extremes.length/2;i++){
  const low=extremes[2*i];
  if(Number.isNaN(low)){pen=false;continue;}
  d+=`${pen?'L':'M'}${i} ${y(low)}L${i} ${y(extremes[2*i+1])}`;pen=true;
 }else for(const s of segments){
  let pen=false;
  s.values.forEach((v,i)=>{
   if(!Number.isFinite(v)){pen=false;return;}
   const at=s.start+i*s.dt*1000;
   d+=`${pen?'L':'M'}${x(at)} ${y(v)}`;pen=true;
   if(s.step)d+=`L${x(at+s.dt*1000)} ${y(v)}`;
  });
 }
 return d;
}

// onOpen(key,note): si apre la notte, note: per scriverci. onSelect(key): si passa a un'altra notte.
export function createLastNight({archive,onOpen,onSelect}){
 const ask=createClient(),host=$('last-night-column'),body=$('column-body');
 let view=null,reading=new AbortController(),shown='';
 const open=$('open-night'),write=$('column-note'),previous=$('column-previous'),next=$('column-next'),more=$('column-more');
 open.onclick=()=>onOpen(view.key,false);
 write.onclick=()=>onOpen(view.key,true);
 previous.onclick=()=>step(-1);
 next.onclick=()=>step(1);
 function step(by){
  const i=view.keys.indexOf(view.key);
  onSelect(view.keys[i+by]);
  // Il pulsante premuto si può essere spento: il fuoco va sull'altro.
  if((by<0?previous:next).disabled)(by<0?next:previous).focus();
 }

 function usual(key,found){
  if(!found?.usual)return '';
  const [lo,hi]=found.usual;
  return `Di solito tra ${METRICS[key].plain(lo)} e ${METRICS[key].plain(hi)}`;
 }
 function block(key){
  const {row,metrics}=view,m=METRICS[key],v=key==='events'?row.usage>0&&row.apnea!==null&&row.hypopnea!==null?(row.apnea+row.hypopnea)/row.usage:null:row[key]??null;
  const value=v===null?v===undefined?'in calcolo':'non disponibile':m.plain(v)+(m.unit?' '+m.unit:'');
  const e=make('section','column-metric',make('header','',make('span','',key==='leak'&&view.philips?'Perdite totali':m.name),make('b','column-value',value)),make('div','column-mini'),make('p','ap-nota',usual(key,metrics[key])));
  e.dataset.metric=key;
  return e;
 }

 const mini=name=>body.querySelector(`[data-metric="${name}"] .column-mini`);
 function tracks(name,origin,end,intervals){
  if(!(end>origin))return;
  mini(name)?.replaceChildren(make('div','column-track',...intervals.map(([a,b])=>{
   const i=make('i');i.style.left=(a-origin)/(end-origin)*100+'%';i.style.width=(b-a)/(end-origin)*100+'%';return i;
  })));
 }
 // Orari, tratti, sorgenti e nota: senza leggere originali.
 async function summary({key,night},signal){
  const linked=(await archive().getSourceNights())[key]??[];
  if(signal.aborted)return;
  const origin=night.intervals[0]?.[0],end=night.intervals.at(-1)?.[1];
  body.querySelector('.column-summary').textContent=nightSummary({usage:night.usage,origin,end,intervals:night.intervals,
   polar:linked.filter(n=>n==='Polar'),sensors:linked.filter(n=>n!=='Polar')});
  tracks('usage',origin,end,night.intervals);
  const notes=await archive().getAnnotations(key);
  if(!signal.aborted&&notes.length){
   const first=notes[0],more=notes.length-1;
   body.querySelector('.column-note').replaceChildren(make('b','','Nota '),first.title||first.text||'senza testo',...more?[` (e ${more===1?'un\'altra':'altre '+number(more)})`]:[]);
  }
 }
 // Eventi e curve stanno negli originali: si leggono solo se richiesti, in un worker che prima non esiste. Il Recap si apre senza.
 async function details(key,signal){
  const found=await ask(signal,'getNight',key),{origin,end,events}=found;
  // Ciò che non si è letto si dice: senza, un elenco a metà sembrerebbe completo.
  if(found.missing.length||found.gaps.length||found.partialEvents)body.querySelector('.column-partial').textContent='Dati incompleti: apri la notte per i dettagli.';
  if(!(end>origin))return;
  if(events)mini('events')?.replaceChildren(...eventGroups(events).map(({type,label,count})=>make('div','column-events',make('span','',`${label} ${number(count)}`),
   make('div','column-track',...events.filter(e=>e.text===type).map(e=>{const s=createEventSymbol(type);s.style.left=(e.time-origin)/(end-origin)*100+'%';return s;})))));
  for(const [metric,labels] of Object.entries(CURVES)){
   const target=mini(metric),channel=found.channels.find(c=>labels.includes(c.label));
   if(!target||!channel)continue;
   const window=await ask(signal,'getSignalWindow',key,channel.label,origin,end,WIDTH);
   if(window.lo===null)continue;
   const picture=svg('svg',{viewBox:`0 0 ${WIDTH} ${HEIGHT}`,preserveAspectRatio:'none','aria-hidden':'true'});
   picture.append(svg('path',{d:path(window,origin,end)}));
   target.replaceChildren(make('span','column-range',make('span','',number(window.hi,1)),make('span','',number(window.lo,1))),picture);
  }
 }
 const failed=(signal)=>e=>{if(!signal.aborted)body.querySelector('.column-summary').textContent=`Notte non letta. ${e.message}`;};
 // Chiesti una volta, valgono anche per le notti scelte dopo, finché la pagina è aperta.
 let detailed=false;
 more.onclick=()=>{
  detailed=true;more.hidden=true;
  details(view.key,reading.signal).catch(failed(reading.signal));
  // Il pulsante sparisce: il fuoco va su quello che apre la notte.
  open.focus();
 };

 return {
  // keys: le notti in ordine; key e night: quella da mostrare, dal catalogo; row e metrics: come in latest.js; chosen: le metriche scelte; version cambia quando i dati vanno riletti.
  show(next_){
   view=next_;
   host.hidden=!view;
   if(!view){reading.abort();shown='';return;}
   const {key,keys,chosen,version}=view,i=keys.indexOf(key);
   host.querySelector('.ap-sezione').textContent=key===view.latest?'Ultima notte':'Notte scelta';
   previous.disabled=i<=0;next.disabled=i===keys.length-1;
   open.disabled=write.disabled=false;
   const signature=JSON.stringify([key,version,chosen,chosen.map(name=>[view.row[name],view.metrics[name]?.usual])]);
   if(signature===shown)return;
   shown=signature;
   reading.abort();const {signal}=reading=new AbortController();
   body.replaceChildren(make('h3','',dateTitle(key)),make('p','column-summary ap-nota'),...chosen.map(block),make('p','column-note'),make('p','column-partial ap-nota'));
   more.hidden=detailed;
   summary(view,signal).then(()=>detailed&&details(key,signal)).catch(failed(signal));
  }
 };
}
