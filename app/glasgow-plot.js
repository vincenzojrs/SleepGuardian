// SPDX-License-Identifier: GPL-3.0-or-later
// Il grafico Glasgow della notte: una mappa con una striscia per il totale e una per componente, oppure le curve. Assi, cursore e selezione sono quelli dei segnali.
import {createPlot,LEFT} from './plot.js';
import {number} from './format.js';
import {createSelector} from './ui.js';
import {COMPONENTS} from '../engine/glasgow.js';
const ROWS=[['overall','Totale'],...COMPONENTS],ROW=26,HEIGHT=ROWS.length*ROW+40;
// Al massimo tre curve insieme: le distingue il tratto, nell'ordine dell'elenco.
const STROKES=[['solid',[]],['dashed',[9,5]],['dotted',[2,4]]];
// Il totale va da 0 a 9, le componenti da 0 a 1.
const share=(bin,key)=>key==='overall'?bin.overall/9:bin[key];

// Il nome sta sopra la sua striscia: così il margine è quello degli altri grafici e gli orari sono allineati.
function map(ctx,{view:{bins},width,css,top}){
 // Bordi sui pixel dello schermo: altrimenti due colonne vicine si coprono in parte e nascono strisce che non esistono.
 const dpr=devicePixelRatio||1,x=i=>Math.round((LEFT+i*width/bins.length)*dpr)/dpr;
 const full=css.getPropertyValue('--glasgow'),paper=css.getPropertyValue('--paper');
 ROWS.forEach(([key,label],row)=>{
  const y=top+row*ROW;
  ctx.fillStyle=css.getPropertyValue('--empty');ctx.fillRect(LEFT,y+13,width,12);
  bins.forEach((bin,i)=>{
   if(!bin.count)return;
   // Zero si distingue dal vuoto: una tinta appena visibile.
   const strip=[x(i),y+13,x(i+1)-x(i),12];
   ctx.fillStyle=paper;ctx.fillRect(...strip);
   ctx.globalAlpha=.08+.92*share(bin,key);ctx.fillStyle=full;ctx.fillRect(...strip);ctx.globalAlpha=1;
  });
 });
 return ()=>{
  ctx.textAlign='left';
  ROWS.forEach(([,label],row)=>{
   const y=top+row*ROW;
   ctx.fillStyle=paper;ctx.fillRect(LEFT,y,ctx.measureText(label).width+6,13);
   ctx.fillStyle=css.color;ctx.fillText(label,LEFT,y+10);
  });
 };
}

// Il totale si legge a sinistra (0-9), le componenti a destra (0-1). Una colonna vuota interrompe la curva.
function curves(ctx,{view:{bins},width,css,top,base},series){
 const y=v=>base-v*(base-top),x=i=>LEFT+(i+.5)*width/bins.length;
 for(const v of [0,.5,1]){
  ctx.fillStyle=css.getPropertyValue('--line');ctx.fillRect(LEFT,y(v),width,1);
  ctx.fillStyle=css.color;ctx.textAlign='right';ctx.fillText(number(v*9),LEFT-6,y(v)+4);ctx.fillText(number(v),LEFT+width-2,y(v)+(v===1?12:-4));
 }
 ctx.strokeStyle=ctx.fillStyle=css.getPropertyValue('--testo');ctx.lineWidth=2;
 series.forEach((key,i)=>{
  ctx.setLineDash(STROKES[i][1]);ctx.beginPath();
  bins.forEach((bin,i)=>{if(bin.count)ctx[bins[i-1]?.count?'lineTo':'moveTo'](x(i),y(share(bin,key)));});
  ctx.stroke();
  // Un punto isolato non ha linea.
  bins.forEach((bin,i)=>{if(bin.count&&!bins[i-1]?.count&&!bins[i+1]?.count)ctx.fillRect(x(i)-2,y(share(bin,key))-2,4,4);});
 });
 ctx.setLineDash([]);
}

