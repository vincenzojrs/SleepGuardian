// SPDX-License-Identifier: GPL-3.0-or-later
// Le viste della testata: la scelta sta in location.hash, così valgono "indietro" e la ricarica.
const $=id=>document.getElementById(id);
const VIEWS=['recap','notti','note','impostazioni'];

export function createViews(){
 // null: l'archivio non è ancora stato letto. Una notte esclusa conta: l'archivio non è vuoto.
 let empty=null,nights=0;
 const current=()=>VIEWS.includes(location.hash.slice(1))?location.hash.slice(1):'recap';
 const files=[...document.querySelectorAll('[data-file]')];
 function render(){
  const view=current(),start=view!=='impostazioni'&&empty===true;
  for(const name of VIEWS)$('view-'+name).hidden=start||name!==view;
  for(const a of document.querySelectorAll('nav a'))a.ariaCurrent=a.hash==='#'+view?'page':null;
  $('welcome').hidden=!start;
  // Nella schermata di partenza l'azione principale è la sua.
  $('import').hidden=start;
  $('all-excluded').hidden=!(view!=='impostazioni'&&empty===false&&!nights);
  // I pulsanti seguono i campi file che aprono, spenti durante le scritture.
  for(const button of files)button.disabled=$(button.dataset.file).disabled;
  $('add').disabled=empty!==false||$('polar-files').disabled&&$('sensor-files').disabled;
 }
 for(const button of files){
  const input=$(button.dataset.file);
  button.onclick=()=>input.click();
 }
 // popstate arriva subito, anche con un clic sui link: hashchange più tardi.
 addEventListener('popstate',render);
 render();
 return {
  current,
  // Da chiamare quando i campi file si accendono o si spengono.
  update:render,
  // Subito, senza aspettare hashchange: chi chiama può spostare il fuoco nella vista.
  go(view){location.hash=view;render();},
  data(count,excluded){nights=count;empty=!count&&!excluded;render();},
  empty:()=>empty
 };
}
