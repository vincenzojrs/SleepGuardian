// SPDX-License-Identifier: GPL-3.0-or-later
// La scheda Eventi: filtri per tipo, elenco, evento precedente e successivo.
import {eventGroups,neighbour} from './events.js';
import {number,clock,eventName} from './format.js';
import {createEventSymbol} from './symbols.js';

const $=id=>document.getElementById(id);
const button=(className,...content)=>{const b=document.createElement('button');b.type='button';b.className=className;b.append(...content);return b;};
const span=(className,text)=>{const s=document.createElement('span');s.className=className;s.textContent=text;return s;};

// go(istante): porta i grafici attorno all'evento.
export function createEventList({go}){
 let all=[],list=[],filter=null,picked=null,center=-Infinity;

 function render(){
  for(const b of $('event-filters').children)b.ariaPressed=String(b.value===(filter??''));
  [...$('events').children].forEach((li,i)=>{li.firstChild.ariaCurrent=i===picked?'true':null;});
  $('event-count').textContent=picked===null?`${number(list.length)} ${list.length===1?'evento':'eventi'}`:`Evento ${number(picked+1)} di ${number(list.length)}`;
  $('event-previous').disabled=neighbour(list,{picked,center},-1)===null;
  $('event-next').disabled=neighbour(list,{picked,center},1)===null;
 }
 function pick(i){
  const used=document.activeElement,arrows=[$('event-previous'),$('event-next')];
  // go toglie la scelta di prima: si segna dopo.
  go(list[i].time);
  picked=i;render();
  // Ridisegnando, la freccia usata può essersi spenta: torna a lei, all'altra o alla riga scelta.
  if(arrows.includes(used))[used,...arrows,$('events').children[i].firstChild].find(e=>!e.disabled).focus({preventScroll:true});
  // Scorre solo l'elenco, non la pagina.
  const box=$('events'),li=box.children[i],top=li.offsetTop-box.offsetTop;
  if(top<box.scrollTop||top+li.offsetHeight>box.scrollTop+box.clientHeight)box.scrollTop=top-(box.clientHeight-li.offsetHeight)/2;
 }
 function fill(){
  picked=null;
  list=filter===null?all:all.filter(e=>e.text===filter);
  $('events').replaceChildren(...list.map(({time,duration,text},i)=>{
   const b=button('event-row',createEventSymbol(text),span('event-name',eventName(text)),' ',span('event-time',clock(time)),' ',span('event-duration',duration?`${number(duration)} s`:''));
   b.onclick=()=>pick(i);
   const li=document.createElement('li');li.append(b);return li;
  }));
  render();
 }
 const step=by=>{const i=neighbour(list,{picked,center},by);if(i!==null)pick(i);};
 $('event-previous').onclick=()=>step(-1);
 $('event-next').onclick=()=>step(1);

 return {
  // events assente: il file degli eventi non c'è. Non è come non averne.
  show(events,partial){
   all=[...events??[]].sort((a,b)=>a.time-b.time);filter=null;
   $('events-note').textContent=!events?'Eventi non disponibili.':partial?'Elenco incompleto: mancano gli eventi di una parte della notte.':events.length?'':'Nessun evento registrato.';
   const chip=(value,label,count)=>{const b=button('ap-btn',label,' ',span('event-total',number(count)));b.value=value??'';b.onclick=()=>{filter=value;fill();};return b;};
   $('event-filters').replaceChildren(...all.length?[chip(null,'Tutti',all.length),...eventGroups(all).map(g=>chip(g.type,g.label,g.count))]:[]);
   $('event-filters').hidden=$('event-nav').hidden=!all.length;
   fill();
  },
  clear(){all=[];filter=null;center=-Infinity;$('events-note').textContent='';$('event-filters').replaceChildren();$('event-filters').hidden=$('event-nav').hidden=true;fill();},
  unpick(){if(picked!==null){picked=null;render();}},
  // Il centro della vista, o -Infinity sulla notte intera.
  position(time){center=time;render();}
 };
}
