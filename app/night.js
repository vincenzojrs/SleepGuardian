// SPDX-License-Identifier: GPL-3.0-or-later
// Vista di una notte: richieste al worker, zoom, cursore, eventi, scelta e ordine dei segnali.
import {createPlot,settle} from './plot.js';
import {createGlasgowPlot,chosen} from './glasgow-plot.js';
import {createNotes} from './notes.js';
import {createEventList} from './event-list.js';
import {createStrip} from './strip.js';
import {number,duration,clock,timeSpan,dateTitle,dateLong,datePrep,unitName,glasgowText,shiftText,sensorName,eventTip,annotationName,nightSummary,NAMES} from './format.js';
import {createEventSymbol} from './symbols.js';
import {iconSvg,createSelector,beside} from './ui.js';
import {offsetText,clockText,milliseconds} from './alignment.js';
import {settingRows,rawRows} from './settings.js';
import {COMPONENTS} from '../engine/glasgow.js';
import {removeEmpty} from '../engine/export.js';
import {GROUPS,groupOf,groupNote} from './groups.js';
import {movingAverages} from '../engine/polar.js';

const $=id=>document.getElementById(id);
// Un grafico tra i segnali, ma calcolato dal flusso: non ha campioni né CSV.
const GLASGOW='glasgow';
const STORE='sleep-guardian:night',FIRST=['Flow.40ms','Press.2s','Leak.2s','FlowLim.2s',GLASGOW,'PRS1.Flow','PRS1.Pressure','PRS1.TotalLeak','polar:ecg','polar:hr','polar:rr','polar:hrv'],SHORTEST=200;
// Come nella v1: oltre dieci minuti l'ECG non si legge.
const ECG_LIMIT=600000;
// Sopra la pressione si disegna l'EPAP, come nella v1.
const EPAP='EprPress.2s',PRESSURES={'Press.2s':'IPAP','Press.40ms':'Pressione'};
// Le finestre della media mobile. Un valore RMSSD copre già 5 minuti: le sue sono più lunghe.
const BEATS=[[0,'Nessuna'],[60000,'1 minuto'],[300000,'5 minuti']];
const AVERAGES={'polar:hr':BEATS,'polar:rr':BEATS,'polar:hrv':[[0,'Nessuna'],[900000,'15 minuti'],[1500000,'25 minuti']]};
const averages=saved=>Object.fromEntries(Object.entries(AVERAGES).map(([name,list])=>[name,list.some(([ms])=>ms===saved?.[name])?saved[name]:0]));
const nameOf=label=>NAMES[label]??(label.startsWith('sensor:')?sensorName(label):label);
const item=text=>{const li=document.createElement('li');li.append(text);return li;};
export const row=(tag,values)=>{const tr=document.createElement('tr');tr.append(...values.map(v=>{const cell=document.createElement(tag);cell.textContent=v;return cell;}));return tr;};
const GROUP_NAMES={respiro:'Respiro',cuore:'Cuore',sensori:'Sensori'};
function button(text,label,onclick){const b=document.createElement('button');b.type='button';b.className='ap-btn';b.textContent=text;if(label)b.ariaLabel=label;b.onclick=onclick;return b;}

function saved(){
 try{
  const {shown,order,glasgow,average}=JSON.parse(localStorage.getItem(STORE));
  // Le scelte salvate possono non conoscere i segnali iniziali dell'altra marca.
  if(Array.isArray(shown)&&Array.isArray(order)){const added=FIRST.filter(l=>!order.includes(l));return {shown:new Set([...shown,...added]),order:[...order,...added],choice:chosen(glasgow),average:averages(average)};}
 }catch{}
 return {shown:new Set(FIRST),order:[...FIRST],choice:chosen(),average:averages()};
}

// Domande al worker. Una annullata non risponde più, neanche se la risposta era già in viaggio.
export function createClient(){
 const waiting=new Map();let worker=null,last=0;
 function start(){
  worker=new Worker(new URL('night-worker.js',import.meta.url),{type:'module'});
  worker.onmessage=({data:{id,result,error,progress}})=>{const w=waiting.get(id);if(progress!==undefined)return w?.progress?.(progress);waiting.delete(id);if(error!==undefined)w?.reject(Error(error));else w?.resolve(result);};
  worker.onerror=e=>{worker.terminate();worker=null;for(const w of waiting.values())w.reject(Error(e.message||'Lettura della notte non avviata.'));waiting.clear();};
 }
 // Un'ultima funzione tra gli argomenti riceve l'avanzamento.
 return (signal,method,...args)=>new Promise((resolve,reject)=>{
  if(signal.aborted)return reject(signal.reason);
  const progress=typeof args.at(-1)==='function'?args.pop():null;
  if(!worker)start();
  const id=++last,cancel=()=>{if(waiting.delete(id)){worker?.postMessage({cancel:id});reject(signal.reason);}};
  // A risposta arrivata non si ascolta più: il cursore fa molte domande nella stessa notte.
  const ending=settle=>value=>{signal.removeEventListener('abort',cancel);settle(value);};
  waiting.set(id,{progress,resolve:ending(resolve),reject:ending(reject)});worker.postMessage({id,method,args});
  signal.addEventListener('abort',cancel);
 });
}

// Le schede del pannello: la scelta resta passando da una notte all'altra.
const STATS=[['min','Minimo'],['med','Mediana'],['p95','95%'],['p995','99,5%'],['mean','Media']];
const SPANS=[['all','Notte intera'],['3600','1 ora'],['600','10 minuti'],['300','5 minuti'],['120','2 minuti'],['30','30 secondi'],['10','10 secondi']];
const TABS=[['eventi','Eventi'],['numeri','Numeri'],['regolazioni','Regolazioni'],['note','Note']];

