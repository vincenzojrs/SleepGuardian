// SPDX-License-Identifier: GPL-3.0-or-later
// Registrazioni Polar: elenco di quelle scelte, con la notte proposta, e import di quelle selezionate.
import {clock,duration,number,dateLong,dateShort,datePrep,shiftText,polarText} from './format.js';
import {offsetText,droppedText,changeText,milliseconds} from './alignment.js';
import {groupRecordings} from '../engine/polar.js';

const $=id=>document.getElementById(id);
const ZONE='sleep-guardian:polar-zone';
const savedZone=()=>{try{return localStorage.getItem(ZONE)||'Europe/Rome';}catch{return 'Europe/Rome';}};
// Con questi errori non ha senso provare le registrazioni che restano.
const STOP=['NO_SPACE','SERVER_GONE'];
const make=(tag,...content)=>{const e=document.createElement(tag);e.append(...content);return e;};
const plural=n=>n===1?'1 registrazione':`${number(n)} registrazioni`;

// run(worker, messaggio, avanzamento) -> risultato. busy(): inizia una scrittura. done(testo): finita; failed(testo): non riuscita.
export function createPolarImport({run,status,busy,done,failed}){
 // Una riga per registrazione: {label, files, found, error, asked, clock, checked, outcome, linked}.
 let rows=[],turn=0,reading=false,writing=false,touched=false;
 const inputs=[$('polar-files'),$('polar-folder')];
 const ask=(method,files,options,progress)=>run('polar-worker.js',{method,files,options},progress);
 // Come la pagina del sensore: prende il posto delle viste.
 const page=$('polar-preview').parentElement,linking=value=>page.classList.toggle('linking',value);
 addEventListener('popstate',()=>linking(false));
 const close=()=>{turn++;rows=[];$('polar-preview').hidden=true;linking(false);};
 let opener=null;
 const back=()=>(opener?.isConnected&&opener.checkVisibility()&&!opener.disabled?opener:$('add')).focus();
 const single=()=>rows.length===1;

 // La notte di una riga: quella di prima se si sovrappone ancora, altrimenti la proposta.
 const nightOf=({found})=>found.nights.find(n=>n.key===(single()&&$('polar-night').value||found.known?.night))??found.nights.find(n=>n.key===found.night);
 const duplicate=row=>row.found&&rows.slice(0,rows.indexOf(row)).find(r=>r.found?.id===row.found.id&&r.found.nights.length);
 const open=({change})=>!!change&&!change.choice;
 const importable=row=>!!row.found&&!row.linked&&!duplicate(row)&&!!row.found.nights.length&&!open(row.found);
 const selected=row=>importable(row)&&(row.checked??!row.found.hidden);

 function outcome(row){
  const {found,error}=row;
  if(row.outcome)return row.outcome;
  if(error)return polarText(error);
  if(!found)return 'Lettura in corso';
  const twin=duplicate(row);
  if(twin)return `Doppione di ${twin.label}: non si importa`;
  if(open(found))return changeText(found.change);
  if(!found.nights.length)return 'Non si importa: per quella notte non c\'è il PAP, o è esclusa dai calcoli';
  return [found.hidden?'Nascosta: selezionala per rimetterla':found.known?'Già collegata: si aggiorna':'Nuova',
   found.shift.applied?shiftText(found.shift):'',offsetText(found.offset),droppedText(found.dropped),...found.warnings].filter(Boolean).join(' · ');
 }
 // La domanda sul cambio d'ora resta nella riga anche dopo la risposta, per poterla cambiare.
 function clockSelect(row){
  const select=$('polar-clock-choices').content.firstElementChild.cloneNode(true);
  select.value=row.clock;select.ariaLabel=`Orologio del ventilatore per ${row.label}`;select.disabled=writing;
  select.onchange=()=>{row.clock=select.value;read([row]);};
  return select;
 }
 function line(row){
  const {found}=row,night=found&&nightOf(row),check=make('input'),label=make('label',check,row.label);
  check.type='checkbox';check.checked=selected(row);check.disabled=writing||!importable(row);check.onchange=()=>{row.checked=check.checked;ready();};
  label.className='ap-casella';
  const result=make('td',outcome(row));
  // Anche dopo un errore: la risposta che l'ha causato si deve poter cambiare.
  if(found?.change||row.clock)result.append(' ',clockSelect(row));
  return make('tr',make('td',label),
   make('td',found?`${clock(found.start).slice(0,5)} - ${clock(found.end).slice(0,5)}`:'-'),
   make('td',night?dateShort(night.key):found?'Nessuna':'-'),
   make('td',found?duration((night?.overlapSeconds??0)/3600):'-'),result);
 }
 function ready(){
  const count=rows.filter(selected).length;
  $('polar-confirm').textContent=count?`Collega ${plural(count)}`:'Collega';
  $('polar-confirm').disabled=writing||reading||!count;
  for(const id of ['polar-cancel','polar-other','polar-zone','polar-offset','polar-night'])$(id).disabled=writing;
 }
 // I campi di quando la registrazione è una sola: un orologio molto sbagliato si corregge già qui.
 function fields(){
  const found=single()?rows[0].found:null;
  $('polar-single').hidden=!single();
  if(!found)return;
  if(!touched)$('polar-offset').value=found.offset/1000;
  const chosen=nightOf(rows[0])?.key;
  $('polar-night').replaceChildren(...found.nights.length?found.nights.map(n=>new Option(`${dateLong(n.key)} · in comune circa ${duration(n.overlapSeconds/3600)}`,n.key,n.key===chosen,n.key===chosen))
   :[new Option('nessuna notte si sovrappone','')]);
 }
 function render(){
  fields();
  // L'elenco si rifà: il fuoco torna sullo stesso controllo della stessa riga.
  const at=document.activeElement,held=at?.closest('#polar-rows tr')?.sectionRowIndex;
  $('polar-rows').replaceChildren(...rows.map(line));
  if(held!==undefined)$('polar-rows').rows[held]?.querySelector(at.tagName)?.focus();
  $('polar-preview').dataset.reading=String(reading);
  ready();
 }
 // Una registrazione per volta: di ognuna resta solo l'anteprima, non i campioni.
 async function read(list){
  const mine=++turn,zone=$('polar-zone').value.trim();
  // Una lettura interrotta da questa si rifà insieme.
  for(const row of rows)if(list.includes(row)||!row.found&&!row.error)Object.assign(row,{found:null,error:null,outcome:null,linked:false});
  // La notte si ripropone a ogni lettura: con un altro scarto può essere un'altra.
  $('polar-night').replaceChildren();
  reading=true;render();status('Lettura delle registrazioni Polar.');
  for(const row of rows){
   if(row.found||row.error)continue;
   const options={zone,...(row.clock&&{clock:row.clock}),...(single()&&touched&&{offset:milliseconds($('polar-offset'))})};
   let found=null,error=null;
   try{found=await ask('previewPolar',row.files,options);}catch(e){error=e.message;}
   if(mine!==turn)return;
   Object.assign(row,{found,error,asked:options});render();
  }
  reading=false;render();
  status(`Lettura finita: ${plural(rows.filter(importable).length)} da collegare.`);
 }

 for(const input of inputs)input.onchange=()=>{
  if(!input.files.length)return;
  if(!$('sensor-preview').hidden)$('sensor-cancel').click();
  if($('polar-preview').hidden)opener=document.activeElement;
  rows=groupRecordings([...input.files].map(file=>({path:file.webkitRelativePath||file.name,file}))).map(g=>({...g,clock:''}));
  input.value='';touched=false;writing=false;
  $('polar-zone').value=savedZone();$('polar-offset').value='0';$('polar-night').replaceChildren();
  $('polar-found').textContent=`${single()?'Trovata':'Trovate'} ${plural(rows.length)}. La notte PAP è proposta in base agli orari.`;
  $('polar-preview').hidden=false;linking(true);status('');
  $('polar-title').focus();
  read(rows);
 };
 $('polar-zone').onchange=()=>read(rows);
 // Vale già mentre si scrive: un'anteprima in arrivo non deve cancellarlo.
 $('polar-offset').oninput=()=>{touched=true;};
 $('polar-offset').onchange=()=>{touched=true;read(rows);};
 $('polar-night').onchange=render;
 $('polar-other').onclick=()=>inputs[1].click();
 $('polar-cancel').onclick=()=>{close();status('');back();};
 $('polar-confirm').onclick=async()=>{
  const list=rows.filter(selected).map(row=>({row,night:nightOf(row).key})),one=list.length===1;
  busy();writing=true;render();
  let count=0,stopped=false,last='';
  for(const [i,{row,night}] of list.entries()){
   if(stopped){row.outcome='Non provata';continue;}
   const zone=row.found.zone;
   try{
    await ask('importPolar',row.files,{...row.asked,zone,night},({done,total})=>
     status(`${one?'Import Polar':`Registrazione ${number(i+1)} di ${number(list.length)}`}: file ${number(done+1)} di ${number(total)}. Tieni aperta la pagina.`));
    try{localStorage.setItem(ZONE,zone);}catch{}
    Object.assign(row,{linked:true,outcome:'Collegata'});count++;last=night;
   }catch(e){row.outcome=last=polarText(e.message);
    // Senza codice il worker non è partito: il server non c'è più.
    stopped=!('code' in e)||STOP.includes(e.code);}
   render();
  }
  // done rilegge l'archivio: se fallisce la pagina si sblocca lo stesso. Fino ad allora i comandi restano spenti.
  const all=count===list.length;
  try{
   if(all){
    close();
    await done(one?`Registrazione Polar collegata alla notte ${datePrep('del',last)}.`:`Collegate ${plural(count)} Polar.`);
   }else if(count)await done(`Collegate ${number(count)} di ${plural(list.length)} Polar. Le altre sono nell'elenco con il motivo.`);
   else failed(one||stopped?last:'Nessuna registrazione collegata: i motivi sono nell\'elenco.');
  }catch(e){failed(polarText(e.message));}
  finally{writing=false;if(!all){render();$('polar-title').focus();}}
  if(all&&document.activeElement===document.body)back();
 };
 return {disabled(value){for(const input of inputs)input.disabled=value;}};
}
