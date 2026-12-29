// SPDX-License-Identifier: GPL-3.0-or-later
// Riquadro del backup: una copia cifrata a parte, e il ripristino in un archivio vuoto (ADR 0007).
import {openSource} from '../archive/backup.js';
import {due,plusMonths} from '../archive/schedule.js';
import {loadKey} from '../archive/keys.js';
import {askKey,newKey,button} from './keys.js';
import {number} from './format.js';

const $=id=>document.getElementById(id);
const when=iso=>new Date(iso).toLocaleString('it-IT',{dateStyle:'medium',timeStyle:'short'});
const size=bytes=>`${number(Math.max(1,Math.ceil(bytes/1e6)))} MB`;
const element=(name,text)=>{const found=document.createElement(name);found.textContent=text;return found;};
const nightsText=n=>n===1?'1 notte':`${number(n)} notti`;
const versionsText=n=>n===1?'1 versione':`${number(n)} versioni`;
const day=time=>new Date(time).toLocaleDateString('it-IT',{dateStyle:'medium'});
const OUTCOMES={error:'non riuscito',stopped:'annullato',interrupted:'interrotto'};
// Cosa dire dell'ultimo backup (ADR 0012).
function lastText({valid,last}){
 const found=valid?`Ultimo backup valido: ${when(valid)}.`:'Non c\'è ancora un backup valido.';
 const failed=OUTCOMES[last?.outcome];
 return found+(failed?` Ultimo tentativo del ${when(last.at)} ${failed}${last.message?': '+last.message:'.'}`:'')
  +(last?.outcome==='unverified'?' L\'ultimo file ZIP non conta ancora: seleziona il file scaricato per controllarlo.':'');
}
// Il file provvisorio dello ZIP (app/backup-worker.js).
// Si toglie solo se nessuna scheda ne sta mostrando il collegamento.
const ZIP_LOCK='sleep-guardian:zip';
const dropZip=()=>navigator.locks.request(ZIP_LOCK,{ifAvailable:true},async lock=>{
 if(lock)await (await navigator.storage.getDirectory()).removeEntry('backup.zip');
}).catch(()=>{});

