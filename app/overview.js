// SPDX-License-Identifier: GPL-3.0-or-later
// La barra che scorre tutto l'archivio: miniatura della prima metrica, cursore, prima e ultima notte.
import {dateShort,number} from './format.js';

const $=id=>document.getElementById(id);
const HEIGHT=32;

// onMove(from): il primo giorno del periodo.
export function createOverview({host,onMove}){
 const canvas=host.querySelector('canvas'),range=host.querySelector('input'),first=$('first-night'),last=$('last-night');
 let view={days:[],values:[],from:0,span:90};
 const end=()=>Math.max(0,view.days.length-view.span);
 range.oninput=()=>onMove(range.valueAsNumber);
 // Il pulsante si spegne: il fuoco va sulla barra.
 first.onclick=()=>{onMove(0);range.focus();};
 last.onclick=()=>{onMove(end());range.focus();};

 function draw(){
  const width=canvas.clientWidth,{days,values,from,span}=view;
  if(!width)return;
  const dpr=devicePixelRatio||1,ctx=canvas.getContext('2d'),css=getComputedStyle(canvas);
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(HEIGHT*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  if(!days.length)return;
  const step=width/Math.max(days.length,span),max=values.reduce((a,v)=>Math.max(a,v??0),0)||1;
  ctx.fillStyle=css.getPropertyValue('--dato-passato');
  values.forEach((v,i)=>{if(v!==null)ctx.fillRect(i*step,HEIGHT-Math.max(2,v/max*HEIGHT),Math.max(1,step),Math.max(2,v/max*HEIGHT));});
  ctx.strokeStyle=css.getPropertyValue('--accento');ctx.lineWidth=2;
  ctx.strokeRect(from*step+1,1,Math.max(3,Math.min(span,days.length)*step-2),HEIGHT-2);
 }
 new ResizeObserver(draw).observe(canvas);

 // values: la prima metrica su tutti i giorni.
 return {show(next){
  view=next;
  const {days,from}=view;
  host.hidden=!days.length;
  range.max=end();range.value=from;range.disabled=!end();
  // Ai lettori di schermo serve la data, non il numero.
  if(days.length)range.ariaValueText=dateShort(days[from].key,true);
  first.disabled=from<=0;last.disabled=from>=end();
  const nights=days.filter(day=>day.row).length;
  $('overview-first').textContent=days.length?dateShort(days[0].key,true):'';
  $('overview-last').textContent=days.length?dateShort(days.at(-1).key,true):'';
  $('overview-count').textContent=nights===1?'1 notte':`Scorri ${number(nights)} notti`;
  draw();
 }};
}
