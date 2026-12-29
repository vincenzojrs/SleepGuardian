// SPDX-License-Identifier: GPL-3.0-or-later
// I tre gruppi di curve della notte; nessun DOM.
import {number} from './format.js';

export const GROUPS=['respiro','cuore','sensori'];
export const groupOf=label=>label.startsWith('polar:')?'cuore':label.startsWith('sensor:')?'sensori':'respiro';
// source: da dove vengono i dati del gruppo.
export const groupNote=(source,shown,total)=>total?`${source}, ${number(shown)} ${shown===1?'curva':'curve'} di ${number(total)}`:'nessun dato in questa notte';
