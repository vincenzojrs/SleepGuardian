// SPDX-License-Identifier: GPL-3.0-or-later
// Comandi comuni del design system (docs/design/componenti.md) che si costruiscono da script.

// options: [[valore, testo]]. .value dice la voce scelta e la si può assegnare; onChange solo se la sceglie la persona.
export function createSelector({label,options,value,onChange,id}){
 const box=document.createElement('div');
 box.className='ap-selettore';box.role='group';box.ariaLabel=label;if(id)box.id=id;
 let current;
 const set=next=>{current=next;for(const b of box.children)b.ariaPressed=String(b.value===next);};
 box.append(...options.map(([option,text])=>{
  const b=document.createElement('button');b.type='button';b.value=option;b.textContent=text;
  b.onclick=()=>{if(current!==option){set(option);onChange?.(option);box.dispatchEvent(new Event('change',{bubbles:true}));}};
  return b;
 }));
 Object.defineProperty(box,'value',{get:()=>current,set});
 set(value);
 return box;
}

const ICONS={gear:'M9 6.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM7.7 2h2.6l.4 1.9 1.3.6 1.7-1 1.8 1.8-1 1.7.6 1.3 1.9.4v2.6l-1.9.4-.6 1.3 1 1.7-1.8 1.8-1.7-1-1.3.6-.4 1.9H7.7l-.4-1.9-1.3-.6-1.7 1-1.8-1.8 1-1.7-.6-1.3L1 11.3V8.7l1.9-.4.6-1.3-1-1.7 1.8-1.8 1.7 1 1.3-.6z',
 grip:'M7 4.5h.1M11 4.5h.1M7 9h.1M11 9h.1M7 13.5h.1M11 13.5h.1',
 text:'M3 4h12v8H8l-3 3v-3H3zM6 7h6M6 9.5h4',audio:'M7 4.5a2 2 0 0 1 4 0V9a2 2 0 0 1-4 0zM4.5 8.5a4.5 4.5 0 0 0 9 0M9 13v2.5',image:'M3 4h12v10H3zM3 12l3.5-3.5 3 3L12 9l3 3M11.5 6.8h.1',video:'M3 5h8v8H3zM11 8l4-2.5v7L11 10'};
export const noteIcon=media=>['audio','video'].find(kind=>media.some(m=>m.type.startsWith(kind+'/')))??(media.length?'image':'text');
export function iconSvg(name){
 const make=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag),svg=make('svg'),path=make('path');
 for(const [key,value] of Object.entries({width:18,height:18,viewBox:name==='gear'?'0 0 19 20':'0 0 18 18',fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
 path.setAttribute('d',ICONS[name]);svg.append(path);
 return svg;
}

// Un menu (popover) si apre accanto al suo pulsante, senza uscire dalla finestra.
export function beside(button,menu){
 const place=()=>{
  const from=button.getBoundingClientRect(),{offsetWidth:width,offsetHeight:height}=menu;
  menu.style.left=Math.max(8,Math.min(innerWidth-width-8,from.left))+'px';
  // Anche con il pulsante fuori dalla finestra, il menu resta dentro.
  menu.style.top=Math.max(8,Math.min(innerHeight-height-8,from.bottom+height>innerHeight?from.top-height:from.bottom))+'px';
 };
 menu.addEventListener('toggle',e=>{if(e.newState==='open')place();});
 // Il contenuto può allungarsi a menu aperto.
 new ResizeObserver(()=>{if(menu.matches(':popover-open'))place();}).observe(menu);
}

// Il testo al passaggio del mouse o col fuoco, dentro il suo contenitore. Da rimettere se il contenitore si svuota.
export function createTip(host){
 const element=document.createElement('div');
 element.className='tip';element.hidden=true;
 host.append(element);
 return {
  element,
  // lines: le righe, o nessuna. x: il centro, in px del contenitore.
  show(lines,x,top){
   element.hidden=!lines.length;
   if(!lines.length)return;
   element.textContent=lines.join('\n');element.style.top=top+'px';element.style.left='0';
   element.style.left=Math.max(0,Math.min(host.clientWidth-element.offsetWidth,x-element.offsetWidth/2))+'px';
  },
  hide(){element.hidden=true;}
 };
}

// Un riquadro che rifà i suoi pulsanti: chi li usa da tastiera non deve ritrovarsi in cima alla pagina.
// Il fuoco va sul riquadro, mai su un comando comparso: un Invio dato per quello di prima lo premerebbe.
export function keepFocus(box){
 let last=null;
 box.tabIndex=-1;
 // Chi esce dal riquadro, anche cliccando nel vuoto, non va richiamato.
 document.addEventListener('focusin',e=>{last=box.contains(e.target)?e.target:null;},true);
 document.addEventListener('pointerdown',e=>{if(!box.contains(e.target))last=null;},true);
 new MutationObserver(()=>{
  if(last&&!last.isConnected&&document.activeElement===document.body){last=null;box.focus();}
 }).observe(box,{childList:true,subtree:true});
}
