"use strict";
// I componenti dei grafici comuni (docs/design/comuni): le loro prove e i controlli su stili e testi.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const comuni = path.join(__dirname, "..", "docs", "design", "comuni");
for (const file of fs.readdirSync(path.join(comuni, "ui-tests"))) {
  if (file.endsWith(".test.js")) require(path.join(comuni, "ui-tests", file));
}

const ui = path.join(comuni, "ui");
// I sorgenti senza commenti: le regole valgono per ciò che arriva a schermo.
const sorgenti = fs.readdirSync(ui).filter((f) => /\.(css|js)$/.test(f)).map((file) => [
  file,
  fs.readFileSync(path.join(ui, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1"),
]);
const vietato = (nome, regola) => test(nome, () => {
  const trovati = sorgenti.flatMap(([file, testo]) => [...testo.matchAll(regola)].map((m) => `${file}: ${m[0].trim()}`));
  assert.deepEqual(trovati, []);
});

vietato("comuni: nessun colore scritto a mano", /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])|\brgba?\(/gi);
vietato("comuni: i raggi vengono dai token, salvo 50%", /(?:border[\w-]*-radius|borderRadius)\s*:\s*[^;}]*\dpx[^;}]*/gi);
vietato("comuni: nessun testo sotto 12 px", /(?:font-size\s*:\s*|\bfont\s*[:=]\s*[^;\n]*?(?<![\w.]))(?:\d|1[01])(?:\.\d+)?px/gi);
vietato("comuni: nessun peso oltre 600", /font(?:-weight)?\s*[:=]\s*[^;\n]*?\b(?:[789]00|bold|bolder)\b/gi);
vietato("comuni: niente parole di prima nei testi", /segnapost|scarto|rimuovi/gi);

test("comuni: ogni file dice da dove viene", () => {
  const riga = /Comune a Sleep Guardian, PolarPAP ed EMGPAP\. L'originale è in Sleep Guardian,\s*(?:\/\/\s*)?docs\/design\/comuni: le copie non si modificano\./;
  assert.deepEqual(fs.readdirSync(ui).filter((f) => !riga.test(fs.readFileSync(path.join(ui, f), "utf8").slice(0, 600))), []);
});
