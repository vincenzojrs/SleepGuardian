// SPDX-License-Identifier: GPL-3.0-or-later
// L'ingranaggio del grafico: quali metriche e in che ordine (salvati nel browser), filtri e soglie (no).
import {beside,iconSvg} from './ui.js';

const $=id=>document.getElementById(id);
const STORE='sleep-guardian:trend',MAX=5;
export const SPANS=[30,90,365];

function saved(){
 let found;
 try{found=JSON.parse(localStorage.getItem(STORE));}catch{}
 return {metrics:Array.isArray(found?.metrics)?found.metrics:null,span:SPANS.includes(found?.span)?found.span:90};
}

// onChange(): è cambiata una scelta.
export function createTrendMenu({onChange}){
 let {metrics,span}=saved(),definitions=[];
 const button=$('metrics-choose'),menu=$('metrics-menu');
 button.prepend(iconSvg('gear'));
 beside(button,menu);
 const store=()=>{try{localStorage.setItem(STORE,JSON.stringify({metrics:metrics??chosen(),span}));}catch{}};
 const defaults=()=>definitions.filter(d=>d.standard).map(d=>d.metric);
 // Le accese che l'archivio ha, in ordine. Quelle salvate di altri archivi restano salvate.
 const chosen=()=>(metrics??defaults()).filter(m=>definitions.some(d=>d.metric===m)).slice(0,MAX);

 function sync(){
  const on=chosen();
  $('metrics-count').textContent=`${on.length} di ${MAX}.${on.length===MAX?" Per aggiungerne una, toglierne un'altra.":''}`;
  for(const input of $('metrics').querySelectorAll('input')){input.checked=on.includes(input.value);input.disabled=!input.checked&&on.length===MAX;}
  const needs=name=>definitions.some(d=>on.includes(d.metric)&&d.needs===name);
  for(const [id,name] of [['snore-field','snore'],['flow-field','flow'],['zeros-field','zeros']])$(id).hidden=!needs(name);
 }
 // on: le nuove accese. Ciò che l'archivio non ha resta in coda.
 function set(on){
  metrics=[...on,...(metrics??[]).filter(m=>!definitions.some(d=>d.metric===m))];
  store();sync();onChange();
 }
 for(const name of ['hide-short','snore-threshold','flow-threshold'])$(name).addEventListener('change',onChange);

 return {
  chosen,
  get span(){return span;},
  set span(value){span=value;store();},
  // definitions: [{metric,label,main,standard,needs}]
  define(list){
   definitions=list;
   $('metrics').replaceChildren(...[['Principali',true],['Altre',false]].map(([title,main])=>{
    const group=document.createElement('div'),heading=document.createElement('h4');
    group.className='metric-group';heading.textContent=title;
    group.append(heading,...definitions.filter(d=>!!d.main===main).map(d=>{
     const label=document.createElement('label'),input=document.createElement('input');
     label.className='ap-casella';input.type='checkbox';input.value=d.metric;
     input.onchange=()=>set(input.checked?[...chosen(),d.metric]:chosen().filter(m=>m!==d.metric));
     label.append(input,d.label);
     return label;
    }));
    return group;
   }));
   sync();
  },
  // what: -1 o 1 di un posto, un'altra metrica di cui prendere il posto, null per togliere.
  move(metric,what){
   const on=chosen(),at=on.indexOf(metric),to=typeof what==='number'?at+what:on.indexOf(what);
   if(at<0)return;
   on.splice(at,1);
   if(what!==null)on.splice(to,0,metric);
   set(on);
  }
 };
}
