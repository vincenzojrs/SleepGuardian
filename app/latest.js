// SPDX-License-Identifier: GPL-3.0-or-later
// Il riquadro con le medie delle ultime 7 notti in archivio, come nella v1. I filtri dell'andamento non lo toccano.
import {latest} from '../engine/stats.js';
import {number,duration,dateLong,datePrep} from './format.js';

const $=id=>document.getElementById(id);
const COUNT=7;

// glasgow(key): il risultato di una notte, come in glasgow.js.
export function createLatest({glasgow}){
 let rows=[];
 function update(){
  $('latest').hidden=!rows.length;
  if(!rows.length)return;
  // undefined: ancora in calcolo.
  const last=rows.slice(-COUNT).map(row=>({...row,flow:row['mean:FlowLim.2s'],result:glasgow(row.key)}));
  const {nights,events,flow,usage,glasgow:gi}=latest(last.map(row=>({...row,glasgow:row.result?.status==='ok'?row.result.overall:null})),COUNT);
  const waiting=last.filter(row=>row.result===undefined).length,from=last[0].key,to=last.at(-1).key;
  const on=({nights:n})=>`su ${n} ${n===1?'notte':'notti'} di ${nights}`;
  $('latest').querySelector('h2').textContent=nights===1?`Ultima notte in archivio, ${dateLong(to)}`:`Ultime ${nights} notti in archivio, ${datePrep('dal',from)} ${datePrep('al',to)}`;
  $('latest').querySelector('dl').replaceChildren(...[
   ['Apnee e ipopnee per ora d\'uso',number(events.value),on(events)+'. Non è un AHI clinico.'],
   ['Limitazione di flusso media',number(flow.value),on(flow)],
   ['Uso medio',usage.value===null?'-':duration(usage.value),on(usage)],
   ['Glasgow medio',number(gi.value),on(gi)+(waiting?`, ${waiting} in calcolo`:'')+'. Indice sperimentale.'],
   ['Notti in archivio',number(rows.length),'escluse quelle tolte']
  ].map(([name,value,note])=>{
   const div=document.createElement('div');
   div.className='ap-scheda ap-metrica';
   div.append(...[['dt',name],['dd',value],['dd',note]].map(([tag,text])=>{const e=document.createElement(tag);e.textContent=text;return e;}));
   div.children[1].className='ap-valore';
   return div;
  }));
 }
 return {
  // Le righe di getTrend, in ordine di data.
  load(list){rows=list;update();},
  update
 };
}