export async function createBackupPanel({archive,busy,done,failed}){
 const panel=$('backup');
 const state=async()=>archive.folder?(await fetch('/api/status',{headers:{'X-Sleep-Guardian':'1'}})).json():{};
 const {picker,docker}=await state();
 // Con il server sul Mac si scrive in una cartella; altrove in un file ZIP.
 const toFolder=!!picker&&!docker;
 // worker: un lavoro in corso. form: c'è un modulo aperto, niente lo ridisegna.
 let worker=null,form=false,target=null;
 await dropZip();

 const say=text=>$('backup-status').textContent=text;
 const clear=()=>{for(const id of ['backup-actions','backup-versions','backup-missing'])$(id).replaceChildren();};
 const actions=(...list)=>$('backup-actions').replaceChildren(...list.filter(Boolean));
 const back=()=>button('Annulla',render);
 // Lo ZIP è uno solo: chi lo prepara lo tiene finché ne mostra il collegamento.
 let release=async()=>{};
 const takeZip=()=>new Promise(resolve=>{
  const held=navigator.locks.request(ZIP_LOCK,{ifAvailable:true},lock=>{
   if(!lock)return resolve(false);
   return new Promise(done=>{release=()=>{done();return held;};resolve(true);});
  });
 });
 const free=async()=>{
  if(archive.folder)return (await state()).free;
  const {quota,usage}=await navigator.storage.estimate();
  return quota-usage;
 };
 const room=(needed,available)=>`Spazio richiesto: al massimo ${size(needed)}. Libero: ${size(available)}.`
  +(needed>available?' Potrebbe non bastare.':'');

 // Un campo per scegliere lo ZIP, o la cartella.
 function pick(id,text,folder,chosen){
  const input=document.createElement('input');input.type='file';input.id=id;
  if(folder){input.webkitdirectory=true;input.multiple=true;}else input.accept='.zip';
  const label=element('label',text+' ');label.className='ap-campo';label.append(input);
  input.onchange=()=>chosen([...input.files].map(file=>({path:file.webkitRelativePath||file.name,file})));
  return label;
 }

 async function render(){
  if(worker)return;
  release();clear();form=false;
  remind();
  let data,found,header;
  try{
   data=await archive.getRevision()>0;
   if(data)[found,header]=await Promise.all([archive.backup.state(),archive.backup.header()]);
  }catch(e){return say(e.message);}
  // Intanto si è aperto un modulo o è partito un lavoro: non si ridisegna sopra.
  if(worker||form)return;
  if(!data){
   say('Archivio vuoto: puoi ripristinare un backup.');
   return actions(pick('backup-zip','Ripristina da un file ZIP',false,open),pick('backup-folder','oppure da una cartella',true,open));
  }
  const {valid,tested,since,folder,last}=found;
  say([lastText(found),
   valid&&!due(valid,Date.now(),1)&&`Il prossimo entro il ${day(plusMonths(Date.parse(valid),1))}.`,
   tested&&`Ultima prova di recupero: ${day(tested)}.`,
   toFolder&&folder&&`Cartella: ${folder}.`,
   'Il ripristino vale solo per un archivio vuoto: per provarlo usa un altro profilo del browser, o sul Mac un\'altra cartella dati (--data-dir).'
  ].filter(Boolean).join(' '));
  actions(button('Crea backup',()=>start()),
   !toFolder&&header&&pick('backup-check','Controlla il file scaricato',false,check),
   toFolder&&folder&&header&&button('Pulisci il backup',()=>withDeviceKey(preview)),
   header&&(valid||tested||since)&&button('Prova il recupero',prove));
 }

 // L'avviso in cima alla pagina: backup scaduto, o prova di recupero da fare.
 async function remind(){
  let found=null;
  try{if(await archive.getRevision()>0)found=await archive.backup.state();}catch{}
  const late=found&&due(found.valid,Date.now(),1);
  // Mai provato: i tre mesi partono dal primo backup valido.
  const untested=found?.valid&&due(found.tested??found.since,Date.now(),3);
  const box=$('backup-reminder');
  box.hidden=!late&&!untested;
  const text=[late&&lastText(found),untested&&'È ora di provare il recupero: usa "Prova il recupero" nel riquadro Backup, in Impostazioni.'].filter(Boolean).join(' ');
  const line=box.querySelector('p');
  if(line.textContent!==text)line.textContent=text;
  box.querySelector('button').hidden=!late;
 }

 // Un lavoro nel worker, con "Annulla".
 async function call(message,text){
  // Prima il worker: il proprio riquadro non si disattiva, ha "Annulla".
  const mine=worker=new Worker(new URL('backup-worker.js',import.meta.url),{type:'module'});
  busy();
  clear();say(text+' Tieni aperta la pagina.');
  actions(button('Annulla',()=>mine.postMessage({cancel:true})));
  try{
   return await new Promise((resolve,reject)=>{
    mine.onerror=e=>reject(Error(e.message||'Operazione non avviata.'));
    mine.onmessage=({data:{progress,result,error}})=>{
     if(progress)say(`${text} File ${number(progress.done+1)} di ${number(progress.total)}. Tieni aperta la pagina.`);
     else if(result)resolve(result);else reject(Object.assign(Error(error.message),error));
    };
    mine.postMessage(message);
   });
  }finally{mine.terminate();worker=null;clear();}
 }

 // Dopo un errore o un annullamento: il messaggio resta nel riquadro, con il modo di ricominciare.
 function stopped(e){
  release();
  const text=e.code==='STOPPED'?'Annullato: niente è cambiato.':e.message;
  failed(text);form=true;say(text);actions(button('Chiudi',render));
 }

 // remembered: un clic solo, sulla cartella di sempre.
 async function start(remembered){
  // Via subito il pulsante premuto: un doppio clic non avvia due lavori.
  form=true;clear();
  try{
   let available;
   if(remembered&&toFolder){
    const {folder}=await archive.backup.state();
    if(!folder)return start();
    target=folder;
    say('Attendo la fine di un\'altra operazione.');
    await archive.backup.recall();
    try{await archive.backup.info();}
    catch(e){clear();say(e.code==='NO_FOLDER'?'Collega il disco del backup, poi riprova.':e.message);return actions(button('Riprova',()=>start(true)),button('Scegli un\'altra cartella',()=>start()),back());}
    clear();say('Backup nella cartella di sempre.');
    return withKey(true);
   }
   if(remembered)return withKey();
   if(toFolder){
    say('Scegli la cartella del backup nella finestra del Mac.');
    const chosen=await archive.backup.choose();
    if(!chosen.folder)return render();
    available=chosen.free;target=chosen.folder;
   }else{
    // Lo ZIP si prepara nel browser, anche quando l'archivio sta sul server (Docker).
    const {quota,usage}=await navigator.storage.estimate();
    available=quota-usage;
   }
   clear();
   say(`${toFolder?'Backup nella cartella scelta.':'Backup in un file ZIP da scaricare.'} ${room(await archive.backup.estimate(),available)}`);
   actions(button('Avvia il backup',()=>withKey()),back());
  }catch(e){form=true;say(e.message);actions(button('Chiudi',render));}
 }

 // La chiave dell'archivio: quella che c'è, da riscrivere se manca su questo dispositivo, o una nuova.
 async function withKey(remembered){
  clear();
  try{
   const header=await archive.backup.header();
   if(!header)return await newKey({say,actions,prefix:'backup',cancel:back(),async confirmed(created){await archive.backup.connect(created);await create(created);}});
   if(await loadKey(header.id))return await create(header,remembered);
   askKey({say,actions,prefix:'backup',header,cancel:back(),opened:()=>create(header,remembered)});
  }catch(e){stopped(e);}
 }

 // Un'azione sul backup che c'è: con la chiave del dispositivo, o riscritta.
 async function withDeviceKey(then){
  form=true;
  try{
   const header=await archive.backup.header();
   if(await loadKey(header.id))return await then(header);
   clear();askKey({say,actions,prefix:'backup',header,cancel:back(),opened:()=>then(header)});
  }catch(e){stopped(e);}
 }

 async function check(files){
  if(files.length)await withDeviceKey(async header=>{
   try{
    await call({action:'verify',header,files},'Controllo del backup.');
    form=false;await done('Backup controllato: è valido.');await render();
   }catch(e){stopped(e);}
  });
 }

 // La prova di recupero: la chiave si riscrive anche se il dispositivo la conosce.
 async function prove(){
  form=true;
  try{
   const header=await archive.backup.header();
   const run=async files=>{
    try{
     const {files:count}=await call({action:'verify',header,files,test:true},'Prova di recupero.');
     await done('Prova di recupero riuscita.');
     form=true;say(`Prova di recupero riuscita: la chiave apre il backup e i suoi file (${number(count)}) sono integri.`);actions(button('Chiudi',render));
    }catch(e){stopped(e);}
   };
   clear();
   askKey({say,actions,prefix:'backup',header,cancel:back(),opened:()=>{
    if(toFolder)return run();
    say('Scegli il file ZIP del backup.');actions(pick('backup-test','File ZIP',false,files=>files.length&&run(files)),back());
   }});
  }catch(e){stopped(e);}
 }

 // La pulizia: prima si mostra cosa si toglie, poi si conferma.
 async function preview(header,note=''){
  try{
   const found=await call({action:'preview',header},'Lettura del backup.');
   await done('');
   form=true;
   if(!found.remove.length&&!found.blocks.length){say(note+'Non c\'è niente da togliere.');return actions(button('Chiudi',render));}
   say(`${note}La pulizia tiene ${versionsText(found.keep.length)} e toglie ${versionsText(found.remove.length)} e ${number(found.blocks.length)} file non usati: libera ${size(found.bytes)}. Ciò che si toglie non torna.`);
   $('backup-versions').replaceChildren(
    ...found.keep.map(v=>element('li',`Resta: ${when(v.created)}${v.only?', è la sola con un file che copie conservate hanno perso':v.whole?'':', incompleta: non conta tra le 12 e non si tocca'}.`)),
    ...found.remove.map(v=>element('li',`Si toglie: ${when(v.created)}.`)));
   actions(button('Togli',()=>clean(header,found)),back());
  }catch(e){stopped(e);}
 }

 async function clean(header,shown){
  try{
   const {removed,bytes}=await call({action:'cleanup',header,shown},'Pulizia in corso.');
   await done('Pulizia completata.');
   form=true;say(`Pulizia completata: tolte ${versionsText(removed)}, liberati ${size(bytes)}.`);actions(button('Chiudi',render));
  }catch(e){
   if(e.code==='CONFLICT'){await done('');return preview(header,e.message+' ');}
   stopped(e);
  }
 }

 async function create(header,remembered){
  try{
   await release();
   if(!toFolder&&!await takeZip())throw Error('C\'è già un file ZIP pronto in un\'altra scheda: chiudilo lì e riprova.');
   const found=await call({action:'create',header,zip:!toFolder,folder:target,remembered},'Backup in corso.');
   const text=`Backup completato: ${nightsText(found.nights)}.`
    +(toFolder?'':' Conta come valido dopo il controllo: scarica il file, premi "Chiudi" e selezionalo.');
   await done(text);
   form=true;say(text);
   $('backup-missing').replaceChildren(...found.missing.map(m=>element('li',`Perso e non nel backup: ${m.path}. ${m.message}`)));
   if(found.file){
    const link=element('a','Scarica il file ZIP');
    link.href=URL.createObjectURL(found.file);link.download=`sleep-guardian-backup-${new Date().toISOString().slice(0,10)}.zip`;
    actions(link,button('Chiudi',render));link.click();
   }else actions(button('Chiudi',render));
   remind();
  }catch(e){stopped(e);remind();}
 }

 // Il ripristino: prima la chiave, poi le versioni tra cui scegliere.
 async function open(files){
  if(!files.length)return;
  form=true;
  try{
   const source=await openSource(files),header=JSON.parse(new TextDecoder().decode(await source.read('archive.json')));
   clear();
   const list=()=>versions(files);
   if(await loadKey(header.id))return list();
   askKey({say,actions,prefix:'backup',header,cancel:back(),opened:list});
  }catch(e){say(e.message);actions(button('Chiudi',render));}
 }

 async function versions(files){
  try{
   const {versions:found}=await call({action:'versions',files},'Lettura del backup.');
   const available=await free();
   await done('');
   form=true;say(found.length?'Scegli la versione da ripristinare.':'Nel backup non c\'è nessuna versione.');
   $('backup-versions').replaceChildren(...found.map(version=>{
    if(version.broken)return element('li',`${version.created?`Versione del ${when(version.created)}`:'Versione illeggibile'}: incompleta, non si può ripristinare.`);
    const item=element('li',`${when(version.created)}, ${nightsText(version.nights.length)}, ${number(version.notes)} note. ${room(version.size+(archive.folder?0:version.originals),available)} `);
    item.append(button('Ripristina questa versione',()=>restore(files,version.name)));
    return item;
   }));
   actions(back());
  }catch(e){stopped(e);}
 }

 async function restore(files,name){
  try{
   await call({action:'restore',files,name},'Ripristino in corso.');
   form=false;
   await done('Archivio ripristinato.');
  }catch(e){stopped(e);}
 }

 // Un doppio clic non avvia due backup.
 $('backup-reminder').querySelector('button').onclick=async({target:pressed})=>{
  pressed.disabled=true;
  try{await start(true);}finally{if(!worker)pressed.disabled=false;}
 };
 // La pagina può restare aperta per giorni.
 setInterval(remind,60000);
 document.addEventListener('visibilitychange',remind);
 await render();
 return {
  resume(){if(!form)render();else remind();},
  // Durante il proprio lavoro il riquadro resta attivo: c'è "Annulla".
  disabled(value){panel.disabled=value&&!worker;$('backup-reminder').querySelector('button').disabled=value;}
 };
}
