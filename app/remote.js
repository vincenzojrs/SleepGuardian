// SPDX-License-Identifier: GPL-3.0-or-later
// La pagina del server: passkey, sblocco della copia cifrata, notti. Le chiavi restano nel browser (ADR 0002).
import {askKey,button} from './keys.js';
import {loadKey} from '../archive/keys.js';
import {openPublished} from '../archive/published.js';

const $=id=>document.getElementById(id);
const say=text=>{$('status').textContent=text;};
const actions=(...elements)=>$('actions').replaceChildren(...elements);
const item=text=>{const found=document.createElement('li');found.textContent=text;return found;};

// Senza sessione (scaduta o revocata) non resta a schermo nulla di ciò che si era letto.
let visit=0,reading=0;
function signedOut(message=''){
 visit++;
 actions();$('nights').replaceChildren();$('devices').replaceChildren();
 $('inside').hidden=true;$('login').hidden=false;
 say(message);
}

async function request(path,options){
 const started=visit;
 const response=await fetch(path,options).catch(()=>null);
 // La risposta a una visita finita non dice nulla di quella di adesso: quella lettura si ferma qui.
 if(started!==visit||response?.status===401&&!$('login').hidden)return new Promise(()=>{});
 if(!response)throw Error('Il server non risponde: riprova.');
 if(response.status===401){
  signedOut('L\'accesso è scaduto o è stato revocato.');
  throw Error($('status').textContent);
 }
 return response;
}
async function post(path,body={}){
 const response=await request(path,{method:'POST',headers:{'X-Sleep-Guardian':'1'},body:JSON.stringify(body)});
 if(!response.ok)throw Error(response.status===403?'Accesso rifiutato.':'Il server non risponde: riprova.');
 return response.json();
}
const source={async read(path){
 const response=await request('/api/archive/'+path);
 if(response.status===404)return null;
 if(!response.ok)throw Error('Il server non risponde: riprova.');
 return new Uint8Array(await response.arrayBuffer());
}};

// Ogni uscita e ogni rientro cambiano visit: una lettura partita prima non scrive più nella pagina.
async function show(master){
 const started=visit;
 const archive=await openPublished(source,master);
 const nights=await archive.listNights();
 if(started!==visit)return;
 $('nights').replaceChildren(...nights.map(night=>item(night.key)));
 actions();
}

const day=ms=>new Date(ms).toLocaleDateString('it-IT');
function row(device){
 const found=item(device.name+(device.current?' (questo dispositivo)':'')+', dal '+day(device.created)+(device.revoked?', revocato il '+day(device.revoked):''));
 if(!device.revoked)found.append(' ',button('Revoca',run(async()=>{
  if(!confirm('Revocare "'+device.name+'"? Per rientrare servirà un nuovo codice monouso.'))return;
  await post('/api/devices/'+device.id+'/revoke');
  await refresh();
 })));
 return found;
}

async function refresh(){
 // La visita cambia solo entrando dalla pagina di accesso: un aggiornamento non scarta le azioni in corso.
 const started=$('login').hidden?visit:++visit;
 // Conta solo l'ultimo aggiornamento: uno precedente, arrivato dopo, non riscrive nulla.
 const mine=++reading,stale=()=>started!==visit||mine!==reading;
 // Si pulisce qui e non alla fine: un errore arrivato intanto da un'altra azione resta a schermo.
 say('');
 $('login').hidden=true;$('inside').hidden=false;
 const response=await request('/api/devices');
 if(!response.ok)throw Error('Il server non risponde: riprova.');
 const devices=await response.json();
 if(stale())return;
 $('devices').replaceChildren(...devices.map(row));
 const found=await source.read('archive.json');
 if(stale())return;
 if(!found){say('Sul server non c\'è ancora una copia cifrata.');return;}
 const header=JSON.parse(new TextDecoder().decode(found));
 const master=await loadKey(header.id);
 if(stale())return;
 if(master)await show(master);
 else askKey({say,actions,prefix:'remote',header,opened:master=>{say('');actions();return show(master);},cancel:''});
}

const run=task=>async()=>{try{await task();}catch(e){say(e.message);}};
$('register').onclick=run(async()=>{
 const code=$('code').value.trim(),name=$('name').value.trim();
 if(!code||!name){say('Scrivi il codice monouso e un nome per il dispositivo.');return;}
 const options=await post('/api/register/options',{code,name});
 const made=await navigator.credentials.create({publicKey:PublicKeyCredential.parseCreationOptionsFromJSON(options)});
 await post('/api/register/verify',{code,name,response:made.toJSON()});
 $('code').value='';
 await refresh();
});
$('sign-in').onclick=run(async()=>{
 const options=await post('/api/login/options');
 const found=await navigator.credentials.get({publicKey:PublicKeyCredential.parseRequestOptionsFromJSON(options)});
 await post('/api/login/verify',{response:found.toJSON()});
 await refresh();
});
$('logout').onclick=run(async()=>{await post('/api/logout');signedOut();});
$('refresh').onclick=run(refresh);

// All'apertura: con una sessione valida si entra senza chiedere di nuovo la passkey.
run(async()=>{
 const response=await fetch('/api/devices').catch(()=>null);
 if(response?.ok)await refresh();
 else signedOut(response?.status===401?'':'Il server non risponde: riprova.');
})();
