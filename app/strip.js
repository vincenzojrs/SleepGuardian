// SPDX-License-Identifier: GPL-3.0-or-later
// La striscia: tutta la notte in poche righe, con la finestra che i grafici stanno mostrando.
import {eventGroups} from './events.js';
import {number,clock,clockAxis,noteTip,eventTip} from './format.js';
import {timeAxis} from './axes.js';
import {createEventSymbol} from './symbols.js';
import {iconSvg,noteIcon,createTip} from './ui.js';

const LABELS={'Obstructive apnea':'Apnee ostruttive','Central apnea':'Apnee centrali'};
const element=(tag,className,...content)=>{const e=document.createElement(tag);e.className=className;e.append(...content);return e;};
const hidden=e=>{e.ariaHidden='true';return e;};

// go(da, a): porta i grafici sulla nota.
export function createStrip({root,go}){
 let night=null,view=null,notes=[],notesTrack=null,axis=null,frame=null,width=0,tip=null;
 const at=time=>Math.max(0,Math.min(100,(time-night.origin)/(night.end-night.origin)*100));
 function mark(node,start,end){node.style.left=at(start)+'%';if(end!==undefined)node.style.width=at(end)-at(start)+'%';return node;}
 function row(label,...content){
  const track=element('div','strip-track',...content);
  root.append(element('div','strip-row',element('span','strip-label',label),track));
  return track;
 }
 // Col mouse, e per le note anche col fuoco: ora e natura del segno e di quelli entro 6 px.
 function explains(node,item,list,time,text){
  const show=()=>{
   const track=node.parentElement,box=node.getBoundingClientRect(),near=6/track.clientWidth*(night.end-night.origin);
   tip.show(list.filter(other=>Math.abs(time(other)-time(item))<=near).map(text),box.left+box.width/2-root.getBoundingClientRect().left,track.offsetTop+track.parentElement.offsetTop+track.offsetHeight);
  };
  node.onpointerenter=node.onfocus=show;
  node.onpointerleave=node.onblur=()=>tip.hide();
  return node;
 }
 // shortcut: note vicine si coprono e col mouse si raggiunge l'ultima; le altre dalla scheda Note. Raggrupparle se succede spesso.
 function pins(){
  tip?.hide();
  const inside=notes.filter(n=>n.end>=night.origin&&n.start<=night.end);
  notesTrack?.replaceChildren(...inside.map(note=>{
   const {start,end,title,media}=note,b=element('button','ap-btn ap-btn--icona strip-note',iconSvg(noteIcon(media)));
   b.type='button';b.dataset.icon=noteIcon(media);b.ariaLabel=`Vai alla nota delle ${clock(start)}: ${title||'senza titolo'}`;
   b.onclick=()=>go(start,end);
   // Mezzo pulsante dai bordi: segue l'altezza dei comandi.
   b.style.left=`clamp(var(--spazio-8) / 2, ${at(start)}%, 100% - var(--spazio-8) / 2)`;
   return explains(b,note,inside,n=>n.start,noteTip);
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
    {
     const same=night.events.filter(e=>e.text===type);
     row(`${Object.hasOwn(LABELS,type)?LABELS[type]:label} ${number(count)}`,...same.map(e=>explains(mark(hidden(element('span','strip-mark',createEventSymbol(type))),e.time),e,same,x=>x.time,eventTip)));
    }
    if(night.partialEvents)row('Eventi',element('span','strip-text','Elenco incompleto.'));
   }
   axis=hidden(row(''));
   frame=hidden(element('div','strip-window'));
   root.append(element('div','strip-over',frame));
   tip=createTip(root);
   pins();times();window_();
  },
  notes(list){notes=list;if(night)pins();},
  window(shown){view=shown;window_();},
  clear(){night=view=notesTrack=axis=frame=tip=null;notes=[];root.replaceChildren();root.hidden=true;}
 };
}
