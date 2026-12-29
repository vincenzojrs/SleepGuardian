// SPDX-License-Identifier: GPL-3.0-or-later
// Gli eventi della notte per tipo, e il precedente e successivo.
import {eventName} from './format.js';
import {EVENT_TYPES} from './symbols.js';

const SHORT={'Obstructive apnea':'Ostruttive','Central apnea':'Centrali','Hypopnea':'Ipopnee'};
const rank=type=>{const i=EVENT_TYPES.indexOf(type);return i<0?EVENT_TYPES.length:i;};

export function eventGroups(events){
 const counts=new Map();
 for(const {text} of events)counts.set(text,(counts.get(text)??0)+1);
 return [...counts].sort(([a],[b])=>rank(a)-rank(b))
  .map(([type,count])=>({type,count,label:Object.hasOwn(SHORT,type)?SHORT[type]:eventName(type)}));
}

// list in ordine di tempo, by -1 o 1. Senza un evento scelto si parte dal centro della vista.
export function neighbour(list,{picked,center},by){
 let i;
 if(picked!==null)i=picked+by;
 else if(by>0)i=list.findIndex(e=>e.time>center);
 else i=list.findLastIndex(e=>e.time<center);
 return i>=0&&i<list.length?i:null;
}
