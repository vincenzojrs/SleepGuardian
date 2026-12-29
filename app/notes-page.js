// SPDX-License-Identifier: GPL-3.0-or-later
// La pagina Note (SG-61): tutte le note, dalla più recente. Gli allegati si contano e non si leggono.
import {number,dateLong,timeSpan} from './format.js';

const $=id=>document.getElementById(id);
const EXCERPT=160;
const make=(tag,className,...content)=>{const e=document.createElement(tag);if(className)e.className=className;e.append(...content);return e;};

// onOpen(key): si apre la notte.
export function createNotesPage({archive,onOpen}){
 let turn=0;
 return async function show(){
  const mine=++turn,list=$('all-notes'),empty=$('notes-empty');
  let notes;
  try{
   const nights=Object.keys(await archive().getNoteNights());
   notes=(await Promise.all(nights.map(key=>archive().getAnnotations(key)))).flat().sort((a,b)=>b.start-a.start||(a.id<b.id?-1:1));
  }catch(e){if(mine===turn){empty.textContent=`Note non lette. ${e.message}`;empty.hidden=false;list.replaceChildren();}return;}
  if(mine!==turn)return;
  empty.textContent='Nessuna nota. Si scrivono aprendo una notte.';empty.hidden=!!notes.length;
  list.replaceChildren(...notes.map(({night,start,end,title,text,media})=>{
   const open=make('button','ap-btn','Apri la notte');
   open.type='button';open.onclick=()=>onOpen(night);
   return make('li','ap-scheda',make('p','ap-nota',`${dateLong(night)}, ${timeSpan({start,end}).slice(0,end>start?undefined:8)}`),
    make('h3','',title||'Senza titolo'),
    ...text?[make('p','note-text',text.length>EXCERPT?text.slice(0,EXCERPT).trimEnd()+'…':text)]:[],
    ...media.length?[make('p','ap-nota',media.length===1?'1 allegato':`${number(media.length)} allegati`)]:[],open);
  }));
 };
}
