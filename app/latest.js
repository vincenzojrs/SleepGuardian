// SPDX-License-Identifier: GPL-3.0-or-later
// In cima al Recap: la frase su cosa è cambiato e le medie delle ultime 14 notti. I filtri dell'andamento non le toccano.
import {recap} from '../engine/recap.js';
import {number,duration,datePrep} from './format.js';
import {beside,iconSvg} from './ui.js';

const $=id=>document.getElementById(id);
const STORE='sleep-guardian:recap';
// Le metriche delle schede. Le prime quattro sono accese all'inizio e sono le sole che entrano nella frase.
export const METRICS={
 events:{name:'Eventi per ora',plain:v=>number(v,1,1),unit:'',after:" l'ora",the:'gli eventi',short:'eventi',plural:true,was:'sono passati',is:'sono',adjective:{more:'più frequenti',less:'meno frequenti'},extra:'Non è un AHI clinico.'},
 leak:{name:'Perdite',plain:v=>number(v,1,1),unit:'L/min',the:'le perdite',short:'perdite',plural:true,was:'sono passate',is:'sono',adjective:{more:'più alte',less:'più basse'}},
 usage:{name:'Uso',plain:duration,unit:'',the:"l'uso",short:'uso',was:'è passato',is:'è',adjective:{more:'più lungo',less:'più breve'}},
 pressure:{name:'Pressione',plain:v=>number(v,1,1),unit:'cmH2O',the:'la pressione',short:'pressione',was:'è passata',is:'è',adjective:{more:'più alta',less:'più bassa'}},
 flow:{name:'Limitazione di flusso',plain:v=>number(v,2,1),unit:''},
 glasgow:{name:'Glasgow',plain:v=>number(v,2,1),unit:'',extra:'Indice sperimentale.'}
};
const MAIN=['events','leak','usage','pressure'];
const VERDICT={more:'più del solito',less:'meno del solito',same:'come al solito'};
const START="Nelle ultime 14 notti";

const cap=text=>text[0].toUpperCase()+text.slice(1);
const list=names=>names.length<2?names.join(''):`${names.slice(0,-1).join(', ')} e ${names.at(-1)}`;
const full=(key,value)=>{const m=METRICS[key];return m.plain(value)+(m.unit?' '+m.unit:'')+(m.after??'');};

// metrics: quelle di recap(). -> {title, note}
export function headline(metrics){
 const known=MAIN.filter(key=>metrics[key].value!==null);
 const out=known.filter(key=>['more','less'].includes(metrics[key].verdict)),same=known.filter(key=>metrics[key].verdict==='same');
 const judged=out.length+same.length,first=out[0];
 let title='Medie delle ultime 14 notti';
 if(first){
  const m=METRICS[first],{value,prev,verdict}=metrics[first];
  // "Da a" solo se va nel verso del giudizio: altrimenti racconterebbe un miglioramento che non c'è.
  title=prev!==null&&(verdict==='more'?value>prev:value<prev)&&m.plain(prev)!==m.plain(value)?`${START} ${m.the} ${m.was} da ${m.plain(prev)} a ${full(first,value)}`:`${START} ${m.the} ${m.is} ${full(first,value)}, ${VERDICT[verdict]}`;
 }else if(judged){
  // "Tutto" solo se di ogni metrica si sa; altrimenti si nomina ciò che si sa.
  const one=same.length===1&&METRICS[same[0]];
  title=`${START} ${same.length===MAIN.length?'è tutto':one?`${one.the} ${one.is}`:list(same.map(key=>METRICS[key].short))+' sono'} come al solito`;
 }
 else if(known.length)title=`${START} ${METRICS[known[0]].the} ${METRICS[known[0]].is} ${full(known[0],metrics[known[0]].value)}`;
 if(!known.length)return {title,note:''};
 const missing=MAIN.filter(key=>!known.includes(key));
 const nodata=missing.length?`Non ci sono dati su ${list(missing.map(key=>METRICS[key].short))} nelle ultime 14 notti.`:'';
 if(!judged)return {title,note:['Per dire cosa è solito servono almeno 30 notti nei 90 giorni precedenti e 7 nelle ultime 14.',nodata].filter(Boolean).join(' ')};
 const sentences=out.slice(1).map(key=>{
  const m=METRICS[key],{verdict}=metrics[key],also=verdict===metrics[first].verdict;
  return `${also?'Anche '+m.the:cap(m.the)} ${m.is} ${m.adjective[verdict]} del solito.`;
 });
 if(same.length){
  const one=same.length===1&&METRICS[same[0]];
  sentences.push(one&&!one.plural?`${cap(one.the)} resta nel suo intervallo abituale.`
   :`${cap(one?one.the:list(same.map(key=>METRICS[key].short)))} restano nel loro intervallo abituale.`);
 }
 const unknown=known.filter(key=>!out.includes(key)&&!same.includes(key));
 if(unknown.length)sentences.push(`Per ${list(unknown.map(key=>METRICS[key].short))} non ci sono abbastanza notti per il confronto.`);
 if(nodata)sentences.push(nodata);
 return {title,note:sentences.join(' ')};
}