export function createNight({archive,onClose,glasgow,onHide,onExclude,onAlign}){
 const showTab=chosen=>{for(const [name] of TABS)$('panel-'+name).hidden=name!==chosen;};
 const tabs=createSelector({id:'night-tabs',label:'Dettagli della notte',options:TABS,value:'eventi',onChange:showTab});
 document.querySelector('.night-side').prepend(tabs);
 const ask=createClient(),{shown,order,choice,average}=saved(),cards=new Map();
 let keys=[],key=null,night=null,view=null,history=[],opening=new AbortController(),drawing=new AbortController(),cursor=null,answered=null,asking=false,figured,turn=0,dragged=null,width=0,marks=[];
 // I gruppi chiusi: la scelta vale finché la pagina è aperta.
 const closed=new Set();
 let menus=0;
 // Un istante si guarda nei due minuti attorno, come un evento.
 const goNote=(start,end)=>{if(view)end>start?go(start,end-start):go(start-60000,120000);};
 const strip=createStrip({root:$('strip'),go:goNote});
 // Il punto fissato con un clic, e la scelta della nota in corso.
 let pinned=null,draft=null;
 // In basso, sempre in vista: non sposta le curve che si stanno cliccando.
 function pinBar(){
  $('pin-bar').hidden=pinned===null&&!draft;$('pin-note').hidden=pinned===null;$('draft-note').hidden=!draft;
  if(pinned!==null)$('pin-note').textContent=`Annota alle ${clock(pinned)}`;
  if(draft)$('draft-note').textContent=`Nota in corso: ${timeSpan(draft)}`;
 }
 function pin(time){pinned=time;cursor=time;pinBar();follow();}
 $('pin-note').onclick=()=>notes.add(pinned,pinned);
 const notes=createNotes({archive,go:goNote,onOpen(){tabs.value='note';showTab('note');if(pinned!==null)pin(null);},
  onDraft(range){draft=range;pinBar();for(const {plot} of cards.values())plot.draft(range);},
  onChange(list){marks=list;strip.notes(list);for(const {plot} of cards.values())plot.notes(list);}});

 $('zoom-bar').prepend(createSelector({id:'span',label:'Durata',options:SPANS,value:'all',onChange:value=>go(view.start,value==='all'?Infinity:value*1000)}));
 const eventList=createEventList({go:time=>view&&go(time-60000,120000)});

 const labels=()=>{
  const list=[...new Set([...night.channels.map(c=>c.label),...Object.keys(night.stats)])];
  return [...list,...list.includes('Flow.40ms')?[GLASGOW]:[]];
 };
 const rank=label=>{const i=order.indexOf(label);return i<0?order.length:i;};
 const ordered=()=>labels().sort((a,b)=>rank(a)-rank(b));
 const chosen=()=>ordered().filter(label=>shown.has(label));
 const visible=()=>chosen().filter(label=>!closed.has(groupOf(label)));
 // Da dove vengono i dati di un gruppo.
 const SOURCES={respiro:()=>'scheda SD',cuore:()=>'fascia Polar',sensori:()=>[...new Set(night.sensors.map(r=>r.source.name))].join(', ')};
 const pressures=name=>PRESSURES[name]&&labels().includes(EPAP);
 // Il nome sopra la curva: con l'EPAP sovrapposta è la pressione di tutte e due.
 const heading=name=>pressures(name)?'Pressione':nameOf(name);
 // L'etichetta con cui l'archivio dà la media scelta per una curva, o null.
 // Le medie di PolarPAP (pack) valgono per la notte aperta, e un cambio a mano (manual) finché si resta lì:
 // la scelta abituale (average) non si tocca.
 let pack={},manual={};
 const meanMs=name=>manual[name]??pack[name]??average[name];
 const averaged=name=>meanMs(name)?`${name}~${meanMs(name)}`:null;
 function packaged(){
  pack={};
  for(const {session} of night.polar)for(const [kind,ms] of Object.entries(movingAverages(session)))pack['polar:'+kind]??=ms;
  // Un reimport può togliere una media del pacchetto: con lei il cambio a mano, che coprirebbe la scelta abituale.
  for(const name of Object.keys(manual))if(!(name in pack))delete manual[name];
  for(const [name,card] of cards)averaging(name,card);
 }
 // Le voci della media nel menu: un'ampiezza del pacchetto fuori elenco si aggiunge.
 function averaging(name,{menu,actions}){
  if(!AVERAGES[name])return;
  for(const old of menu.querySelectorAll('[data-average]'))old.remove();
  const list=[...AVERAGES[name]],ms=pack[name];
  if(ms&&!list.some(([v])=>v===ms))list.push([ms,ms%60000?`${number(ms/1000)} secondi`:`${number(ms/60000)} minuti`]);
  list.sort(([a],[b])=>a-b);
  const heading=document.createElement('small');heading.dataset.average='';heading.textContent='Media mobile';
  const options=list.map(([value,text])=>{
   const option=button(text,`Media mobile ${text}: ${nameOf(name)}`,()=>{
    if(pack[name])manual[name]=value;else{average[name]=value;save();}
    for(const other of options)other.ariaPressed=String(other===option);
    menu.hidePopover();actions.focus();draw();
   });
   option.className='';option.dataset.average='';option.ariaPressed=String(meanMs(name)===value);
   return option;
  });
  menu.append(heading,...options);
 }
 // I segnali da chiedere: quelli scelti, l'EPAP da sovrapporre e le medie.
 const needed=list=>[...new Set([...list.filter(name=>name!==GLASGOW),...(list.some(pressures)?[EPAP]:[]),...list.map(averaged).filter(Boolean)])];
 // Un segnale che c'era all'import e di cui ora non si legge nessun originale.
 const lost=name=>name!==GLASGOW&&!night.channels.some(c=>c.label===name);
 const unitOf=name=>name===GLASGOW?'0-9':(night.channels.find(c=>c.label===name)??night.stats[name]).unit;
 const save=()=>{try{localStorage.setItem(STORE,JSON.stringify({shown:[...shown],order,glasgow:choice,average}));}catch{}};

 // La registrazione che si sta correggendo: {id, from: il pulsante, turn}. held: lo zoom da ritrovare dopo.
 let aligning=null,held=null;
 async function apply(id,options){
  held=view;
  await onAlign(id,options);
  held=null;
 }
 function closeAlignment(){
  const from=aligning?.from;aligning=null;$('align').hidden=true;
  return from;
 }
 async function lookAlignment(){
  const mine=aligning,turn=++mine.turn,{signal}=opening,offset=milliseconds($('align-offset'));
  $('align-confirm').disabled=true;
  let found;
  try{found=await ask(signal,'previewAlignment',mine.id,offset);}
  catch(e){if(!signal.aborted&&aligning===mine&&turn===mine.turn)$('align-times').textContent=e.message;return;}
  if(signal.aborted||aligning!==mine||turn!==mine.turn)return;
  const {start,end,zone,shift,nights,night:best}=found;
  const chosen=nights.some(n=>n.key===key)?key:best;
  $('align-times').textContent=[`Orologio del ventilatore: dalle ${clock(start)} alle ${clock(end)}`,`fuso ${zone}`,shiftText(shift),offsetText(offset),
   nights.length?'':'con questo scarto nessuna notte si sovrappone'].filter(Boolean).join(' · ');
  $('align-night').replaceChildren(...nights.map(n=>new Option(`${dateLong(n.key)} · in comune circa ${duration(n.overlapSeconds/3600)}`,n.key,n.key===chosen,n.key===chosen)));
  $('align-confirm').disabled=!nights.length;
 }
 function correct(recording,name,from){
  aligning={id:recording.id,from,turn:0};
  $('align-legend').textContent=`Correggere l'orario di ${name}`;
  $('align-offset').value=recording.offset/1000;$('align-night').replaceChildren();$('align-times').textContent='';
  $('align').hidden=false;$('align-offset').focus();
  lookAlignment();
 }
 // Di nuovo i tempi iniziali: nella notte aperta se si sovrappone ancora, altrimenti in quella proposta.
 async function restore(recording){
  const {signal}=opening;
  let found;
  try{found=await ask(signal,'previewAlignment',recording.id,0);}
  catch(e){if(!signal.aborted)$('night-status').textContent=e.message;return;}
  if(signal.aborted)return;
  if(!found.nights.length)return void($('night-status').textContent='Con i tempi iniziali nessuna notte si sovrappone: non è cambiato nulla.');
  const target=found.nights.some(n=>n.key===key)?key:found.night;
  if(confirm(`Ripristinare i tempi iniziali${target===key?'':` e spostare la registrazione alla notte ${datePrep('del',target)}`}?`))apply(recording.id,{offset:0,night:target});
 }
 // I comandi sull'orario di una registrazione, accanto a "Nascondi".
 function timing(li,recording,name){
  const correcting=button('Correggi l\'orario',`Correggi l'orario di ${name}`,()=>correct(recording,name,correcting));
  li.append(correcting);
  if(recording.offset)li.append(' ',button('Ripristina i tempi iniziali',`Ripristina i tempi iniziali di ${name}`,()=>restore(recording)));
  li.append(' ');
 }

 // same: la stessa notte si rilegge, e il modulo di una nota non si tocca.
 function wipe(same){
  opening.abort();drawing.abort();closeAlignment();
  if(!same)pinned=null;
  night=view=answered=null;cursor=pinned;history=[];pinBar();
  notes.clear();$('note-add').hidden=true;
  if(!same){notes.close();$('night-notes').hidden=true;}
  for(const {plot,csv,block} of cards.values()){block(null);plot.clear();csv?.clear();}
  $('night-body').hidden=true;$('curve-legend').replaceChildren();$('night-summary').textContent='';$('night-problems').replaceChildren();
  $('night-stats').hidden=true;$('stats-empty').hidden=true;eventList.clear();strip.clear();$('night-glasgow').hidden=true;$('night-polar').hidden=true;$('night-sensors').hidden=true;$('annotations').hidden=true;clearSettings('');
 }
 async function open(wanted,focus=true,keep=null){
  const same=wanted===key;
  if(!same&&!notes.leave()){if(focus)$('night-title').focus();return false;}
  wipe(same);key=wanted;
  if(!same)manual={};
  const {signal}=opening=new AbortController(),i=keys.indexOf(key);
  $('night').hidden=false;$('night-title').textContent=dateTitle(key);if(focus)$('night-title').focus();
  $('night-previous').disabled=i<=0;$('night-next').disabled=i===keys.length-1;
  $('night-status').textContent='Lettura della notte.';
  try{night=await ask(signal,'getNight',key);}
  catch(e){if(!signal.aborted)$('night-status').textContent=e.message;return;}
  describe();
  stats();
  figures();
  packaged();
  band();
  sensors();
  annotations();
  eventList.show(night.events,night.partialEvents);
  $('night-notes').hidden=$('note-add').hidden=false;notes.open(night);
  if(labels().length&&night.origin!==null){
   $('night-body').hidden=false;
   meet();arrange();strip.show(night);
   (keep?go(keep.start,keep.end-keep.start,false):go(night.origin,night.end-night.origin,false)).then(()=>{settings(signal);breaths(signal);});
  }else settings(signal);
 }
 function describe(){
  const {channels,missing,gaps}=night;
  $('night-summary').textContent=nightSummary(night);
  $('night-status').textContent=channels.length?'':missing.length||gaps.length?'Nessun segnale leggibile per questa notte.':'Di questa notte c\'è solo il riepilogo: nessun segnale da mostrare.';
  $('night-problems').replaceChildren(...missing.map(({path,message})=>item(`Originale non letto: ${path}. ${message}`)),
   // Per Philips non si sa se il flusso di quelle ore ci fosse.
   ...gaps.map(([a,b])=>item(night.vendor==='Philips'?`Dati non disponibili dalle ${clock(a)} alle ${clock(b)}.`:`Dati mancanti dalle ${clock(a)} alle ${clock(b)}: all'import c'erano.`)),
   ...night.unsummarized.map(([a,b])=>item(`Registrazione senza riepilogo dalle ${clock(a)} alle ${clock(b)}: non conta nell'uso.`)));
 }
 function band(){
  $('night-polar').hidden=!night.polar.length;
  $('polar-list').replaceChildren(...night.polar.map(recording=>{
   const {id,start,end,zone,shift,summary,offset,change}=recording,name=`la registrazione delle ${clock(start)}`;
   const li=item([`${clock(start)} - ${clock(end)}`,`fuso ${change?.zone??zone}`,shiftText(shift),offsetText(offset),clockText(change),`FC media ${number(summary.meanHR)} bpm`,
    `RMSSD media ${number(summary.meanRMSSD)} ms`,`in comune con il ventilatore circa ${duration(summary.overlapSeconds/3600)}`].filter(Boolean).join(' · ')+' ');
   timing(li,recording,name);
   li.append(button('Nascondi',`Nascondi ${name}`,()=>{if(confirm('Nascondere questa registrazione Polar? Gli originali restano nell\'archivio.'))onHide(id);}));
   return li;
  }));
 }
 // Un canale mai visto compare già scelto.
 function meet(){
  const added=labels().filter(l=>l.startsWith('sensor:')&&!order.includes(l));
  if(!added.length)return;
  for(const label of added){order.push(label);shown.add(label);}
  save();
 }
 function sensors(){
  $('night-sensors').hidden=!night.sensors.length;
  $('sensor-list').replaceChildren(...night.sensors.map(recording=>{
   const {id,start,end,zone,shift,source,anchor,channels,events,warnings,offset,change,pauses={count:0,list:[]}}=recording,name=`${source.name} delle ${clock(start)}`;
   const origin=anchor.kind==='manual'?'ora inserita a mano':anchor.deviationMs?`le due ore del logger differiscono di ${number(anchor.deviationMs)} ms`:'';
   const summary=channels.map(c=>`${c.name}: media ${number(c.summary.mean)} ${unitName(c.unit)}`+(c.summary.excluded?`, ${number(c.summary.excluded)} campioni esclusi`:'')+(c.problemCount?`, ${number(c.problemCount)} righe scartate o illeggibili`:''));
   const more=pauses.count>pauses.list.length?`pause: ${number(pauses.count)}, in elenco le prime ${number(pauses.list.length)}`:'';
   const li=item([source.name,`${clock(start)} - ${clock(end)}`,`fuso ${change?.zone??zone}`,shiftText(shift),offsetText(offset),clockText(change),origin,...summary,more,...warnings].filter(Boolean).join(' · ')+' ');
   timing(li,recording,name);
   li.append(button('Nascondi',`Nascondi ${name}`,()=>{if(confirm('Nascondere questa registrazione? Gli originali restano nell\'archivio.'))onHide(id);}));
   // Eventi e pause, in ordine di tempo: ognuno porta ai due minuti attorno.
   const jumps=[...events.map(e=>[e.time,eventTip(e),e.type]),...pauses.list.map(p=>[p.start,`${clock(p.start)} · pausa di ${number((p.end-p.start)/1000)} s`])].sort(([a],[b])=>a-b);
   if(jumps.length){
    const list=document.createElement('ul');list.className='sensor-events';
    list.append(...jumps.map(([time,text,type])=>item(marked(button(text,'',()=>go(time-60000,120000)),type))));
    li.append(list);
   }
   return li;
  }));
 }
 // Il simbolo del tipo davanti al testo; le pause non ne hanno.
 function marked(element,type){if(type!==undefined)element.prepend(createEventSymbol(type));return element;}
 // Gli eventi del ventilatore stanno su tutti i grafici, quelli di un sensore solo sui suoi.
 const marksOf=name=>name.startsWith('polar:')?annotationsOf():night.sensors.filter(r=>r.channels.some(c=>name===`sensor:${c.unit}:${c.name}`)).flatMap(r=>r.events)
  .map(e=>e.end===undefined?e:{...e,duration:(e.end-e.time)/1000});
 // Quelle di PolarPAP stanno su tutte le curve Polar, nella forma degli eventi. noise: segnato da solo, senza linea.
 const annotationsOf=()=>night.polar.flatMap(r=>r.events??[]).sort((a,b)=>a.time-b.time)
  .map(({time,end,type,note})=>({time,text:annotationName(type),note,noise:type==='noise',...(end!==undefined&&{duration:(end-time)/1000})}));
 function annotations(){
  const list=annotationsOf();
  $('annotations').hidden=!list.length;
  $('annotation-list').replaceChildren(...list.map(({time,text,note,duration})=>{
   const span=(className,content)=>Object.assign(document.createElement('span'),{className,textContent:content});
   const b=button('','',()=>outside(time)??go(time-60000,120000));
   b.removeAttribute('aria-label');b.className='event-row';
   b.replaceChildren(createEventSymbol(text),span('event-name',note?`${text} · ${note}`:text),' ',span('event-time',clock(time)),' ',span('event-duration',duration?`${number(duration)} s`:''));
   return item(b);
  }));
 }
 // Dal catalogo: la notte intera, qualunque sia lo zoom.
 function stats(){
  const list=Object.entries(night.stats),values=c=>$('stats-zeros').checked&&c.withoutZeros!==undefined?c.withoutZeros:c.all;
  $('night-stats').hidden=!list.length;$('stats-empty').hidden=!!list.length;
  $('stats').replaceChildren(...list.map(([name,c])=>{
   const table=document.createElement('table'),caption=table.createCaption(),body=table.createTBody();
   table.className='ap-tabella';caption.textContent=`${nameOf(name)} (${unitName(c.unit)})`;
   body.append(...STATS.map(([key,label])=>row('td',[label,number(values(c)?.[key])])));
   return table;
  }));
 }
 // Totale e componenti salvati. Si riscrivono quando arrivano.
 function figures(){
  const found=glasgow(key,night.revision),ok=found?.status==='ok';
  figured=found;
  $('night-glasgow').hidden=false;
  $('glasgow-note').textContent=glasgowNote(found);
  $('glasgow-parts').hidden=!ok;$('glasgow-breaths').hidden=true;$('glasgow-breaths-note').textContent='';
  $('glasgow').tBodies[0].replaceChildren(...ok?COMPONENTS.map(([name,label])=>row('td',[label,number(found.components[name])])):[]);
 }
 // I difetti di ogni inspirazione non sono salvati: si ricalcolano, dopo i grafici.
 async function breaths(signal){
  if(signal.aborted||figured?.status!=='ok')return;
  let found;
  try{found=await ask(signal,'getGlasgowDetail',key);}
  catch(e){found={reason:e.message};}
  if(signal.aborted)return;
  // Un import da un'altra scheda durante la lettura.
  const {stats,reason}=found.revision===undefined||found.revision===night.revision?found:{reason:glasgowNote({outdated:true})};
  $('glasgow-breaths').hidden=!stats;
  $('glasgow-breaths-note').textContent=stats?'':`Statistiche per respiro non disponibili: ${glasgowText(reason)}`;
  if(stats)$('glasgow-breaths').tBodies[0].replaceChildren(row('td',['Difetti per inspirazione',...['min','med','p95','p995','mean'].map(k=>number(stats[k]))]));
 }
 // Il riepilogo della notte, o perché manca.
 function glasgowNote(found){
  if(found?.outdated)return 'L\'archivio è cambiato in un\'altra scheda: ricarica la pagina per vedere Glasgow.';
  if(night.vendor==='Philips')return 'Glasgow non disponibile: richiede il flusso ResMed a 25 Hz, quello Philips è a 5 Hz.';
  if(found===null)return 'Glasgow non disponibile: '+glasgowText('High-resolution flow unavailable. Import BRP EDF data.');
  if(!found)return 'Glasgow in calcolo.';
  if(found.error)return 'Glasgow non calcolato. '+found.error;
  const warnings=found.warnings.map(glasgowText).join(' ');
  if(found.status!=='ok')return `Glasgow non disponibile: ${glasgowText(found.reason)} ${warnings}`.trim();
  return `Glasgow ${number(found.overall)} su 9 · ${number(found.inspirations)} inspirazioni · analizzate ${duration(found.seconds/3600)} di ${duration(night.usage)} di uso. ${warnings}`.trim();
 }
 function clearSettings(note){
  $('settings-note').textContent=note;$('raw-settings').hidden=true;
  for(const id of ['settings','raw-table'])$(id).tBodies[0].replaceChildren();
 }
 // Dopo i grafici, per non farli aspettare.
 async function settings(signal){
  if(signal.aborted)return;
  clearSettings('Lettura delle impostazioni.');
  let found;
  try{found=await ask(signal,'getSettings',key);}
  catch(e){if(!signal.aborted)clearSettings(`Impostazioni non lette. ${e.message}`);return;}
  if(!found)return clearSettings('Impostazioni non disponibili per questa notte.');
  $('settings-note').textContent=found.vendor!=='Philips'?'':(found.sessions.length>1?'Impostazioni dell\'ultima sessione: le altre sono nell\'elenco completo. ':'')
   +'Le perdite totali comprendono lo sfiato della maschera. La pressione Flex è una media, non un\'EPAP misurata.';
  $('settings').tBodies[0].replaceChildren(...settingRows(found).map(r=>row('td',r)));
  $('raw-table').tBodies[0].replaceChildren(...rawRows(found).map(r=>row('td',r)));
  $('raw-settings').hidden=false;
 }

 // Mette o toglie una curva.
 function toggle(name,on){
  shown[on?'add':'delete'](name);
  if(on)closed.delete(groupOf(name));
  save();arrange();draw();
 }
 // "Aggiungi una curva": quelle spente, gruppo per gruppo.
 function offer(){
  const off=labels().filter(name=>!shown.has(name)),menu=$('curve-menu');
  menu.replaceChildren(...GROUPS.flatMap(group=>{
   const names=off.filter(name=>groupOf(name)===group);
   if(!names.length)return [];
   const heading=document.createElement('small');heading.textContent=GROUP_NAMES[group];
   return [heading,...names.map(name=>{
    const item=button(nameOf(name),'',()=>{menu.hidePopover();toggle(name,true);card(name).actions.focus();});
    item.className='';item.value=name;item.removeAttribute('aria-label');
    return item;
   })];
  }));
  $('curve-add').disabled=!off.length;
 }
 // source prende il posto di target. Restano al loro posto anche i segnali che questa notte non ha.
 function move(source,target){
  if(!target||source===target||groupOf(source)!==groupOf(target))return;
  const all=[...new Set([...order,...ordered()])],to=all.indexOf(target);
  all.splice(all.indexOf(source),1);all.splice(to,0,source);order.splice(0,Infinity,...all);
  save();arrange();
 }
 // I due CSV di un grafico: le voci per il menu e, sotto la curva, avanzamento ed esito. L'esportazione finisce con la notte da cui è partita.
 function exporter(name){
  const bar=document.createElement('p'),note=document.createElement('span');
  bar.className='export';note.role='status';
  let stop=null;
  const run=async whole=>{
   const wanted=key,{signal}=opening,range=whole?[null,null]:[view.start,view.end];
   const file=`${wanted}_${nameOf(name)}_${whole?'intero':'finestra'}`.replace(/[^\p{L}\p{N}-]+/gu,'_')+'.csv';
   let handle=null;
   // Va chiesto subito, finché vale il clic.
   if(window.showSaveFilePicker){
    try{handle=await showSaveFilePicker({suggestedName:file,types:[{description:'CSV',accept:{'text/csv':['.csv']}}]});}
    catch(e){if(e.name!=='AbortError')note.textContent=e.message;return;}
    if(signal.aborted)return removeEmpty(handle);
   }
   stop=new AbortController();
   const both=AbortSignal.any([signal,stop.signal]);
   starters.forEach(b=>{b.disabled=true;});cancel.hidden=false;
   note.textContent='Scrittura del CSV.';
   try{
    const {rows,partial,blob}=await ask(both,'exportSignal',wanted,name,...range,handle,done=>{note.textContent=`Scrittura del CSV: ${Math.floor(done*100)}%.`;});
    if(blob){
     const link=document.createElement('a'),url=URL.createObjectURL(blob);
     link.href=url;link.download=file;link.click();
     setTimeout(()=>URL.revokeObjectURL(url),60000);
    }
    note.textContent=`CSV ${blob?'pronto':'salvato'}: ${number(rows)} righe.`+(partial?' Attenzione: mancano dati di questo segnale, il file può essere incompleto.':'');
   }catch(e){
    note.textContent=stop.signal.aborted?'Esportazione annullata.':!signal.aborted?`CSV non scritto. ${e.message}`:key===wanted?'Esportazione interrotta: la notte è stata riletta.':'';
   }
   starters.forEach(b=>{b.disabled=false;});cancel.hidden=true;
  };
  const starters=[['CSV della finestra',false],['CSV del segnale intero',true]].map(([text,whole])=>button(text,`${text}: ${nameOf(name)}`,()=>run(whole)));
  const cancel=button('Annulla',`Annulla l'esportazione: ${nameOf(name)}`,()=>stop.abort());
  cancel.hidden=true;
  bar.append(cancel,note);
  return {bar,starters,busy:()=>!cancel.hidden,clear(){note.textContent='';}};
 }
 function card(name){
  if(cards.has(name))return cards.get(name);
  const element=document.createElement('section'),header=document.createElement('header'),title=document.createElement('h3'),handle=document.createElement('span');
  const handlers={onZoom:(from,to)=>go(from,to-from),onPan:start=>go(start,view.end-view.start,false),onCursor:time=>{if(pinned===null){cursor=time;follow();}},onNote:time=>notes.add(time,time),
   selecting:notes.editing,onSelect:notes.select,onClick:time=>notes.editing()?notes.select(time,time):pin(time),name:nameOf(name),
   // A punto fissato i tasti spostano il punto.
   onStep(next){const time=next(pinned??cursor);if(pinned!==null)pin(time);else{cursor=time;follow();}}},plot=name===GLASGOW?createGlasgowPlot({...handlers,choice,onChoice(){save();drawGlasgow();}}):createPlot(handlers);
  // La maniglia apre il menu e si trascina.
  const actions=button('',`Azioni: ${nameOf(name)}`),menu=document.createElement('div'),csv=name===GLASGOW?null:exporter(name);
  menu.className='ap-menu curve-menu';menu.popover='';menu.id=`curve-menu-${++menus}`;
  actions.classList.add('ap-btn--icona');actions.append(iconSvg('grip'));actions.popoverTargetElement=menu;beside(actions,menu);
  const step=(text,by)=>button(text,`${text}: ${nameOf(name)}`,()=>{const list=visible().filter(l=>groupOf(l)===groupOf(name));menu.hidePopover();move(name,list[list.indexOf(name)+by]);actions.focus();});
  const up=step('Sposta su',-1),down=step('Sposta giù',1);
  const remove=button('Togli',`Togli: ${nameOf(name)}`,()=>{menu.hidePopover();toggle(name,false);$('curve-add').focus();});
  // La voce chiude il menu e poi esporta, nello stesso clic: "Salva con nome" lo richiede.
  for(const starter of csv?.starters??[]){const run=starter.onclick;starter.onclick=()=>{menu.hidePopover();run();};}
  menu.append(up,down,remove,...csv?.starters??[]);
  for(const item of menu.children)item.className='';
  averaging(name,{menu,actions});
  element.className='signal';element.dataset.signal=name;
  handle.className='handle';handle.title='Trascina per riordinare';handle.draggable=true;handle.append(actions);
  handle.ondragstart=e=>{dragged=name;e.dataTransfer.setData('text/plain',name);e.dataTransfer.effectAllowed='move';};
  handle.ondragend=()=>{dragged=null;$('plots').querySelector('.target')?.classList.remove('target');};
  element.ondragover=e=>{if(dragged&&groupOf(dragged)===groupOf(name)){e.preventDefault();element.classList.add('target');}};
  element.ondragleave=e=>{if(!element.contains(e.relatedTarget))element.classList.remove('target');};
  element.ondrop=e=>{if(!dragged)return;e.preventDefault();element.classList.remove('target');move(dragged,name);};
  const state=document.createElement('div');state.className='curve-state ap-avviso';state.hidden=true;
  // 'ecg': vista troppo larga. 'lost': originale illeggibile, con il motivo se c'è. null: il grafico.
  let failed=false;
  function block(kind,detail){
   // Il grafico che aveva il fuoco sta per sparire: resta sulla sua curva.
   if(kind&&plot.element.contains(document.activeElement))actions.focus();
   failed=kind==='lost'&&!!detail;state.hidden=!kind;plot.element.hidden=!!kind;
   if(!kind)return;
   plot.clear();
   const text=document.createElement('p');
   text.textContent=kind==='ecg'?'L\'ECG si vede con una finestra di 10 minuti o meno.':'Il file originale di questa curva non si legge. Il resto della notte è visibile.';
   const more=kind==='ecg'?[button('Passa a 10 minuti','',()=>{go((view.start+view.end)/2-ECG_LIMIT/2,ECG_LIMIT);actions.focus();})]:detail?[Object.assign(document.createElement('p'),{textContent:detail,className:'ap-nota'})]:[];
   for(const b of more)b.removeAttribute('aria-label');
   state.replaceChildren(text,...more);
  }
  header.append(handle,title);element.append(header,menu,state,plot.element,...csv?[csv.bar]:[]);
  plot.draft(draft);
  cards.set(name,{element,plot,title,csv,menu,actions,up,down,block,get failed(){return failed;}});
  return cards.get(name);
 }
 function arrange(){
  const list=visible(),all=labels(),on=chosen(),of=(labels,group)=>labels.filter(l=>groupOf(l)===group);
  for(const group of GROUPS){
   const box=$('group-'+group),total=of(all,group).length;
   box.querySelector('.group-note').textContent=groupNote(total?SOURCES[group]():'',of(on,group).length,total);
   box.querySelector('.group-toggle').ariaExpanded=String(!closed.has(group));
   const add=box.querySelector('[data-file]');
   if(add)add.hidden=!!total;
   box.querySelector('.group-body').replaceChildren(...of(list,group).map(name=>{
    const {element,title,plot}=card(name);
    // Tornando visibile non mostra l'intervallo di quando era stato tolto.
    if(!element.isConnected)plot.clear();
    const unit=document.createElement('span');unit.textContent=unitName(unitOf(name));
    title.replaceChildren(heading(name),' ',unit);
    return element;
   }));
   const inGroup=of(list,group);
   inGroup.forEach((name,i)=>{
    const {up,down,csv}=card(name);up.disabled=!i;down.disabled=i===inGroup.length-1;
    for(const starter of csv?.starters??[])starter.disabled=lost(name)||csv.busy();
   });
  }
  offer();
 }
 beside($('curve-add'),$('curve-menu'));
 for(const group of GROUPS)$('group-'+group).querySelector('.group-toggle').onclick=()=>{closed[closed.has(group)?'delete':'add'](group);arrange();draw();};

 function go(start,span,remember=true){
  const total=night.end-night.origin;
  if(remember){history.push(view);history=history.slice(-50);}
  span=Math.min(total,Math.max(SHORTEST,span));start=Math.max(night.origin,Math.min(night.end-span,start));
  view={start,end:start+span};
  strip.window(view);
  eventList.unpick();eventList.position(span===total?-Infinity:start+span/2);
  $('goto-note').textContent='';
  const whole=span===total,fixed=SPANS.some(([value])=>value*1000===span);
  $('span').value=whole?'all':fixed?String(span/1000):'custom';
  $('range').textContent=`Dalle ${clock(start,span<10000)} alle ${clock(view.end,span<10000)}`;
  $('undo-zoom').disabled=!history.length;$('earlier').disabled=start<=night.origin;$('later').disabled=view.end>=night.end;
  // Sulla notte intera non c'è dove spostarsi. Il fuoco di un comando che sparisce va sulla durata.
  const leaving=whole&&$('zoom-tools').contains(document.activeElement);
  $('zoom-tools').hidden=whole;
  if(leaving)$('span').querySelector('[aria-pressed="true"]').focus();
  return draw();
 }
 const whole=()=>{if(view&&view.end-view.start<night.end-night.origin)go(night.origin,Infinity);};
 const shift=by=>go(view.start+by*.8*(view.end-view.start),view.end-view.start,false);
 // I grafici cambiano insieme, quando ci sono tutti. Una richiesta nuova annulla quella in corso.
 async function draw(){
  drawing.abort();
  width=$('plots').clientWidth;
  if(!view||!width)return;
  const {signal}=drawing=new AbortController(),{start,end}=view,list=visible(),events=night.events??[];
  // Al posto del grafico un riquadro, per ciò che non si può disegnare.
  const blocked=name=>lost(name)?'lost':name==='polar:ecg'&&end-start>ECG_LIMIT?'ecg':null;
  for(const name of list){
   const kind=blocked(name);
   if(kind||!card(name).failed)card(name).block(kind);
  }
  const drawn=list.filter(name=>!blocked(name)),asked=needed(drawn);
  // I grafici sono larghi uguali. L'EPAP sovrapposta può non averne uno suo.
  const measured=drawn.find(name=>!card(name).failed)??drawn[0];
  if(measured)card(measured).block(null);
  const pixels=measured?card(measured).plot.pixels:0;
  let windows;
  const read=name=>{
   const found=ask(signal,'getSignalWindow',key,name,start,end,pixels);
   // Un originale di fascia o sensore che non si legge non toglie gli altri grafici.
   const what=name.startsWith('polar:')?'Dati Polar':name.startsWith('sensor:')?'Dati del sensore':null;
   return what?found.catch(e=>{if(signal.aborted)throw e;return {failed:`${what} non letti. ${e.message}`};}):found;
  };
  // Le medie dopo: trovano in memoria i file appena letti per gli originali.
  const means=new Set(drawn.map(averaged).filter(Boolean)),all=names=>Promise.all(names.map(read));
  try{
   const first=await all(asked.filter(name=>!means.has(name))),then=await all(asked.filter(name=>means.has(name)));
   windows=asked.map(name=>means.has(name)?then.shift():first.shift());
  }
  catch(e){if(!signal.aborted)$('night-status').textContent=e.message;return;}
  // Anche se le risposte erano già arrivate tutte quando è stata annullata.
  if(signal.aborted)return;
  $('night-status').textContent='';
  const of=name=>windows[asked.indexOf(name)];
  // La media di una curva, o null se non è scelta o non si legge: il resto si disegna lo stesso.
  const meanOf=name=>{const found=averaged(name)&&of(averaged(name));return found&&!found.failed?found:null;};
  for(const name of drawn){
   if(name===GLASGOW)continue;
   const {plot,block}=card(name),found=of(name);
   if(found.failed)block('lost',found.failed);
   else{block(null);plot.show({start,end,window:found,overlay:pressures(name)?of(EPAP):null,average:meanOf(name),events:[...events,...marksOf(name)],notes:marks});}
  }
  legend(drawn,of,meanOf);
  answered=null;follow();
  drawGlasgow();
 }
 // In fondo, solo le voci di ciò che si vede.
 function legend(drawn,of,meanOf){
  const windows=drawn.filter(name=>name!==GLASGOW).map(of).filter(found=>!found.failed),pressure=drawn.find(pressures);
  const some=key=>windows.some(found=>found[key]?.length);
  $('curve-legend').replaceChildren(...[
   drawn.some(name=>(name==='Flow.40ms'||name==='PRS1.Flow')&&of(name).extremes)&&['Flusso: minimo e massimo',''],
   pressure&&[PRESSURES[pressure],'ipap'],pressure&&['EPAP','epap'],
   drawn.some(name=>!of(name)?.failed&&meanOf(name))&&['Media mobile','average'],
   some('excluded')&&['Escluso dal controllo di qualità','dotted'],some('missing')&&['Nessun dato','hatched']
  ].filter(Boolean).map(([text,kind])=>{const span=document.createElement('span');span.className=kind;span.textContent=text;return span;}));
 }
 // Dopo i segnali: la prima volta il dettaglio per respiro va calcolato, e non devono aspettarlo.
 async function drawGlasgow(){
  if(!view||!visible().includes(GLASGOW))return;
  // Il cambio di tipo non annulla la richiesta di prima: vale solo l'ultima.
  const mine=++turn,{signal}=drawing,{start,end}=view,{plot}=card(GLASGOW);
  let answer;
  if(figured?.status!=='ok')answer={note:glasgowNote(figured)};
  else try{
   const {bins,reason,revision}=await ask(signal,'getGlasgowBins',key,start,end,plot.columns(end-start));
   answer=revision!==night?.revision?{note:glasgowNote({outdated:true})}:bins?{bins}:{note:`Glasgow non disponibile: ${glasgowText(reason)}`};
  }catch(e){answer={note:`Glasgow non letto. ${e.message}`};}
  if(signal.aborted||mine!==turn)return;
  plot.show({start,end,...answer,events:night.events??[],notes:marks});
  answered=null;follow();
 }
 // Linea, ora e valori si spostano insieme, a risposta arrivata: mai il valore di un altro punto.
 // Una domanda per volta, poi solo l'ultima posizione.
 async function follow(){
  if(cursor===null){answered=null;for(const {plot} of cards.values())plot.cursor(null);return;}
  if(asking||cursor===answered)return;
  const time=answered=cursor,{signal}=opening;
  asking=true;
  const list=visible().filter(name=>!card(name).plot.element.hidden),asked=needed(list);
  let samples=null;
  try{samples=await ask(signal,'getSamples',key,asked,time);}
  catch(e){if(!signal.aborted)$('night-status').textContent=e.message;}
  asking=false;
  if(!signal.aborted&&cursor!==null&&samples){
   const at=clock(time,view.end-view.start<60000);
   const value=name=>{
    const found=samples[asked.indexOf(name)];
    return found?number(found.value)+(found.excluded?' (escluso dal controllo di qualità)':''):'nessun dato';
   };
   const text=name=>{
    if(!pressures(name)){
     const mean=samples[asked.indexOf(averaged(name))];
     return `${heading(name)} ${value(name)}${mean?`, media ${number(mean.value,1)}`:''}`;
    }
    const both=[value(name),value(EPAP)];
    return `${PRESSURES[name]} / EPAP ${both.every(v=>v==='nessun dato')?both[0]:both.join(' / ')}`;
   };
   settle(list.map(name=>card(name).plot.cursor(time,...name===GLASGOW?[at]:[text(name),at])));
  }
  follow();
 }

 function close(){wipe();key=null;$('night').hidden=true;onClose();}
 $('night-close').onclick=()=>{if(notes.leave())close();};
 // Senza segnali vale la notte intera, o il mezzogiorno del suo giorno.
 $('note-add').onclick=()=>{const noon=Date.parse(key+'T12:00:00Z'),start=view?.start??night.origin??noon;notes.add(start,view?.end??night.end??start);};
 $('night-exclude').onclick=()=>{if(notes.leave()&&confirm(`Escludere la notte ${datePrep('del',key)}? Non comparirà più, nemmeno reimportando la scheda SD. I suoi dati restano nell'archivio e puoi ripristinarla da Impostazioni.`)){notes.close();onExclude(key);}};
 $('night-previous').onclick=()=>open(keys[keys.indexOf(key)-1]);
 $('night-next').onclick=()=>open(keys[keys.indexOf(key)+1]);
 $('align-offset').onchange=()=>{if(aligning)lookAlignment();};
 $('align-cancel').onclick=()=>closeAlignment()?.focus();
 $('align-confirm').onclick=async()=>{
  // Un secondo clic salverebbe due volte.
  $('align-confirm').disabled=true;
  await apply(aligning.id,{offset:milliseconds($('align-offset')),night:$('align-night').value});
  if(aligning)$('align-confirm').disabled=false;
 };
 $('stats-zeros').onchange=stats;
 $('earlier').onclick=()=>shift(-1);
 $('later').onclick=()=>shift(1);
 // L'ora dell'apparecchio: prima dell'inizio della notte vuol dire il giorno dopo. Dalla notte intera si stringe a dieci minuti.
 // Scrive perché non ci si va. null: l'orario è nella notte.
 const outside=time=>time>=night.origin&&time<=night.end?null:($('goto-note').textContent=`L'orario non rientra in questa notte: va dalle ${clock(night.origin)} alle ${clock(night.end)}.`);
 $('goto').onsubmit=e=>{
  e.preventDefault();
  const {origin,end}=night,[h,m,s=0]=$('goto-time').value.split(':').map(Number),day=new Date(origin);
  let time=day.setUTCHours(h,m,s,0);
  if(time<origin)time+=86400000;
  if(outside(time))return;
  const shown=view.end-view.start,span=shown===end-origin?600000:shown;
  go(time-span/2,span);
 };
 $('undo-zoom').onclick=()=>{const {start,end}=history.pop();go(start,end-start,false);};
 document.addEventListener('keydown',e=>{
  // Nel modulo di una nota e nei lettori i tasti restano loro.
  if(!view||$('night').closest('[hidden]')||e.altKey||e.ctrlKey||e.metaKey||e.defaultPrevented||document.querySelector('dialog[open],:popover-open')||e.target.closest?.('#note-form,audio,video'))return;
  // Esc toglie prima il punto fissato.
  if(e.key==='Escape')pinned===null?whole():pin(null);
  else if(/^(INPUT|SELECT)$/.test(e.target.tagName))return;
  else if(e.key==='ArrowLeft')shift(-1);
  else if(e.key==='ArrowRight')shift(1);
 });
 new ResizeObserver(()=>{if($('plots').clientWidth!==width)draw();}).observe($('plots'));
 // Cambia la densità dei pixel, per esempio con lo zoom del browser.
 addEventListener('resize',draw);
 // I colori del canvas si leggono al disegno: se cambia il tema si ridisegna.
 matchMedia('(prefers-color-scheme: dark)').addEventListener('change',draw);

 return {
  open,
  // Arrivano i risultati di tutte le notti: si ridisegna solo se è cambiato quello di questa.
  glasgow(){if(!night||glasgow(key,night.revision)===figured)return;figures();drawGlasgow();breaths(opening.signal);},
  // Notti nell'archivio dopo un avvio o un import. Quella aperta si rilegge.
  async load(list){
   keys=list;
   if(key===null)return;
   // Anche se la notte non c'è più, il testo non salvato si lascia solo dopo una conferma.
   if(!keys.includes(key)){if(notes.leave())close();else $('night-previous').disabled=$('night-next').disabled=true;return;}
   // Durante la lettura i comandi spariscono e perdono il fuoco: si restituisce, o va al titolo se non si può più.
   const focused=document.activeElement;
   await open(key,false,held);
   if([document.body,focused].includes(document.activeElement))(focused.isConnected&&!focused.disabled?focused:$('night-title')).focus();
  }
 };
}
