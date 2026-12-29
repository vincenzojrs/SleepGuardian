// SPDX-License-Identifier: GPL-3.0-or-later
// La forma di ogni tipo di evento: si riconosce anche senza colore (docs/design/sleepguardian.md).
const STYLES={
 'Obstructive apnea':['triangle-up',true,'--testo'],
 'Central apnea':['triangle-up',false,'--testo'],
 'Hypopnea':['square',true,'--accento-medio'],
 'RERA':['diamond',true,'--dato-azzurro'],
 'Apnea':['triangle-down',false,'--testo'],
 'Clear airway apnea':['circle',false,'--testo'],
 'Flow limitation':['square',false,'--accento-medio'],
 'Vibratory snore':['diamond',false,'--dato-azzurro']
};
export const EVENT_TYPES=Object.keys(STYLES);
// Vertici in un riquadro da -1 a 1. Il cerchio non ne ha.
const POINTS={'triangle-up':[[0,-1],[1,1],[-1,1]],'triangle-down':[[-1,-1],[1,-1],[0,1]],square:[[-.85,-.85],[.85,-.85],[.85,.85],[-.85,.85]],diamond:[[0,-1],[1,0],[0,1],[-1,0]]};

export function eventStyle(type){
 const [shape,filled,token]=Object.hasOwn(STYLES,type)?STYLES[type]:['circle',true,'--dato-ardesia'];
 return {shape,filled,token};
}

export function drawEventSymbol(ctx,type,x,y,css,size=8){
 const {shape,filled,token}=eventStyle(type),r=size/2,colour=css.getPropertyValue(token);
 ctx.beginPath();
 if(shape==='circle')ctx.arc(x,y,r,0,2*Math.PI);
 else{POINTS[shape].forEach(([px,py],i)=>ctx[i?'lineTo':'moveTo'](x+px*r,y+py*r));ctx.closePath();}
 // Vuota: il fondo copre la linea dell'evento, poi il bordo.
 ctx.fillStyle=filled?colour:css.getPropertyValue('--paper');ctx.fill();
 if(!filled){ctx.strokeStyle=colour;ctx.lineWidth=1.5;ctx.stroke();}
}

export function createEventSymbol(type,size=10){
 const {shape,filled,token}=eventStyle(type),make=name=>document.createElementNS('http://www.w3.org/2000/svg',name);
 const svg=make('svg'),mark=make(shape==='circle'?'circle':'polygon');
 for(const [name,value] of Object.entries({class:'event-symbol',width:size,height:size,viewBox:'0 0 12 12','aria-hidden':'true','data-shape':shape,'data-filled':filled}))svg.setAttribute(name,value);
 if(shape==='circle'){mark.setAttribute('cx',6);mark.setAttribute('cy',6);mark.setAttribute('r',5);}
 else mark.setAttribute('points',POINTS[shape].map(([x,y])=>`${6+x*5},${6+y*5}`).join(' '));
 mark.style.fill=filled?`var(${token})`:'none';
 if(!filled){mark.style.stroke=`var(${token})`;mark.style.strokeWidth='1.5';}
 svg.append(mark);
 return svg;
}
