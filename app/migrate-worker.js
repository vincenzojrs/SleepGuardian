// SPDX-License-Identifier: GPL-3.0-or-later
// La migrazione dalla v1 lavora qui: prima la conversione nell'archivio di prova, poi, alla conferma, il passaggio.
// Il worker resta vivo tra le due. Chi lo termina lascia l'archivio di prova: lo toglie il riquadro.
import {openArchive} from '../archive/open.js';
import {openArchive as openScratch} from '../archive/browser.js';
import {readPublication} from '../archive/v1.js';
import {readBackup} from '../archive/v1-backup.js';
import {convert} from '../archive/migrate.js';

const SCRATCH='sleep-guardian-migrazione';
let scratch=null,converted=null,controller=null;

onmessage=async({data:{cancel,files,backup}})=>{
 if(cancel)return controller?.abort();
 controller=new AbortController();
 const onProgress=progress=>postMessage({progress});
 try{
  const archive=await openArchive();
  if(files||backup){
   // Un archivio di prova rimasto da un'altra volta si butta.
   await new Promise((resolve,reject)=>{const request=indexedDB.deleteDatabase(SCRATCH);request.onsuccess=resolve;request.onerror=()=>reject(request.error);});
   const publication=backup?await readBackup(backup,{onProgress}):await readPublication(files,{onProgress});
   scratch=await openScratch(SCRATCH);
   converted=await convert(scratch,publication,{onProgress});
   postMessage({result:converted.report});
  }else{
   await archive.migrate(scratch,converted,{onProgress,signal:controller.signal});
   scratch.close();
   postMessage({result:{}});
  }
 }catch({name,code,message}){
  if(name==='AbortError')code='STOPPED';
  if(name==='QuotaExceededError'){code='NO_SPACE';message='Spazio insufficiente nel browser per preparare la migrazione.';}
  postMessage({error:{code,message}});
 }
};
