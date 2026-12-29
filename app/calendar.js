// SPDX-License-Identifier: GPL-3.0-or-later
// Il Recap come calendario (SG-52): una casella per notte, sei settimane da lunedì a domenica.
import {weeks,mean} from '../engine/series.js';
import {niceScale} from './axes.js';
import {number,duration,dateLong,dateShort,datePrep} from './format.js';
import {iconSvg} from './ui.js';
import {noteCount} from './chart.js';

const $=id=>document.getElementById(id);
const WEEKS=6,HEAD=['Lun','Mar','Mer','Gio','Ven','Sab','Dom'];
const STEP={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7};

const make=(tag,className,...content)=>{const e=document.createElement(tag);if(className)e.className=className;e.append(...content);return e;};
const short=(metric,v)=>v===null?'-':metric==='usage'?duration(v):number(v,1,1);
const long=(d,v)=>v===null?d.waiting.has(d.key)?'in calcolo':'non disponibile':d.metric==='usage'?duration(v):[number(v),d.unit].filter(Boolean).join(' ');

// onSelect(key): la notte scelta.
export function createCalendar({host,onSelect}){
 const table=make('table'),legend=make('p','ap-nota'),period=$('calendar-period');
 host.append(make('div','wide',table),legend);
 // end: l'indice dell'ultima settimana mostrata. null: l'ultima, e la si segue.
 let view={days:[],series:[],recentFrom:'',notes:{},sources:{},selected:null},all=[],end=null;
 const lastShown=()=>end===null?all.length-1:Math.min(end,all.length-1);
 function move(to){
  const limit=Math.min(WEEKS,all.length)-1,next=Math.max(limit,Math.min(all.length-1,to)),pressed=document.activeElement;
  end=next===all.length-1?null:next;render();
  // Il pulsante premuto si è spento: il fuoco va sulla casella che risponde a Tab.
  if(pressed.disabled)buttons().find(b=>b.tabIndex===0)?.focus();
 }
 $('calendar-first').onclick=()=>move(0);
 $('calendar-previous').onclick=()=>move(lastShown()-WEEKS);
 $('calendar-next').onclick=()=>move(lastShown()+WEEKS);
 $('calendar-last').onclick=()=>move(all.length-1);

 const buttons=()=>[...table.querySelectorAll('button[data-night]')];
 // Una sola casella risponde a Tab: quella scelta, o l'ultima.
 function roving(focused){
  const list=buttons(),target=focused??list.find(b=>b.dataset.night===view.selected)??list.at(-1);
  for(const b of list)b.tabIndex=b===target?0:-1;
 }
 table.onkeydown=e=>{
  const step=STEP[e.key],from=e.target.dataset.night;
  if(!step||!from||e.altKey||e.ctrlKey||e.metaKey)return;
  e.preventDefault();
  const cells=[...table.querySelectorAll('[data-day]')];
  for(let i=cells.indexOf(e.target)+step;cells[i];i+=step)if(cells[i].dataset.night){roving(cells[i]);cells[i].focus();return;}
 };

 function cell(day,index,scales){
  if(!day)return make('div','day day-outside');
  const {key,row,excluded}=day,{series,notes,sources,recentFrom,selected}=view,i=index.get(key);
  const head=make('span','day-head',dateShort(key));
  if(notes[key])head.append(iconSvg('text'));
  if(!row){
   const empty=make('div','day'+(excluded?' day-excluded':''),head,make('span','day-state',excluded?'Esclusa':day.short?'Sotto 4 ore':'Nessun dato'));
   empty.dataset.day=key;
   return empty;
  }
  const values=series.map(d=>({...d,key}));
  const b=make('button','day'+(key>=recentFrom?' day-recent':''),head,...values.map((d,n)=>{
   const v=d.values[i],bar=make('span','day-bar',make('i'),make('b','',short(d.metric,v)));
   bar.firstChild.style.width=v===null?'0':Math.min(100,Math.max(0,v/scales[n]*100))+'%';
   return bar;
  }));
  if(sources[key])b.append(make('span','day-state',sources[key].join(' + ')));
  b.type='button';b.dataset.day=b.dataset.night=key;b.ariaPressed=String(key===selected);
  b.ariaLabel=`${dateLong(key)}: `+[...values.map(d=>`${d.label} ${long(d,d.values[i])}`),...notes[key]?[noteCount(notes[key])]:[],...sources[key]??[]].join(', ');
  b.onclick=()=>onSelect(key);
  b.onfocus=()=>roving(b);
  return b;
 }

 function render(){
  const {days,series}=view;
  all=weeks(days);
  const to=lastShown(),shown=all.slice(Math.max(0,to-WEEKS+1),to+1),index=new Map(days.map((day,i)=>[day.key,i]));
  // La stessa scala in tutte le caselle, sull'intero archivio.
  const scales=series.map(d=>niceScale(0,Math.max(0,...d.values.filter(v=>v!==null))||1,4).max);
  const focused=table.contains(document.activeElement)?document.activeElement.dataset.night:null;
  const head=make('tr','',...['Metrica',...HEAD,'Media'].map(text=>make('th','',text)));
  table.replaceChildren(make('thead','',head),make('tbody','',...shown.map(week=>make('tr','',
   make('th','week-names',...series.map(d=>make('span','',d.label))),
   ...week.map(day=>make('td','',cell(day,index,scales))),
   make('td','week-mean',...series.map(d=>make('span','',short(d.metric,mean(week,row=>d.values[index.get(row.key)],d.ratio)))))))));
  const keys=shown.flat().filter(Boolean).map(day=>day.key);
  const from=keys.length?datePrep('dal',keys[0]):'';
  period.textContent=from&&`${from[0].toUpperCase()+from.slice(1)} ${datePrep('al',keys.at(-1))}, una casella per notte`;
  $('calendar-first').disabled=$('calendar-previous').disabled=to<WEEKS;
  $('calendar-next').disabled=$('calendar-last').disabled=to>=all.length-1;
  legend.textContent='Colonne azzurre: ultime 14 notti. '+(series.length?'Barre da 0 a: '+series.map((d,n)=>`${d.label.toLowerCase()} ${d.metric==='usage'?number(scales[n])+' ore':number(scales[n])}`).join(', ')+'.':'');
  roving();
  if(focused)buttons().find(b=>b.dataset.night===focused)?.focus();
 }

 return {
  // series: quelle del grafico, con i valori allineati a days.
  show(next){view={...view,...next};render();},
  select(key){
   view.selected=key;
   // Una notte fuori dalle sei settimane le sposta.
   const week=all.findIndex(days=>days.some(day=>day?.key===key)),to=lastShown();
   if(!host.hidden&&week>=0&&(week>to||week<=to-WEEKS))move(week>to?week:week+WEEKS-1);
   for(const b of buttons())b.ariaPressed=String(b.dataset.night===key);
   roving(table.contains(document.activeElement)?document.activeElement:null);
  }
 };
}
