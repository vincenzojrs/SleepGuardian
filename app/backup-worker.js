// SPDX-License-Identifier: GPL-3.0-or-later
// Backup e ripristino lavorano qui, fuori dal thread della pagina. Lo ZIP si scrive in un file privato del browser.
import {openArchive} from '../archive/open.js';
import {openSource} from '../archive/backup.js';
import {loadKey} from '../archive/keys.js';

const ZIP='backup.zip';
let controller=null;

async function zipped(create){
 let directory,handle,access;
 try{
  directory=await navigator.storage.getDirectory();
  handle=await directory.getFileHandle(ZIP,{create:true});
  access=await handle.createSyncAccessHandle();
 }catch{throw Object.assign(Error('Il browser non permette di preparare il file: succede per esempio in una finestra privata.'),{code:'NO_ZIP'});}
 let at=0,found;
 try{
  access.truncate(0);
  found=await create(bytes=>{
   const written=access.write(bytes,{at});
   if(written<bytes.byteLength)throw new DOMException('','QuotaExceededError');
   at+=written;
  });
  access.flush();
 }catch(e){
  access.close();
  await directory.removeEntry(ZIP).catch(()=>{});
  throw e;
 }
 access.close();
 return {...found,file:await handle.getFile()};
}

onmessage=async({data:{cancel,action,header,files,name,zip,folder,remembered,test,shown}})=>{
 if(cancel)return controller.abort();
 controller=new AbortController();
 const options={signal:controller.signal,onProgress:progress=>postMessage({progress})};
 try{
  const archive=await openArchive();
  const source=files&&await openSource(files);
  // Per il controllo vale la chiave di questo archivio, non quella che il file dichiara.
  if(source&&action!=='verify')header=JSON.parse(new TextDecoder().decode(await source.read('archive.json')));
  const master=await loadKey(header.id);
  if(!master)throw Object.assign(Error('Serve la chiave di recupero.'),{code:'LOCKED'});
  let result;
  if(action==='create'){
   const keys={header,master},create=sink=>archive.backup.create(keys,sink,{...options,folder,remembered});
   result=zip?await zipped(create):await create();
  }else if(action==='verify')result=await archive.backup.verify(master,source,{...options,test});
  else if(action==='preview')result=await archive.backup.cleanupPreview({header,master},options);
  else if(action==='cleanup')result=await archive.backup.cleanup({header,master},shown,options);
  else if(action==='versions')result={versions:await archive.backup.versions(master,source)};
  else{await archive.backup.restore(header,master,source,name,options);result={};}
  postMessage({result});
 }catch({name:kind,code,message}){
  if(kind==='AbortError')code='STOPPED';
  if(kind==='QuotaExceededError'){code='NO_SPACE';message='Spazio insufficiente nel browser per preparare il file.';}
  postMessage({error:{code,message}});
 }
};
