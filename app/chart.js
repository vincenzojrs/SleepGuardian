// SPDX-License-Identifier: GPL-3.0-or-later
// Un grafico per metrica, una colonna per giorno di calendario. Si vede solo il periodo scelto: non c'è scorrimento nativo.
import {niceScale} from './axes.js';
import {number,dateShort} from './format.js';
import {beside,iconSvg} from './ui.js';

const HEIGHT=120,TOP=8,BASE=108,LEFT=48,AXIS=24,LABEL=92;

const make=(tag,className,text)=>{const e=document.createElement(tag);if(className)e.className=className;if(text!==undefined)e.textContent=text;return e;};

export const noteCount=n=>n===1?'1 nota':n+' note';

// onHover(key|null), onSelect(key|null), onMove(from): la notte scelta è fuori dal periodo. onOrder(metric,altra|-1|1|null).
export function createCharts({host,onHover,onSelect,onMove,onOrder}){
 const list=make('div','charts-list'),axis=make('canvas','chart-axis'),noteRow=make('div','chart-notes'),cards=new Map();
 host.replaceChildren(list,axis,noteRow);
 let days=[],series=[],from=0,span=90,recentFrom='',selected=null,notes={},width=0,frame=0,visible=false,stale=false,dragged=null;

 // Più richieste nello stesso fotogramma fanno un disegno solo. A vista nascosta si aspetta che ricompaia.
 function request(){
  stale=true;
  if(visible&&!frame)frame=requestAnimationFrame(()=>{frame=0;if(visible)draw();});
 }
 const slot=()=>(width-LEFT)/span;
 const shown=()=>days.slice(from,from+span);

 function card(metric){
  let found=cards.get(metric);
  if(found)return found;
  const element=make('section','metric-chart'),header=make('header'),title=make('h3'),note=make('span','ap-nota'),handle=make('span','handle'),
   actions=make('button','ap-btn ap-btn--icona'),menu=make('div','ap-menu curve-menu'),canvas=make('canvas');
  element.dataset.metric=metric;
  actions.type='button';actions.append(iconSvg('grip'));menu.popover='auto';actions.popoverTargetElement=menu;beside(actions,menu);
  const item=(text,what)=>{const b=make('button','',text);b.type='button';b.onclick=()=>{menu.hidePopover();onOrder(metric,what);};menu.append(b);return b;};
  const up=item('Sposta su',-1),down=item('Sposta giù',1);item('Togli',null);
  handle.title='Trascina per riordinare';handle.draggable=true;handle.append(actions);
  handle.ondragstart=e=>{dragged=metric;e.dataTransfer.setData('text/plain',metric);e.dataTransfer.effectAllowed='move';};
  handle.ondragend=()=>{dragged=null;list.querySelector('.target')?.classList.remove('target');};
  element.ondragover=e=>{if(dragged&&dragged!==metric){e.preventDefault();element.classList.add('target');}};
  element.ondragleave=e=>{if(!element.contains(e.relatedTarget))element.classList.remove('target');};
  element.ondrop=e=>{if(!dragged)return;e.preventDefault();element.classList.remove('target');onOrder(dragged,metric);};
  canvas.onpointermove=e=>onHover(days[index(e)]?.key??null);
  canvas.onpointerleave=()=>onHover(null);
  canvas.onclick=e=>select(nearest(index(e)));
  header.append(title,note,handle);element.append(header,menu,canvas);
  cards.set(metric,found={element,title,note,actions,up,down,canvas});
  return found;
 }

 // Il giorno sotto il puntatore.
 function index(e){
  // La larghezza è quella vera: il clic può arrivare prima di un nuovo disegno.
  const x=e.clientX-e.currentTarget.getBoundingClientRect().left-LEFT;
  return from+Math.max(0,Math.min(shown().length-1,Math.floor(x/((e.currentTarget.clientWidth-LEFT)/span))));
 }
 // La notte più vicina a quel giorno, nel periodo.
 function nearest(at){
  for(let d=0;d<span;d++)for(const i of [at-d,at+d])if(i>=from&&i<from+span&&days[i]?.row)return days[i].key;
  return selected;
 }

 function size(canvas,height){
  const dpr=devicePixelRatio||1,w=Math.round(width*dpr),h=Math.round(height*dpr),ctx=canvas.getContext('2d');
  if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h;
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
  return ctx;
 }
 function draw(){
  // In una vista nascosta non c'è larghezza: si disegna quando ricompare.
  if(!host.clientWidth)return;
  stale=false;
  width=host.clientWidth;
  if(!series.length)return;
  const css=getComputedStyle(host),colour=name=>css.getPropertyValue(name),view=shown(),step=slot(),bar=Math.max(1,step*.8),x=i=>LEFT+i*step;
  const at=view.findIndex(day=>day.key===selected);
  for(const {metric,values,average,unit} of series){
   const ctx=size(cards.get(metric).canvas,HEIGHT),slice=values.slice(from,from+span),mean=average.slice(from,from+span);
   const known=[...slice,...mean].filter(v=>v!==null);
   const {min,max,ticks}=niceScale(Math.min(0,...known),Math.max(0,...known)||1,4),y=v=>BASE-(v-min)/(max-min)*(BASE-TOP),zero=y(0);
   ctx.font='12px '+css.fontFamily;ctx.textAlign='right';
   for(const tick of ticks){
    ctx.fillStyle=colour('--filetto');ctx.fillRect(LEFT,Math.round(y(tick)),width-LEFT,1);
    ctx.fillStyle=css.color;ctx.fillText(number(tick)+(unit==='h'?' h':''),LEFT-8,y(tick)+4);
   }
   view.forEach((day,i)=>{
    if(day.excluded){
     ctx.strokeStyle=css.color;ctx.lineWidth=1;ctx.setLineDash([3,3]);ctx.strokeRect(x(i)+.5,TOP+.5,Math.max(1,bar-1),BASE-TOP-1);ctx.setLineDash([]);
    }
    const v=slice[i];
    if(v===null)return;
    ctx.fillStyle=colour(day.key>=recentFrom?'--accento':'--dato-passato');
    // Due pixel anche per lo zero: si distingue da un giorno senza dato.
    ctx.fillRect(x(i)+(step-bar)/2,Math.min(zero,y(v)),bar,Math.max(2,Math.abs(zero-y(v))));
   });
   ctx.strokeStyle=ctx.fillStyle=colour('--testo');ctx.lineWidth=1.6;ctx.beginPath();
   mean.forEach((v,i)=>{
    if(v===null)return;
    const px=x(i)+step/2,py=y(v);
    if(i&&mean[i-1]!==null)ctx.lineTo(px,py);
    else{
     ctx.moveTo(px,py);
     // Un punto solo tra due vuoti non farebbe linea.
     if((mean[i+1]??null)===null)ctx.fillRect(px-1,py-1,2,2);
    }
   });
   ctx.stroke();
   if(at>=0){ctx.strokeStyle=colour('--accento-forte');ctx.lineWidth=2;ctx.strokeRect(Math.min(x(at),width-Math.max(3,step)-1),1,Math.max(3,step),HEIGHT-2);}
  }
  const ctx=size(axis,AXIS),every=Math.max(1,Math.ceil(LABEL/step)),multiYear=view.length>0&&view[0].key.slice(0,4)!==view.at(-1).key.slice(0,4);
  ctx.fillStyle=css.color;ctx.font='12px '+css.fontFamily;ctx.textAlign='center';
  // Dal mezzo del primo intervallo, così la prima data non va spinta sopra la seconda.
  view.forEach((day,i)=>{if(i%every===Math.floor(every/2))ctx.fillText(dateShort(day.key,multiYear),Math.max(LABEL/2,Math.min(width-LABEL/2,x(i)+step/2)),16);});
  // Un segno per giorno con note, sotto la sua colonna. La riga dei valori dice quante sono.
  const marks=view.flatMap((day,i)=>{
   if(!notes[day.key])return [];
   const mark=make('span','chart-note');
   mark.style.left=x(i)+step/2+'px';mark.title=`${dateShort(day.key,true)}: ${noteCount(notes[day.key])}`;mark.dataset.night=day.key;
   mark.append(iconSvg('text'));
   return [mark];
  });
  // La riga resta finché l'archivio ha note: scorrendo non sposta i comandi.
  noteRow.hidden=!Object.keys(notes).length;
  noteRow.replaceChildren(make('span','chart-notes-label','Note'),...marks);
 }

 function select(key){if(key===selected)return;selected=key;onSelect(key);request();}
 // Sceglie la notte e, se serve, sposta il periodo.
 function reveal(key){
  const i=days.findIndex(day=>day.key===key);
  if(i>=0&&i<from)onMove(i);else if(i>=from+span)onMove(i-span+1);
  select(key);
 }
 host.onkeydown=e=>{
  // La tastiera dei pulsanti dentro il grafico resta loro.
  if(e.target!==host||e.altKey||e.ctrlKey||e.metaKey||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();
  const nights=days.flatMap((day,i)=>day.row?[i]:[]);
  if(!nights.length)return;
  const now=nights.findIndex(i=>days[i].key===selected),last=nights.length-1;
  const i=nights[{Home:0,End:last,ArrowLeft:now<0?last:Math.max(0,now-1),ArrowRight:now<0?last:Math.min(last,now+1)}[e.key]];
  onHover(null);
  reveal(days[i].key);
 };
 new ResizeObserver(()=>{if(host.clientWidth!==width)request();}).observe(host);
 addEventListener('resize',request);
 new IntersectionObserver(entries=>{visible=entries.at(-1).isIntersecting;if(visible&&stale)request();}).observe(host);

 return {
  // series: [{metric,label,name,unit,values,average,state}], valori allineati a days. recentFrom: da qui le colonne sono azzurre.
  show(view){
   ({days,series,from,span,recentFrom,notes}=view);
   const wanted=series.map(s=>s.metric);
   for(const [metric,{element}] of cards)if(!wanted.includes(metric)){element.remove();cards.delete(metric);}
   series.forEach(({metric,label,name,unit,state},i)=>{
    const found=card(metric);
    const small=make('span','',unit&&unit!=='h'?' '+unit:'');
    found.title.replaceChildren(label,small);
    found.note.textContent=state;
    found.canvas.ariaLabel=`${label}, una colonna per notte. I valori sono nella riga sotto i grafici.`;found.canvas.role='img';
    found.actions.ariaLabel=`Sposta o togli: ${name??label}`;
    found.up.disabled=!i;found.down.disabled=i===series.length-1;
    // Spostare un grafico già al suo posto toglierebbe il fuoco.
    if(list.children[i]!==found.element)list.insertBefore(found.element,list.children[i]??null);
   });
   axis.hidden=!series.length;
   if(!series.length)noteRow.hidden=true;
   if(selected!==null&&!days.some(day=>day.key===selected&&day.row))select(null);
   request();
  },
  reveal,select,
  // false: quel grafico non c'è più.
  focus(metric){cards.get(metric)?.actions.focus();return cards.has(metric);}
 };
}