// found: una metrica di recap(). -> {name, value, unit, compare, note}
export function card(key,found,philips=false){
 const m=METRICS[key],{value,prev,verdict,nights,waiting}=found;
 const before=prev===null?'':'prima '+m.plain(prev);
 const compare=waiting?'in calcolo':value===null?'nessun dato':verdict?[before,VERDICT[verdict]].filter(Boolean).join(', '):before?before+', poche notti per il solito':'poche notti per il confronto';
 return {name:key==='leak'&&philips?'Perdite totali':m.name,value:value===null?'-':m.plain(value),unit:value===null?'':m.unit,compare,
  note:`${nights} ${nights===1?'notte':'notti'} con dati su 14`+(m.extra?'. '+m.extra:'')};
}

function saved(){
 try{const known=JSON.parse(localStorage.getItem(STORE)).cards.filter(key=>Object.hasOwn(METRICS,key));if(known.length)return new Set(known);}catch{}
 return new Set(MAIN);
}

const make=(tag,text,className)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(className)e.className=className;return e;};

// glasgow(key): il risultato di una notte, come in glasgow.js.
export function createLatest({glasgow,onChange}){
 let rows=[],philips=false,current=null;
 const chosen=saved(),button=$('cards-choose'),menu=$('cards-menu');
 button.prepend(iconSvg('gear'));
 beside(button,menu);
 const boxes=Object.entries(METRICS).map(([key,{name}])=>{
  const label=make('label',undefined,'ap-casella'),input=make('input');
  input.type='checkbox';input.value=key;input.checked=chosen.has(key);
  input.onchange=()=>{
   chosen[input.checked?'add':'delete'](key);
   try{localStorage.setItem(STORE,JSON.stringify({cards:[...chosen]}));}catch{}
   update();
  };
  label.append(input,name);
  return label;
 });
 menu.querySelector('.cards-options').append(...boxes);
 function update(){
  $('latest').hidden=!rows.length;
  // Almeno una scheda resta.
  for(const input of menu.querySelectorAll('input'))input.disabled=chosen.size===1&&input.checked;
  if(!rows.length)return;
  const mapped=rows.map(row=>{
   const result=glasgow(row.key);
   return {...row,leak:row['mean:Leak.2s']??row['mean:PRS1.TotalLeak']??null,pressure:row['mean:Press.2s']??row['mean:PRS1.Pressure']??null,flow:row['mean:FlowLim.2s']??null,
    // undefined: ancora in calcolo.
    glasgow:result===undefined?undefined:result?.status==='ok'?result.overall:null};
  });
  const {from,to,metrics}=recap(mapped);
  current={rows:mapped,philips,metrics,chosen:Object.keys(METRICS).filter(key=>chosen.has(key))};
  const {title,note}=headline(metrics);
  $('latest-title').textContent=title;
  $('latest-note').textContent=note;
  $('latest-period').textContent=`${cap(datePrep('dal',from))} ${datePrep('al',to)}. ${rows.length===1?'1 notte':number(rows.length)+' notti'} in archivio, escluse quelle tolte.`;
  $('cards').replaceChildren(...Object.keys(METRICS).filter(key=>chosen.has(key)).map(key=>{
   const found=card(key,metrics[key],philips),div=make('div',undefined,'ap-scheda ap-metrica'),value=make('dd',found.value,'ap-valore');
   div.dataset.metric=key;
   if(found.unit)value.append(make('small',' '+found.unit));
   div.append(make('dt',found.name),value,make('dd',found.compare),make('dd',found.note));
   return div;
  }));
  onChange?.();
 }
 return {
  // Ciò che si vede nelle schede: {rows, metrics, chosen}, o null con l'archivio vuoto.
  state:()=>rows.length?current:null,
  // Le righe di getTrend, in ordine di data.
  load(list){rows=list;philips=rows.some(row=>Object.keys(row).some(key=>key.startsWith('mean:PRS1.')));update();},
  update
 };
}
