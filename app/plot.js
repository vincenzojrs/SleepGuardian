// SPDX-License-Identifier: GPL-3.0-or-later
// Il grafico di un segnale in un intervallo. Cursore e selezione stanno sopra il canvas: la curva non si ridisegna.
import {number,clockAxis,noteTip,eventTip} from './format.js';
import {createTip} from './ui.js';
import {niceScale,timeAxis} from './axes.js';
import {drawEventSymbol} from './symbols.js';
export const LEFT=60;
const RIGHT=12,TOP=10;

// Il retino sui tratti senza campioni, con la scritta se ci sta.
function hatch(ctx,spans,{xOf,width,css,top,base}){
 for(const [from,to] of spans){
  const a=Math.max(LEFT,xOf(from)),b=Math.min(LEFT+width,xOf(to));
  ctx.save();ctx.beginPath();ctx.rect(a,top,b-a,base-top);ctx.clip();
  ctx.strokeStyle=css.getPropertyValue('--empty');ctx.lineWidth=2;ctx.beginPath();
  for(let x=a-(base-top);x<b;x+=10){ctx.moveTo(x,base);ctx.lineTo(x+base-top,top);}
  ctx.stroke();
  const text='Nessun dato',w=ctx.measureText(text).width+12;
  if(b-a>w){
   const middle=(a+b)/2,y=(top+base)/2;
   ctx.fillStyle=css.getPropertyValue('--paper');ctx.fillRect(middle-w/2,y-11,w,22);
   ctx.fillStyle=css.color;ctx.textAlign='center';ctx.fillText(text,middle,y+5);
  }
  ctx.restore();
 }
}
// La curva più chiara e una riga punteggiata sotto dove i campioni sono esclusi.
function veil(ctx,spans,{xOf,css,top,base}){
 for(const [from,to] of spans){
  const a=xOf(from),b=xOf(to);
  ctx.globalAlpha=.6;ctx.fillStyle=css.getPropertyValue('--paper');ctx.fillRect(a,top-2,b-a,base-top+4);ctx.globalAlpha=1;
  ctx.strokeStyle=css.color;ctx.lineWidth=2;ctx.setLineDash([2,3]);ctx.beginPath();ctx.moveTo(a,base-2);ctx.lineTo(b,base-2);ctx.stroke();ctx.setLineDash([]);
 }
}

// Scala e curva di un segnale. Una scala sola per window e overlay, come li dà getSignalWindow.
function curves(ctx,{view:{window,overlay,average},xOf,width,css,top,base}){
 const space={xOf,width,css,top,base};
 const both=[window,overlay].filter(w=>w&&w.lo!==null);
 const lo=both.length?Math.min(...both.map(w=>w.lo)):null,hi=both.length?Math.max(...both.map(w=>w.hi)):null;
 const scale=niceScale(lo??0,hi??1),{min,max}=scale,y=v=>base-(v-min)/(max-min)*(base-top);
 if(lo!==null){
  ctx.textAlign='right';
  for(const v of scale.ticks){ctx.fillStyle=css.color;ctx.fillText(number(v),LEFT-6,y(v)+4,LEFT-6);ctx.fillStyle=css.getPropertyValue('--line');ctx.fillRect(LEFT,y(v),width,1);}
 }
 hatch(ctx,window.missing??[],space);
 // La scala finisce sui valori tondi: un massimo o un minimo sul bordo non si taglia a metà.
 ctx.beginPath();ctx.rect(LEFT,top-2,width,base-top+4);ctx.clip();
 const curve=({extremes,segments},color,thick=1)=>{
  ctx.strokeStyle=ctx.fillStyle=css.getPropertyValue(color);ctx.lineWidth=thick;
  if(extremes){
   const columns=extremes.length/2,step=width/columns;
   for(let i=0;i<columns;i++){
    let low=extremes[2*i],high=extremes[2*i+1];if(Number.isNaN(low))continue;
    // Due colonne vicine si toccano, come farebbe la linea tra i loro campioni.
    if(i&&!Number.isNaN(extremes[2*i-1])){low=Math.min(low,extremes[2*i-1]);high=Math.max(high,extremes[2*i-2]);}
    ctx.fillRect(LEFT+i*step,y(high)-thick/2,step,y(low)-y(high)+thick);
   }
  }else{
   ctx.beginPath();
   let pen=false;
   for(const s of segments){
    // Un tratto che prosegue il precedente (blocco o file contiguo) non stacca la linea.
    pen&&=!!s.joined;
    // Polar ha l'orario di ogni campione; le finestre HRV anche la fine, gli R-R sono punti.
    const at=i=>s.times?s.times[i]:s.start+i*s.dt*1000;
    if(s.ends){s.values.forEach((v,i)=>{ctx.moveTo(xOf(at(i)),y(v));ctx.lineTo(xOf(s.ends[i]),y(v));});continue;}
    if(s.points){s.values.forEach((v,i)=>ctx.fillRect(xOf(at(i))-1,y(v)-1,2,2));continue;}
    // Un intervallo Philips è un tratto orizzontale lungo quanto dura.
    if(s.step){s.values.forEach((v,i)=>{ctx.moveTo(xOf(s.start+i*s.dt*1000),y(v));ctx.lineTo(xOf(s.start+(i+1)*s.dt*1000),y(v));});continue;}
    s.values.forEach((v,i)=>{
     if(Number.isNaN(v)){pen=false;return;}
     const x=xOf(at(i));
     if(pen)ctx.lineTo(x,y(v));
     // Un campione isolato è un punto, non sparisce.
     else{ctx.fillRect(x-.75,y(v)-.75,1.5,1.5);ctx.moveTo(x,y(v));}
     pen=true;
    });
   }
   ctx.stroke();
  }
 };
 // Con la media gli originali restano dietro, più chiari.
 if(average)ctx.globalAlpha=.45;
 curve(window,'--curve');ctx.globalAlpha=1;if(overlay)curve(overlay,'--epap');
 veil(ctx,window.excluded??[],space);
 if(average)curve(average,'--testo',2);
}

