// SPDX-License-Identifier: GPL-3.0-or-later
// Note della notte aperta: elenco, modulo per scriverle nel pannello e loro allegati.
import {clock,timeSpan,mediaKinds} from './format.js';
import {createSelector,iconSvg,noteIcon} from './ui.js';

const $=id=>document.getElementById(id);
function button(text,label,onclick){const b=document.createElement('button');b.type='button';b.className='ap-btn';b.textContent=text;b.ariaLabel=label;b.onclick=onclick;return b;}
// Gli orari sono quelli dell'apparecchio: nei campi si scrivono senza fuso.
const toField=time=>new Date(time).toISOString().slice(0,23);
const fromField=value=>Date.parse(value+'Z');

// archive(): l'archivio aperto. go(da, a): porta i grafici sulla nota. onChange(note): sono cambiate quelle della notte.
// onOpen(): il modulo si è aperto o è cambiato dai grafici, e va mostrato. onDraft({start,end}|null): la scelta da segnare sulle curve.
export function createNotes({archive,go,onChange,onOpen,onDraft}){
 let night=null,list=[],loading=new AbortController(),urls=[],form=null,dirty=false,opener=null;

 // Segnalata, mai spostata: può succedere dopo un import che cambia la notte.
 const outside=({start,end})=>night.origin!==null&&(start<night.origin||end>night.end
  ||night.intervals.length>0&&!night.intervals.some(([a,b])=>end>=a&&start<=b));

 function release(){loading.abort();urls.forEach(URL.revokeObjectURL);urls=[];}
 function clear(){release();night=null;list=[];$('note-list').replaceChildren();$('note-status').textContent='';onChange(list);}

 async function load(){
  const wanted=night;
  let found;
  try{found=await archive().getAnnotations(wanted.key);}
  catch(e){if(night===wanted)$('note-status').textContent='Note non lette. '+e.message;return;}
  if(night!==wanted)return;
  list=found;render();onChange(list);
 }

 function render(){
  release();loading=new AbortController();
  $('note-status').textContent=list.length?'':'Nessuna nota. Doppio clic su un grafico per aggiungerne una.';
  $('note-list').replaceChildren(...list.map(note=>{
   const li=document.createElement('li'),head=document.createElement('p'),title=document.createElement('strong'),text=document.createElement('p');
   li.className='note-card';head.className='note-head';
   title.textContent=note.title?`${timeSpan(note)} · ${note.title}`:timeSpan(note);
   head.append(iconSvg(noteIcon(note.media)),title);
   text.className='note-text';text.textContent=note.text;
   li.append(head,text);
   if(outside(note)){const p=document.createElement('p');p.className='warning ap-avviso';p.textContent='Fuori dai tratti registrati: controlla l\'orario.';li.append(p);}
   if(note.media.length){
    const details=document.createElement('details'),summary=document.createElement('summary');
    summary.textContent='Apri '+mediaKinds(note.media).join(', ');
    details.append(summary);
    // Gli allegati si leggono solo aprendo la nota.
    details.ontoggle=()=>{if(details.open&&!details.dataset.loaded){details.dataset.loaded='yes';show(note.media,details);}};
    li.append(details);
   }
   const bar=document.createElement('div'),about=`la nota delle ${clock(note.start)}: ${note.title||'senza titolo'}`;
   bar.className='note-actions';
   bar.append(button('Vedi','Vedi '+about,()=>go(note.start,note.end)),button('Modifica','Modifica '+about,()=>edit(note,note.revision)),
    button('Rimuovi','Rimuovi '+about,()=>remove(note)));
   li.append(bar);
   return li;
  }));
 }

 async function show(media,into){
  const {signal}=loading;
  for(const item of media){
   const box=document.createElement('figure'),caption=document.createElement('figcaption');
   caption.textContent=item.name;box.append(caption);into.append(box);
   let blob;
   try{blob=await archive().loadMedia(item,signal);}
   catch(e){if(signal.aborted)return;caption.textContent=`${item.name}: ${e.message}`;continue;}
   if(signal.aborted)return;
   const url=URL.createObjectURL(blob),kind=item.type.split('/')[0];urls.push(url);
   const view=document.createElement(kind==='image'?'img':kind);
   const link=document.createElement('a');link.href=url;link.download=item.name;link.textContent='Scarica '+item.name;
   view.onerror=()=>{view.remove();caption.textContent=`${item.name}: il browser non sa mostrare questo formato.`;};
   if(kind==='image')view.alt=item.name;else{view.controls=true;view.preload='metadata';}
   view.src=url;box.append(view,link);
  }
 }

 const kind=createSelector({id:'note-kind',label:'Istante o intervallo',options:[['point','Istante'],['range','Intervallo']],value:'range',onChange:value=>{setKind(value);dirty=true;draw();}});
 // Gli orari del modulo, anche sulle curve. Un campo incompleto non segna nulla.
 function draw(){
  const start=form?fromField($('note-start').value):NaN,end=kind.value==='point'?start:fromField($('note-end').value);
  onDraft(end>=start?{start,end}:null);
 }
 // Scelti su una curva.
 function select(start,end){
  if(!form||$('note-fields').disabled)return;
  $('note-start').value=toField(Math.round(start));$('note-end').value=toField(Math.round(end));
  setKind(end>start?'range':'point');dirty=true;draw();onOpen();
 }
 $('note-heading').after(kind);
 // Un istante ha un solo orario: la fine resta nel campo, spento, per ritrovarla.
 function setKind(value){
  const point=value==='point';
  kind.value=value;
  $('note-end-field').hidden=$('note-end').disabled=point;
  $('note-start-label').textContent=point?'Quando':'Dalle';
  if(!point&&!($('note-end').value>=$('note-start').value))$('note-end').value=$('note-start').value;
 }
 document.querySelector('.note-attach').append(...[['Foto','image'],['Audio','audio'],['Video','video']].map(([text,type])=>{
  const b=button(text,'',()=>{$('note-files').accept=type+'/*';$('note-files').click();});
  b.removeAttribute('aria-label');b.prepend(iconSvg(type));
  return b;
 }));
 $('note-files').onchange=()=>{
  form.media=[...form.media,...$('note-files').files];
  $('note-files').value='';dirty=true;attached();
 };
 // Chiude il modulo senza domande; il fuoco che era lì torna da dove è partito.
 function close(){
  if(!form)return;
  const inside=$('note-form').contains(document.activeElement)||document.activeElement===document.body;
  form=null;dirty=false;$('note-form').hidden=true;draw();
  if(inside)(opener?.isConnected&&opener!==document.body&&opener.offsetParent?opener:$('note-add')).focus({preventScroll:true});
 }
 // Prima di lasciare il modulo. Mentre si salva non si lascia.
 const leave=()=>!form||!$('note-fields').disabled&&(!dirty||confirm('Chiudere senza salvare la nota?'));
 function edit(note,expected){
  if(!leave())return;
  opener=document.activeElement;
  form={id:note.id,night:night.key,media:note.media,expected};dirty=false;
  $('note-form').reset();
  $('note-heading').textContent=expected?'Modifica la nota':'Nuova nota';
  $('note-title').value=note.title;$('note-text').value=note.text;
  $('note-start').value=toField(note.start);$('note-end').value=toField(note.end);
  setKind(note.end>note.start?'range':'point');
  $('note-error').textContent='';$('note-fields').disabled=false;
  attached();
  $('note-form').hidden=false;onOpen();draw();
  $('note-title').focus({preventScroll:true});
  $('note-form').scrollIntoView({block:'nearest'});
 }
 function attached(){
  $('note-attached').replaceChildren(...form.media.map(item=>{
   const li=document.createElement('li'),name=document.createElement('span');
   name.textContent=item.name;
   // Il pulsante sparisce: il fuoco resta nel modulo, e con lui i tasti.
   li.append(iconSvg(noteIcon([item])),name,button('Togli','Togli '+item.name,()=>{form.media=form.media.filter(m=>m!==item);dirty=true;attached();$('note-text').focus();}));
   return li;
  }));
 }
 async function remove({id,title,start,revision}){
  if(!confirm(`Rimuovere la nota delle ${clock(start)}${title?`, ${title}`:''}? Testo e allegati spariscono e non si possono recuperare.`))return;
  try{await archive().removeAnnotation(id,revision);}
  catch(e){await load();$('note-status').textContent=e.message;return;}
  if(form?.id===id)close();
  await load();
  $('note-add').focus({preventScroll:true});
 }

 $('note-form').oninput=()=>{dirty=true;draw();};
 // Mentre si salva il modulo è fermo: ciò che si scrivesse dopo andrebbe perso.
 const cancel=()=>{if(leave())close();};
 $('note-cancel').onclick=cancel;
 $('note-form').onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();cancel();}};
 $('note-form').onsubmit=async e=>{
  e.preventDefault();
  const saving=form,start=fromField($('note-start').value);
  $('note-fields').disabled=true;$('note-error').textContent='';
  try{
   await archive().saveAnnotation({id:saving.id,night:saving.night,start,end:kind.value==='point'?start:fromField($('note-end').value),
    title:$('note-title').value,text:$('note-text').value,media:saving.media},saving.expected);
   $('note-fields').disabled=false;
   if(form===saving)close();
  }catch(error){
   // Ciò che è scritto resta nel modulo.
   $('note-error').textContent=error.code==='CONFLICT'?'La nota è cambiata in un\'altra scheda: copia ciò che ti serve, annulla e riaprila.':error.message;
  }
  $('note-fields').disabled=false;
  if(form===saving)$('note-save').focus();
  if(!night)return;
  await load();
  // Il comando usato è stato ridisegnato: il fuoco non resta nel vuoto.
  if(document.activeElement===document.body)$('note-add').focus({preventScroll:true});
 };

 return {
  // Una notte aperta, o riletta dopo un import: il modulo della stessa notte resta com'è.
  open(opened){clear();night=opened;if(form&&form.night!==opened.key)close();return load();},
  clear,close,leave,select,editing:()=>!!form,
  add(start,end){if(night)edit({id:crypto.randomUUID(),title:'',text:'',start:Math.round(start),end:Math.round(end),media:[]},0);}
 };
}
