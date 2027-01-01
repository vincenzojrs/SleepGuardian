// SPDX-License-Identifier: GPL-3.0-or-later
// Le regole di lettura del design system, usate da catalogo.test.js e notte-comune.test.js.
'use strict';

// Ogni testo visibile: misura, peso e contrasto sul fondo che ha davvero sotto. I comandi spenti sono esclusi dal contrasto.
const faults = page => page.evaluate(() => {
  const pen = document.createElement('canvas').getContext('2d', {willReadFrequently: true});
  pen.canvas.width = pen.canvas.height = 1;
  const paint = colors => {
    for (const color of ['#fff', ...colors]) { pen.fillStyle = color; pen.fillRect(0, 0, 1, 1); }
    return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const light = rgb => rgb.map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const found = [];
  let seen = 0;
  for (const el of document.body.querySelectorAll('*')) {
    if (el.closest('script,style,option') || !el.checkVisibility({visibilityProperty: true})) continue;
    const field = el.matches('input:not([type=checkbox],[type=range]),select,textarea');
    const written = [...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim());
    if (!field && !written) continue;
    seen++;
    const style = getComputedStyle(el);
    const who = `${el.tagName.toLowerCase()}.${el.getAttribute('class') || ''} "${(el.value || el.placeholder || el.textContent).trim().slice(0, 30)}"`;
    if (parseFloat(style.fontSize) < 12) found.push(`${who}: ${style.fontSize}`);
    if (Number(style.fontWeight) > 600) found.push(`${who}: peso ${style.fontWeight}`);
    if (el.closest(':disabled')) continue;
    const backgrounds = [];
    for (let node = el; node; node = node.parentElement) backgrounds.unshift(getComputedStyle(node).backgroundColor);
    const under = paint(backgrounds);
    const color = el instanceof SVGElement ? style.fill : style.color;
    const colors = field && el.placeholder && !el.value ? [getComputedStyle(el, '::placeholder').color] : [color];
    const [a, b] = [light(paint([...backgrounds, ...colors])), light(under)].sort((x, y) => y - x);
    const ratio = (a + 0.05) / (b + 0.05);
    if (ratio < 4.5) found.push(`${who}: contrasto ${ratio.toFixed(2)}`);
  }
  return {found, seen};
});

module.exports = {faults};