// Il cursore di più grafici insieme: tutte le scritture, poi tutte le letture, poi le posizioni. Alternandole il browser
// rifarebbe l'impaginazione a ogni grafico (#158). moves: ciò che danno i cursor, o niente per una linea nascosta.
export function settle(moves){moves.map(measure=>measure?.()).forEach(place=>place?.());}

// onZoom(da, a), onPan(inizio), onCursor(istante|null), onClick(istante), onSelect(da, a), onNote(istante). Tempi in ms.
// onStep(next): un tasto ha mosso il cursore; next(istante|null) dà quello nuovo, a partire da dove sta. name: il nome del grafico.
// selecting(): il modulo di una nota è aperto, e trascinare sceglie il suo intervallo invece di ingrandire.
// paint disegna scala e dati e può restituire ciò che va sopra gli eventi; orari, eventi, note, cursore e selezione sono uguali per tutti.
export function createPlot({onZoom,onPan,onCursor,onClick,onSelect,onNote,onStep,selecting,name,height=180,paint=curves}){
 const base=height-30;
 const element=document.createElement('div'),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 const line=document.createElement('div'),clockLabel=document.createElement('span'),label=document.createElement('span'),zoom=document.createElement('div');
 element.className='plot';element.style.setProperty('--height',height+'px');line.className='cursor';clockLabel.className='cursor-time';zoom.className='zoom';line.append(clockLabel,label);line.hidden=zoom.hidden=true;
 element.append(canvas,line,zoom);
 // Un cursore che si legge da tastiera: l'istante è il valore, ora e lettura il testo.
 element.tabIndex=0;element.role='slider';element.ariaLabel=name;
 const tip=createTip(element);
 let view=null,drag=null,mark=[null],marks=[],chosen=null;
 const width=()=>element.clientWidth-LEFT-RIGHT;
 const xOf=time=>LEFT+(time-view.start)/(view.end-view.start)*width();
 const timeAt=e=>view.start+Math.max(0,Math.min(1,(e.clientX-element.getBoundingClientRect().left-LEFT)/width()))*(view.end-view.start);

 // shown: {start, end, events, notes} e ciò che serve a paint.
 function show(shown){
  view=shown;tip.hide();
  element.ariaValueMin=0;element.ariaValueMax=Math.round((view.end-view.start)/1000);element.ariaValueNow??=0;
  const {start,end,events}=view,dpr=devicePixelRatio||1,w=element.clientWidth,css=getComputedStyle(element);
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(height*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.font='12px '+css.fontFamily;ctx.fillStyle=css.color;
  ctx.textAlign='center';
  const {step,ticks}=timeAxis(start,end,width());
  for(const time of ticks){
   // Le etichette agli estremi restano dentro il canvas.
   const text=clockAxis(time,step),half=ctx.measureText(text).width/2;
   ctx.fillText(text,Math.max(half,Math.min(w-half,xOf(time))),base+18);
  }
  // Quanto dura un evento, dove il file lo dice: dietro la curva.
  // Senza save: le prove contano i disegni dai save, uno per grafico.
  ctx.fillStyle=css.getPropertyValue('--accento-tenue');
  for(const {time,duration} of events){
   const from=Math.max(time,start),to=Math.min(time+duration*1000,end);
   if(to>from)ctx.fillRect(xOf(from),TOP,xOf(to)-xOf(from),base-TOP);
  }
  ctx.fillStyle=css.color;
  ctx.save();const over=paint(ctx,{view,xOf,width:width(),css,top:TOP,base});ctx.restore();
  // Sopra la curva: il flusso di una notte intera le coprirebbe.
  ctx.strokeStyle=css.getPropertyValue('--event');ctx.setLineDash([4,4]);ctx.beginPath();
  for(const {time,noise} of events)if(!noise&&time>=start&&time<=end){ctx.moveTo(xOf(time),TOP);ctx.lineTo(xOf(time),base);}
  ctx.stroke();ctx.setLineDash([]);
  // Il rumore segnato da solo: una riga punteggiata alla base, non la linea di una scelta fatta a mano.
  ctx.strokeStyle=css.color;ctx.lineWidth=2;ctx.setLineDash([2,3]);ctx.beginPath();
  for(const {time,duration,noise} of events){
   const from=Math.max(time,start),to=Math.min(time+(duration??0)*1000,end);
   if(noise&&to>from){ctx.moveTo(xOf(from),base-2);ctx.lineTo(xOf(to),base-2);}
  }
  ctx.stroke();ctx.setLineDash([]);ctx.lineWidth=1;
  for(const {time,text,type} of events)if(time>=start&&time<=end)drawEventSymbol(ctx,text??type,xOf(time),TOP-4,css);
  // Ciò che le linee degli eventi non devono attraversare, come le scritte della mappa Glasgow.
  over?.();
  place();
  for(const chip of [clockLabel,label])chip.style.maxWidth=w-2+'px';
  // La linea resta sul suo istante anche se l'intervallo è cambiato.
  settle([cursor(...mark)]);
 }
 // Le note e la scelta di quella in corso stanno sopra il canvas: cambiarle non ridisegna la curva.
 function place(){
  marks.forEach(m=>m.remove());marks=[];
  if(!view)return;
  const add=({start,end},className)=>{
   if(end<view.start||start>view.end)return;
   const m=document.createElement('div'),x=xOf(Math.max(start,view.start));
   m.className=className;m.style.left=x+'px';m.style.width=Math.max(0,xOf(Math.min(end,view.end))-x)+'px';
   element.insertBefore(m,line);marks.push(m);
  };
  for(const note of view.notes)add(note,'note-mark');
  if(chosen)add(chosen,'draft');
 }
 // La scelta della nota in corso, o null.
 function draft(range){chosen=range;place();}
 function notes(list){if(view){view.notes=list;place();}}
 // Scrive i testi e dà la misura, che dà la posizione: si chiudono con settle.
 function cursor(time,text='',at=''){
  mark=[time,text,at];
  if(view&&time!==null){element.ariaValueNow=Math.max(0,Math.min(view.end-view.start,time-view.start))/1000;element.ariaValueText=text?`${at}, ${text}`:at;}
  line.hidden=!view||time===null||time<view.start||time>view.end;
  if(line.hidden)return;
  label.textContent=text;label.hidden=!text;clockLabel.textContent=at;
  return ()=>{
   const x=xOf(time),inside=element.clientWidth,chips=[clockLabel,label].map(chip=>[chip,chip.offsetWidth]);
   return ()=>{
    line.style.left=x+'px';
    // Centrate sulla linea, ma dentro il grafico.
    for(const [chip,w] of chips)chip.style.left=Math.max(-x,Math.min(inside-w-x-1,-w/2))+'px';
   };
  };
 }
 function clear(){view=drag=null;element.ariaValueText=null;element.ariaValueNow='0';place();canvas.width=canvas.width;cursor(null);zoom.hidden=true;tip.hide();}
 // Eventi entro 6 px e note sotto il puntatore; se coincidono si leggono tutti.
 function explain(e){
  const x=e.clientX-element.getBoundingClientRect().left;
  tip.show([...view.events.filter(event=>event.time>=view.start&&event.time<=view.end&&Math.abs(xOf(event.time)-x)<=6).map(eventTip),
   ...view.notes.filter(n=>n.end>=view.start&&n.start<=view.end&&x>=xOf(n.start)-6&&x<=xOf(n.end)+6).map(noteTip)],x,14);
 }

 // Il primo tasto parte da dov'è il cursore, o dall'inizio della vista. Invio vale come un clic.
 // anchor: il primo Invio a modulo aperto; il secondo chiude l'intervallo, come il trascinamento.
 let anchor=null;
 const inside=time=>time===null||time<view.start||time>view.end?view.start:time;
 element.onkeydown=e=>{
  if(!view||e.altKey||e.ctrlKey||e.metaKey||!['ArrowLeft','ArrowRight','Home','End','Enter'].includes(e.key))return;
  // Le frecce qui sono del cursore: la pagina non sposta la vista.
  e.preventDefault();
  if(e.key==='Enter')return void onStep(time=>{
   const at=inside(time);
   if(selecting?.()&&anchor!==null&&anchor!==at){onSelect(Math.min(anchor,at),Math.max(anchor,at));anchor=null;}
   else{anchor=selecting?.()?at:null;onClick(at);}
   return at;
  });
  const step=(view.end-view.start)/width()*(e.shiftKey?10:1),{start,end}=view;
  onStep(time=>({Home:start,End:end,ArrowLeft:Math.max(start,inside(time)-step),ArrowRight:Math.min(end,inside(time)+step)})[e.key]);
 };
 // Col mouse il fuoco non muove niente: la linea è già sotto il puntatore.
 element.onfocus=()=>{if(view&&element.matches(':focus-visible'))onCursor(inside(mark[0]));};
 element.onblur=()=>{anchor=null;onCursor(null);};
 element.onpointerdown=e=>{
  if(!view||e.button)return;
  anchor=null;
  drag={x:e.clientX,y:e.clientY,time:timeAt(e),pan:e.shiftKey,start:view.start,span:view.end-view.start};
  element.setPointerCapture(e.pointerId);
 };
 element.onpointermove=e=>{
  if(!view)return;
  onCursor(timeAt(e));
  if(drag)tip.hide();else explain(e);
  if(drag?.pan)onPan(drag.start-(e.clientX-drag.x)/width()*drag.span);
  else if(drag){
   const a=xOf(drag.time),b=xOf(timeAt(e));
   zoom.hidden=false;zoom.style.left=Math.min(a,b)+'px';zoom.style.width=Math.abs(a-b)+'px';
  }
 };
 element.onpointerup=e=>{
  const done=drag;drag=null;zoom.hidden=true;
  if(!done||done.pan)return;
  // Sotto i 5 px è un clic, non un trascinamento.
  // In verticale non è né un clic né una scelta.
  if(Math.abs(e.clientX-done.x)<5)return void(Math.abs(e.clientY-done.y)<5&&onClick?.(done.time));
  const time=timeAt(e);(selecting?.()?onSelect:onZoom)(Math.min(done.time,time),Math.max(done.time,time));
 };
 element.onpointercancel=()=>{drag=null;zoom.hidden=true;};
 element.onpointerleave=()=>{tip.hide();if(!drag)onCursor(null);};
 // A modulo aperto i due clic hanno già scelto l'istante.
 element.ondblclick=e=>{if(view&&!selecting?.())onNote(timeAt(e));};

 // Colonne in pixel del dispositivo.
 return {element,show,cursor,notes,draft,clear,get width(){return width();},get pixels(){return Math.max(1,Math.round(width()*(devicePixelRatio||1)));}};
}
