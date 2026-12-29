// SPDX-License-Identifier: GPL-3.0-or-later
// "Import non riuscito" (SG-65): perché, che cosa è rimasto intatto e che cosa fare.
import {number} from './format.js';

const $=id=>document.getElementById(id);
const make=(tag,className,...content)=>{const e=document.createElement(tag);if(className)e.className=className;e.append(...content);return e;};
const CARD=['Controlla che la scheda SD sia ancora inserita.','Scegli di nuovo la sua cartella.'];
const KNOWN={
 NO_SPACE:['manca spazio',['Libera spazio sul disco del computer.','Lascia inserita la scheda SD.','Scegli di nuovo la sua cartella.']],
 SERVER_GONE:['il server non risponde',['Riavvia Sleep Guardian e ricarica la pagina.','Controlla nel Recap se l\'import è passato.']],
 OTHER_DEVICE:['la cartella è di un altro apparecchio',['Scegli la cartella della scheda dello stesso apparecchio.','Un archivio contiene un apparecchio solo.']],
 NO_NIGHTS:['nessuna notte leggibile',['Scegli la cartella principale della scheda SD, non una sua sottocartella.','Se la scheda è nuova, usa il ventilatore almeno una notte.']]
};

// {code, message}: l'errore. nights: quante notti c'erano. unsure: il lavoro si è interrotto senza una risposta.
// again: ripete la scelta dei file. back: ciò che si fa chiudendo.
export function showFailure({code,message,nights,unsure,again,back}){
 const [what,steps]=KNOWN[code]??['',CARD],box=$('import-failed');
 // Senza una risposta non si dice che è fallito.
 const head=unsure?'Import interrotto':'Import non riuscito';
 const title=make('h2','ap-titolo',what?`${head}: ${what}`:head);
 title.id='import-failed-title';title.tabIndex=-1;
 // Un import si scrive tutto insieme. Senza una risposta non si sa se è passato.
 const intact=unsure?'Non si sa se l\'import è passato: controlla il Recap. Non può essere rimasto niente a metà.'
  :(nights>1?`Le ${number(nights)} notti che avevi già sono intatte. `:nights?'La notte che avevi già è intatta. ':'L\'archivio era vuoto: ')+(nights?'Di questo import non è rimasto niente a metà.':'di questo import non è rimasto niente a metà.');
 const repeat=make('button','ap-btn ap-btn--contesto','Scegli di nuovo la cartella'),close=make('button','ap-btn','Torna al recap');
 repeat.type=close.type='button';
 repeat.onclick=()=>{hideFailure();again();};
 close.onclick=()=>{hideFailure();back();};
 box.replaceChildren(title,make('p','ap-nota',message),make('p','intact',intact),make('h3','','Che cosa fare'),make('ol','',...steps.map(step=>make('li','',step))),make('div','bar',repeat,close));
 box.hidden=false;
 title.focus();
}
export function hideFailure(){
 const box=$('import-failed');
 box.hidden=true;
}
