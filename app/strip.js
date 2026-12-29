// SPDX-License-Identifier: GPL-3.0-or-later
// La striscia: tutta la notte in poche righe, con la finestra che i grafici stanno mostrando.
import {eventGroups} from './events.js';
import {number,clock,clockAxis} from './format.js';
import {timeAxis} from './axes.js';
import {createEventSymbol} from './symbols.js';
import {iconSvg} from './ui.js';

const LABELS={'Obstructive apnea':'Apnee ostruttive','Central apnea':'Apnee centrali'};
const element=(tag,className,...content)=>{const e=document.createElement(tag);e.className=className;e.append(...content);return e;};
const hidden=e=>{e.ariaHidden='true';return e;};
const iconOf=media=>media.some(m=>m.type.startsWith('audio/'))?'audio':media.length?'image':'text';

// go(da, a): porta i grafici sulla nota.
export function createStrip({root,go}){
 let night=null,view=null,notes=[],notesTrack=null,axis=null,frame=null,width=0;
 const at=time=>Math.max(0,Math.min(100,(time-night.origin)/(night.end-night.origin)*100));
 function mark(node,start,end){node.style.left=at(start)+'%';if(end!==undefined)node.style.width=at(end)-at(start)+'%';return node;}
 function row(label,...content){
  const track=element('div','strip-track',...content);
  root.append(element('div','strip-row',element('span','strip-label',label),track));
  return track;
 }
 // shortcut: note vicine si coprono e col mouse si raggiunge l'ultima; le altre dalla scheda Note. Raggrupparle se succede spesso.
 function pins(){
  notesTrack?.replaceChildren(...notes.filter(n=>n.end>=night.origin&&n.start<=night.end).map(({start,end,title,media})=>{
   const b=element('button','ap-btn ap-btn--icona strip-note',iconSvg(iconOf(media)));
   b.type='button';b.dataset.icon=iconOf(media);b.ariaLabel=`Vai alla nota delle ${clock(start)}: ${title||'senza titolo'}`;
   b.onclick=()=>go(start,end);
   b.style.left=`clamp(22px, ${at(start)}%, 100% - 22px)`;
   return b;
  }));
 }
 function times(){
  width=axis.clientWidth;
  if(!width)return;
  const {step,ticks}=timeAxis(night.origin,night.end,width);
  // Agli estremi un'orario uscirebbe dalla riga.
  axis.replaceChildren(...ticks.filter(t=>at(t)>3&&at(t)<97).map(t=>mark(element('span','strip-time',clockAxis(t,step)),t)));
 }
 function window_(){
  if(!frame)return;
  frame.hidden=!view||view.start<=night.origin&&view.end>=night.end;
  if(!frame.hidden)mark(frame,view.start,view.end);
 }
 new ResizeObserver(()=>{if(axis&&axis.clientWidth!==width)times();}).observe(root);

 return {
  show(opened){
   this.clear();
   if(!opened.channels.length||!(opened.end>opened.origin))return;
   night=opened;root.hidden=false;
   notesTrack=row('Note');
   row('Tratti',...night.intervals.map(([a,b])=>hidden(mark(element('span','strip-interval'),a,b))));
   if(!night.events)row('Eventi',element('span','strip-text','Eventi non disponibili.'));
   else{
    if(!night.events.length&&!night.partialEvents)row('Eventi',element('span','strip-text','Nessun evento registrato.'));
    for(const {type,label,count} of eventGroups(night.events))
     row(`${Object.hasOwn(LABELS,type)?LABELS[type]:label} ${number(count)}`,...night.events.filter(e=>e.text===type).map(e=>mark(hidden(element('span','strip-mark',createEventSymbol(type))),e.time)));
    if(night.partialEvents)row('Eventi',element('span','strip-text','Elenco incompleto.'));
   }
   axis=hidden(row(''));
   frame=hidden(element('div','strip-window'));
   root.append(element('div','strip-over',frame));
   pins();times();window_();
  },
  notes(list){notes=list;if(night)pins();},
  window(shown){view=shown;window_();},
  clear(){night=view=notesTrack=axis=frame=null;notes=[];root.replaceChildren();root.hidden=true;}
 };
}
