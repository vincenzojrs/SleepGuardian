// SPDX-License-Identifier: GPL-3.0-or-later
// Cosa si elimina per sempre con una notte e cosa resta (ADR 0014). Funzioni pure: non leggono e non cancellano.
import {isSummary} from '../engine/edf.js';
import {isProperties} from '../engine/philips.js';
import {PREFIX} from './polar.js';
import {SENSOR} from './sensors.js';
import {V1} from './migrate.js';

// removed: le notti già eliminate. kept: i file che contengono la notte e restano, perché servono ad altro.
export function plan(key,{sources,polar,annotations,removed}){
 const gone=new Set([...removed,key]),rows=polar.filter(r=>r.night===key);
 const attached=rows.map(r=>(r.type?SENSOR:PREFIX)+r.id+'/');
 // Di un file della scheda contano tutte le versioni insieme: ne basta una che serva altrove.
 const needed=new Map();
 for(const s of sources)needed.set(s.path,[...needed.get(s.path)??[],...s.keys]);
 const only=path=>{
  const keys=needed.get(path);
  // STR e PROP valgono per tutto l'apparecchio. Senza notti non si sa a chi serve: resta.
  return !isSummary(path.split('/').at(-1))&&!isProperties(path)&&keys.length>0&&keys.every(k=>gone.has(k));
 };
 const deleted=sources.filter(s=>attached.some(prefix=>s.path.startsWith(prefix))||only(s.path));
 const notes=annotations.filter(n=>n.night===key);
 const used=new Set(annotations.filter(n=>n.night!==key).flatMap(n=>n.media.map(m=>m.sha256)));
 const media=new Map(notes.flatMap(n=>n.media).filter(m=>!used.has(m.sha256)).map(m=>[m.sha256,m.size]));
 const staying=new Set(sources.filter(s=>!deleted.includes(s)).map(s=>s.sha256));
 const freed=new Map([...media,...deleted.filter(s=>!staying.has(s.sha256)).map(s=>[s.sha256,s.size])]);
 return {
  sources:deleted.map(({operation,path,size})=>({operation,path,size})).sort((a,b)=>a.path+a.operation<b.path+b.operation?-1:1),
  kept:[...new Set(sources.filter(s=>s.keys.includes(key)&&!deleted.includes(s)).map(s=>s.path))].sort(),
  // I file della v1 conservati interi dalla migrazione possono parlare anche di questa notte.
  migrated:sources.some(s=>s.path.startsWith(V1)),
  polar:rows.map(r=>r.id).sort(),notes:notes.map(n=>n.id).sort(),media:media.size,
  bytes:[...freed.values()].reduce((sum,size)=>sum+size,0)
 };
}
