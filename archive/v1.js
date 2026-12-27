// SPDX-License-Identifier: GPL-3.0-or-later
// La cartella sincronizzata della v1 (BreathPAPGuardian), sola lettura: l'ultima pubblicazione, verificata (ADR 0008).
import {hex,through} from '../engine/polar-blocks.js';
import {readTable} from '../engine/sqlite.js';
import {fail} from './archive.js';

export const STORES=['files','markers','external','tombstones','analysis','preferences'];
export const damaged=what=>fail('DAMAGED',`I dati della v1 sono alterati o incompleti (${what}): non si migra niente.`);
const inflate=bytes=>through(bytes,new DecompressionStream('deflate'));

// I riferimenti ai blob dentro un record. I vettori di soli numeri non ne contengono.
export function refs(value,found){
 if(!value||typeof value!=='object')return found;
 if(typeof value.__ref==='string')found.add(value.__ref);
 else if(Array.isArray(value)){for(const item of value)if(item&&typeof item==='object')refs(item,found);}
 else for(const item of Object.values(value))refs(item,found);
 return found;
}

// Un record come la v1 lo salva: JSON compresso.
export async function unpack(store,id,payload){
 let record;
 try{record=JSON.parse(new TextDecoder().decode(await inflate(payload)));}catch{throw damaged(`${store}/${id}`);}
 if(!STORES.includes(store)||record?.id!==id)throw damaged(`${store}/${id}`);
 // I campioni già interpretati non servono alla migrazione e pesano più di tutto il resto.
 delete record.parsed;
 return record;
}

// Il contenuto di un riferimento della v1: un file, più pezzi, oppure pezzi compressi (ECG, schema 3).
// load(chiave) -> i byte già verificati con la loro impronta.
export function attachments(load){
 const valid=key=>typeof key==='string'&&/^[0-9a-f]{64}$/.test(key);
 const checked=key=>{if(!valid(key))throw damaged('riferimento a un allegato');return load(key);};
 async function parts(ref){
  if(!ref)throw damaged('allegato mancante');
  if(ref.__deflateChunks){
   const found=[];
   for(const chunk of ref.__deflateChunks){
    const bytes=await inflate(await checked(chunk.__ref)).catch(()=>{throw damaged(chunk.__ref);});
    if(bytes.byteLength!==chunk.size||await hex(bytes)!==chunk.sha256)throw damaged(chunk.__ref);
    found.push(bytes);
   }
   if(ref.source_sha256&&await hex(await new Blob(found).arrayBuffer())!==ref.source_sha256)throw damaged('ECG ricomposto');
   return found;
  }
  if(ref.__blobChunks){
   const found=[];
   for(const chunk of ref.__blobChunks)found.push(...await parts(chunk));
   return found;
  }
  return [await checked(ref.__ref)];
 }
 return async ref=>new Blob(await parts(ref),{type:ref.type??''});
}

// files: [{path, file}] della cartella scelta. -> {schema, records:{archivio:[record]}, blob(riferimento) -> Blob}
export async function readPublication(files,{onProgress}={}){
 // latest.json più in alto: la cartella scelta può contenerne la copia.
 const pointer=files.filter(f=>/(^|\/)latest\.json$/.test(f.path)).sort((a,b)=>a.path.length-b.path.length)[0];
 if(!pointer)throw fail('MISSING','Qui non c\'è un archivio della v1: scegli la cartella sincronizzata, quella con latest.json.');
 const prefix=pointer.path.slice(0,-'latest.json'.length);
 const held=new Map(files.filter(f=>f.path.startsWith(prefix)).map(f=>[f.path.slice(prefix.length),f.file]));
 async function read(name){
  const file=held.get(name);
  if(!file)throw fail('MISSING',`Nella cartella della v1 manca un file (${name}): aspetta che il cloud finisca di sincronizzare.`);
  try{return new Uint8Array(await file.arrayBuffer());}
  catch{throw damaged(name);}
 }
 const checked=async(name,sha256)=>{const bytes=await read(name);if(await hex(bytes)!==sha256)throw damaged(name);return bytes;};
 const json=(bytes,name)=>{try{return JSON.parse(new TextDecoder().decode(bytes));}catch{throw damaged(name);}};
 const valid=(value,length)=>typeof value==='string'&&value.length===length&&/^[0-9a-f]+$/.test(value);

 const latest=json(await read('latest.json'),'latest.json');
 if(!valid(latest.id,32))throw damaged('latest.json');
 const name=`versions/${latest.id}.json`,raw=await read(name),manifest=json(raw,name);
 if(latest.manifest&&await hex(raw)!==latest.manifest||manifest.id!==latest.id)throw damaged(name);
 const schema=manifest.schema??1;
 if(![1,2,3].includes(schema)||schema>1&&manifest.format!=='bpg-portable')
  throw fail('UNKNOWN_FORMAT','La cartella è di una versione della v1 che non conosco: non si migra niente.');

 const records=Object.fromEntries(STORES.map(store=>[store,[]]));
 // unpack prima: rifiuta anche un tipo di record che non conosco.
 const add=async(store,id,payload)=>{const record=await unpack(store,id,payload);records[store].push(record);};
 if(schema===1){
  const database=`versions/${latest.id}.sqlite`;
  let rows;
  try{rows=readTable(await checked(database,manifest.database),'records');}
  catch(e){throw e.code?e:damaged(database);}
  for(const [store,id,payload] of rows)await add(store,id,payload);
 }else{
  const entries=STORES.flatMap(store=>Object.entries(manifest.records?.[store]??{}).map(([id,content])=>({store,id,content})));
  for(const [done,{store,id,content}] of entries.entries()){
   await onProgress?.({phase:'records',done,total:entries.length});
   if(!valid(content,64))throw damaged(name);
   await add(store,id,await checked('objects/'+content,content));
  }
 }

 // Tutti i blob si verificano subito: un file perso o alterato ferma la migrazione prima di cominciare.
 const listed=new Set(manifest.blobs),used=refs(Object.values(records),new Set());
 if(used.size!==listed.size||[...used].some(key=>!listed.has(key)))throw damaged('elenco degli allegati');
 let done=0;
 for(const key of listed){
  await onProgress?.({phase:'blobs',done:done++,total:listed.size});
  if(!valid(key,64))throw damaged(name);
  await checked('blobs/'+key,key);
 }

 return {schema,records,blob:attachments(key=>checked('blobs/'+key,key))};
}