// Le scelte salvate, o quelle iniziali della v1.
export const chosen=saved=>({mode:saved?.mode==='curves'?'curves':'map',
 series:Array.isArray(saved?.series)?ROWS.map(([key])=>key).filter(key=>saved.series.includes(key)).slice(0,STROKES.length):['overall','flatTop','topHeavy']});

// Stesse funzioni di createPlot. choice: {mode, series}, che si cambia qui; onChoice() quando cambia. show riceve anche bins, come li dà getGlasgowBins, oppure note: il motivo per cui mancano.
export function createGlasgowPlot({choice,onChoice,...handlers}){
 const element=document.createElement('div'),hint=document.createElement('p');
 const plot=createPlot({...handlers,height:HEIGHT,paint:(ctx,space)=>space.view.bins?choice.mode==='map'?map(ctx,space):curves(ctx,space,choice.series):undefined});
 let shown=null;
 const kind=document.createElement('div'),list=document.createElement('fieldset');
 const select=createSelector({label:'Tipo di grafico Glasgow',options:[['map','Mappa'],['curves','Curve']],value:choice.mode,
  onChange:mode=>{choice.mode=mode;sync();onChoice();}});
 list.className='series';list.ariaLabel='Curve Glasgow';
 const full=document.createElement('p');
 full.className='hint full';full.textContent=`Al massimo ${STROKES.length} curve insieme: togline una per sceglierne un'altra.`;
 list.append(...ROWS.map(([key,name])=>{
  const label=document.createElement('label'),input=document.createElement('input'),stroke=document.createElement('span');
  label.className='ap-casella';
  input.type='checkbox';input.value=key;input.checked=choice.series.includes(key);
  input.onchange=()=>{choice.series=ROWS.map(([k])=>k).filter(k=>k===key?input.checked:choice.series.includes(k));sync();onChoice();};
  stroke.className='stroke';stroke.ariaHidden='true';
  label.append(input,stroke,name);
  return label;
 }));
 // Il tratto di ogni curva accesa, e il limite.
 function sync(){
  const max=choice.series.length>=STROKES.length;
  for(const input of list.querySelectorAll('input')){
   input.disabled=max&&!input.checked;
   const at=choice.series.indexOf(input.value);
   input.nextElementSibling.dataset.stroke=at<0?'':STROKES[at][0];
  }
  list.hidden=choice.mode==='map';full.hidden=choice.mode==='map'||!max;
 }
 sync();
 // Che cosa si sta guardando, o perché non si vede.
 const explain=({bins,note})=>note??(!bins.some(b=>b.count)?'Nessuna inspirazione inizia in questo intervallo.'
  :choice.mode==='map'?'Più intenso: più respiri con quel difetto. Grigio: nessuna inspirazione.'
  :choice.series.length?'Ogni punto è la media dei respiri vicini. Totale a sinistra (0-9), componenti a destra (0-1).':'Scegli almeno una curva.');
 hint.className='hint';hint.role='status';kind.className='hint choice';kind.append('Grafico ',select);element.append(kind,list,full,hint,plot.element);
 return {
  element,notes:plot.notes,draft:plot.draft,get pixels(){return plot.pixels;},
  // Quante colonne chiedere, come nella v1: una curva ha un punto ogni 4 pixel e mai sotto i 30 secondi.
  // La mappa una colonna per pixel CSS, ma mai sotto i dieci secondi: tra un respiro e l'altro sembrerebbe una pausa.
  columns:span=>Math.max(1,choice.mode==='map'?Math.min(plot.width,Math.floor(span/10000)):Math.min(Math.floor(plot.width/4),Math.floor(span/30000))),
  show(next){
   shown=next;
   hint.textContent=explain(next);
   plot.show(next);
  },
  cursor(time,at){
   if(time===null||!shown?.bins)return plot.cursor(time,'',at);
   const {start,end,bins}=shown,bin=bins[Math.min(bins.length-1,Math.floor((time-start)/(end-start)*bins.length))];
   return plot.cursor(time,bin?.count?`Glasgow medio ${number(bin.overall)}`:'nessuna inspirazione',at);
  },
  clear(){shown=null;hint.textContent='';plot.clear();}
 };
}
