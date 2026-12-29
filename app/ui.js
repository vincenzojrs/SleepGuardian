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

const ICONS={'arrow-up':'M9 15V3M4.5 7.5 9 3l4.5 4.5','arrow-down':'M9 3v12M4.5 10.5 9 15l4.5-4.5',
 text:'M3 4h12v8H8l-3 3v-3H3zM6 7h6M6 9.5h4',audio:'M7 4.5a2 2 0 0 1 4 0V9a2 2 0 0 1-4 0zM4.5 8.5a4.5 4.5 0 0 0 9 0M9 13v2.5',image:'M3 4h12v10H3zM3 12l3.5-3.5 3 3L12 9l3 3M11.5 6.8h.1'};
export function iconSvg(name){
 const make=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag),svg=make('svg'),path=make('path');
 for(const [key,value] of Object.entries({width:18,height:18,viewBox:'0 0 18 18',fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
 path.setAttribute('d',ICONS[name]);svg.append(path);
 return svg;
}
