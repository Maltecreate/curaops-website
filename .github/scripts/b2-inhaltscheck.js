#!/usr/bin/env node
// Inhalts-Check für die B2-App (b2/index.html).
// Liest die Übungsdaten direkt aus der HTML-Datei (ohne Browser) und prüft sie
// auf typische Fehler: falsche Lösungsindizes, doppelte Optionen, Lücken ohne
// "___", Pronomen ohne Bezugswort, gleiche Lückensätze mit anderer Lösung usw.
//
//   node .github/scripts/b2-inhaltscheck.js            Prüfen (Exit 1 bei Fehlern)
//   node .github/scripts/b2-inhaltscheck.js --alle     auch geprüfte Hinweise zeigen
//   node .github/scripts/b2-inhaltscheck.js --ok       neue Hinweise als geprüft eintragen
//
// FEHLER brechen immer ab. HINWEISE brechen nur ab, wenn sie noch nicht in
// b2-inhaltscheck-ok.txt stehen. Ein Hinweis kommt erst in diese Liste, wenn ein
// Mensch die Aufgabe angesehen hat und sie trotzdem eindeutig ist.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = process.env.B2_HTML || path.join(ROOT, 'b2', 'index.html');
const OKDATEI = path.join(__dirname, 'b2-inhaltscheck-ok.txt');
const ARGS = new Set(process.argv.slice(2));

const src = fs.readFileSync(HTML, 'utf8');

// ---------- Daten aus dem Quelltext holen ----------
// Sucht "const NAME =" und liest das folgende Literal ([...] oder {...}) bis zur
// passenden Klammer, Strings werden dabei beachtet.
function literal(name) {
  const m = new RegExp('\\b(?:const|let|var)\\s+' + name + '\\s*=\\s*').exec(src);
  if (!m) return undefined;
  let i = m.index + m[0].length;
  const open = src[i];
  if (open !== '[' && open !== '{') return undefined;
  let tiefe = 0, q = null;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (q) {
      if (c === '\\') { j++; continue; }
      if (c === q) q = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '[' || c === '{') tiefe++;
    else if (c === ']' || c === '}') {
      tiefe--;
      if (tiefe === 0) return vm.runInNewContext('(' + src.slice(i, j + 1) + ')');
    }
  }
  throw new Error('Literal ' + name + ' nicht abgeschlossen');
}

const D = {};
for (const n of ['GRAMMATIK', 'KURS', 'QUIZ', 'LESEN_A', 'HOEREN_A', 'SCHREIBEN_A', 'ABSCHLUSS', 'SIM',
  'GEGEN', 'PERF', 'PLURAL', 'KOMPO', 'HOEFLICH', 'KONJ', 'Z5FALSCH', 'ZAHLEN', 'SAETZE', 'GNIV', 'VOKABELN']) {
  try { D[n] = literal(n); } catch (e) { D[n] = undefined; }
}

const fehler = [];
const hinweise = []; // {key, text}
const F = (id, t) => fehler.push(id + ': ' + t);
const H = (id, satz, t) => hinweise.push({ key: id + ' | ' + satz, text: id + ': ' + t + '\n      „' + satz + '“' });

for (const n of ['GRAMMATIK', 'KURS', 'QUIZ', 'LESEN_A', 'HOEREN_A', 'ABSCHLUSS', 'SIM', 'VOKABELN']) {
  if (!D[n]) F(n, 'Daten nicht gefunden oder nicht lesbar');
}

const LUECKE = /_{3,}/g;
const NIVEAUS = ['A1', 'A2', 'B1', 'B2', 'C1'];
const SPRACHEN = ['en', 'hi', 'ml', 'ta', 'te', 'kn', 'ur'];
const istText = (s) => typeof s === 'string' && s.trim() !== '';
const norm = (s) => String(s).toLowerCase().replace(/[„“"'.,!?;:–-]/g, ' ').replace(/\s+/g, ' ').trim();

// Optionen + richtige Antwort prüfen
function optionen(id, opts, idx, kontext) {
  if (!Array.isArray(opts) || opts.length < 2) return F(id, 'weniger als 2 Antwortoptionen' + kontext);
  if (!opts.every(istText)) F(id, 'leere oder ungültige Antwortoption' + kontext);
  // exakt vergleichen: „Deutsch“/„deutsch“ sind bei Groß-/Kleinschreibung-Aufgaben bewusst verschieden
  const n = opts.map((o) => String(o).trim().replace(/\s+/g, ' '));
  if (new Set(n).size !== n.length) F(id, 'doppelte Antwortoption ' + JSON.stringify(opts) + kontext);
  if (idx !== undefined && !(Number.isInteger(idx) && idx >= 0 && idx < opts.length)) F(id, 'Lösungsindex ' + idx + ' passt nicht zu ' + opts.length + ' Optionen' + kontext);
}

// ---------- Lückenaufgaben sammeln ----------
// {id, satz, opts, idx}
const luecken = [];
function lueckeItem(id, it) {
  if (!Array.isArray(it) || it.length < 3) return F(id, 'Aufgabe hat nicht die Form [Satz, Optionen, Lösung]');
  const [satz, opts, idx] = it;
  if (!istText(satz)) return F(id, 'leerer Aufgabensatz');
  optionen(id, opts, idx, ' – „' + satz + '“');
  const n = (satz.match(LUECKE) || []).length;
  if (n !== 1) F(id, (n ? n + ' Lücken' : 'keine Lücke (___)') + ' in „' + satz + '“');
  if (Array.isArray(opts) && opts[idx] !== undefined) luecken.push({ id, satz, opts, idx });
}

const gIds = new Set();
for (const g of D.GRAMMATIK || []) {
  if (gIds.has(g.id)) F(g.id, 'Grammatik-ID doppelt');
  gIds.add(g.id);
  if (!istText(g.titel)) F(g.id, 'Titel fehlt');
  if (!Array.isArray(g.items) || !g.items.length) F(g.id, 'keine Übungen');
  (g.items || []).forEach((it, i) => lueckeItem(g.id + '.' + i, it));
  if (g.niveau && !NIVEAUS.includes(g.niveau)) F(g.id, 'unbekanntes Niveau ' + g.niveau);
}
for (const k in D.GNIV || {}) if (!gIds.has(k)) F('GNIV', k + ' gibt es nicht in GRAMMATIK');

const kIds = new Set();
for (const niv in D.KURS || {}) {
  if (!NIVEAUS.includes(niv)) F('KURS', 'unbekanntes Niveau ' + niv);
  for (const l of D.KURS[niv]) {
    if (kIds.has(l.id)) F(l.id, 'Lektions-ID doppelt');
    kIds.add(l.id);
    (l.uebung || []).forEach((it, i) => lueckeItem(l.id + '.' + i, it));
    (l.dialog || []).forEach((z, i) => { if (!Array.isArray(z) || !istText(z[1])) F(l.id, 'Dialogzeile ' + i + ' leer'); });
  }
}

const qIds = new Set();
for (const q of D.QUIZ || []) {
  const id = q.id;
  if (qIds.has(id)) F(id, 'Quiz-ID doppelt');
  qIds.add(id);
  if (!istText(q.frage)) F(id, 'Frage fehlt');
  if (q.niveau && !NIVEAUS.includes(q.niveau)) F(id, 'unbekanntes Niveau ' + q.niveau);
  if (!q.ue || SPRACHEN.some((s) => !istText(q.ue[s]))) F(id, 'Übersetzung fehlt (' + SPRACHEN.filter((s) => !(q.ue && istText(q.ue[s]))).join(',') + ')');
  if (q.typ === 'luecke') lueckeItem(id, [q.frage, q.opts, 0]);
  else if (q.typ === 'mc') optionen(id, q.opts, 0, ' – „' + q.frage + '“');
  else if (q.typ === 'rf') { if (typeof q.richtig !== 'boolean') F(id, 'richtig/falsch ist kein true/false'); }
  else if (q.typ === 'zuordnen') {
    const p = q.paare || [];
    if (p.length < 3) F(id, 'zu wenige Paare');
    if (new Set(p.map((x) => norm(x[0]))).size !== p.length || new Set(p.map((x) => norm(x[1]))).size !== p.length) F(id, 'Paare nicht eindeutig');
  } else F(id, 'unbekannter Typ ' + q.typ);
}

// ---------- Lesen / Hören / Abschluss ----------
function fragenPruefen(x, kontext) {
  const id = x.id || kontext;
  const f = x.fragen || [];
  if (!f.length) return F(id, 'keine Fragen');
  const namen = (x.texte || []).map((t) => String(t[0]).split(/\s*[–-]\s*/)[0].trim());
  const sprecher = new Set((x.dialog || []).map((z) => z[0]));
  const benutzt = {};
  f.forEach((q, i) => {
    const qid = id + '.' + i;
    if (!istText(q[0])) F(qid, 'Frage leer');
    const a = q[1];
    if (Array.isArray(a)) optionen(qid, a, q[2], ' – „' + q[0] + '“');
    else if (typeof a === 'boolean') { /* richtig/falsch */ }
    else if (typeof a === 'number') {
      if (!x.ueberschriften || a < 0 || a >= x.ueberschriften.length) F(qid, 'Überschrift/Satz ' + a + ' gibt es nicht');
      benutzt[a] = (benutzt[a] || 0) + 1;
    } else if (typeof a === 'string') {
      if (x.opts) { if (!x.opts.includes(a)) F(qid, 'Lösung „' + a + '“ ist keine Option'); }
      else if (/^[A-F]$/.test(a)) { if ('ABCDEF'.indexOf(a) >= Math.max(namen.length, 1)) F(qid, 'Person ' + a + ' gibt es nicht'); }
      else if (!namen.includes(a) && !sprecher.has(a)) F(qid, 'Person „' + a + '“ kommt nicht vor');
    } else F(qid, 'unbekanntes Antwortformat');
  });
  for (const u in benutzt) if (benutzt[u] > 1) F(id, 'Überschrift/Satz ' + u + ' ist mehrfach die Lösung');
  if (x.ueberschriften && new Set(x.ueberschriften.map(norm)).size !== x.ueberschriften.length) F(id, 'doppelte Überschriften');
}
const lhIds = new Set();
for (const x of [...(D.LESEN_A || []), ...(D.HOEREN_A || [])]) {
  if (lhIds.has(x.id)) F(x.id, 'ID doppelt');
  lhIds.add(x.id);
  if (x.niveau && !NIVEAUS.includes(x.niveau)) F(x.id, 'unbekanntes Niveau ' + x.niveau);
  if (!(x.texte && x.texte.length) && !(x.dialog && x.dialog.length)) F(x.id, 'kein Text/Dialog');
  fragenPruefen(x);
}
const sIds = new Set((D.SCHREIBEN_A || []).map((s) => s.id));
for (const k in D.SAETZE || {}) for (const teil in D.SAETZE[k]) for (const id of D.SAETZE[k][teil]) {
  if (!lhIds.has(id) && !sIds.has(id)) F('Prüfungssatz ' + k, teil + ': ' + id + ' gibt es nicht');
}
for (const a of D.ABSCHLUSS || []) {
  if (!NIVEAUS.includes(a.niveau)) F(a.id, 'unbekanntes Niveau ' + a.niveau);
  for (const t of a.teile || []) {
    const id = a.id + '/' + t.typ;
    if (t.fragen) fragenPruefen(Object.assign({}, t, { id }));
    if (t.items) t.items.forEach((it, i) => (/___/.test(it[0]) ? lueckeItem(id + '.' + i, it) : optionen(id + '.' + i, it[1], it[2], ' – „' + it[0] + '“')));
  }
}

// ---------- Simulation ----------
for (const s of D.SIM || []) {
  (s.sz || []).forEach((z, i) => {
    const id = s.id + '.' + i;
    if (!z.f && !z.o) return;
    optionen(id, z.o, 0, ' – „' + z.f + '“');
    if (z.typ === 'h' && !istText(z.sag)) F(id, 'Hörszene ohne Text (sag)');
    // Zitat in der Erklärung muss im gehörten/gelesenen Text stehen
    const zitat = String(z.e || '').match(/„([^“…]{8,})“/);
    const quelle = norm([z.sag, z.text, z.f, ...(z.o || [])].join(' '));
    if (zitat && (z.typ === 'h' || z.typ === 'l') && !quelle.includes(norm(zitat[1]))) H(id, z.f, 'Erklärung zitiert „' + zitat[1] + '“, das steht so nicht im Text');
  });
}

// ---------- Spiele ----------
function eindeutig(name, liste, key) {
  const seen = new Set();
  for (const x of liste || []) {
    const k = norm(key(x));
    if (seen.has(k)) F(name, '„' + key(x) + '“ doppelt');
    seen.add(k);
  }
}
eindeutig('GEGEN', D.GEGEN, (x) => x[0]);
eindeutig('PERF', D.PERF, (x) => x[0]);
eindeutig('PLURAL', D.PLURAL, (x) => x[0]);
eindeutig('KOMPO', D.KOMPO, (x) => x[2]);
eindeutig('ZAHLEN', (D.ZAHLEN || []).map(String), (x) => x);
for (const [inf, pf] of D.PERF || []) {
  if (!/^(hat|ist) \S+$/.test(pf)) F('PERF', inf + ' → „' + pf + '“ (Form „hat/ist + Partizip“ erwartet)');
}
for (const [a, b] of D.GEGEN || []) if (norm(a) === norm(b)) F('GEGEN', a + ' = ' + b);
for (const x of D.HOEFLICH || []) if (Array.isArray(x[1])) optionen('HOEFLICH ' + x[0], x[1], 0, '');

// ---------- Lücken: inhaltliche Prüfungen ----------
// Kleinbuchstaben-Wörter im ganzen Bestand: so lassen sich großgeschriebene
// Satzanfänge (Verben, Pronomen) von Nomen und Namen unterscheiden.
const kleinWoerter = new Set();
for (const l of luecken) for (const w of l.satz.split(/[^A-Za-zÄÖÜäöüß]+/)) if (/^[a-zäöüß]/.test(w)) kleinWoerter.add(w);
const NICHT_BEZUG = new Set(['Sie', 'Ihnen', 'Ihr', 'Ihre', 'Ihren', 'Ihrem', 'Ihrer', 'Ich', 'Du', 'Wir', 'Er', 'Es', 'Man', 'Herr', 'Frau', 'Ja', 'Nein', 'Bitte', 'Danke', 'Hallo', 'Guten', 'Moin']);
const PERSON = /^(Herrn?|Frau|Mann|Männer|Kind|Kinder|Mutter|Vater|Eltern|Kolleg|Chef|Patient|Kund|Freund|Nachbar|Arzt|Ärzt|Lehrer|Bruder|Schwester|Sohn|Tochter|Oma|Opa|Gast|Gäste|Bewohner|Mitarbeit|Leute|Team|Mieter|Vermieter|Pfleg|Schüler|Azubi|Besucher|Handwerker|Techniker|Ingenieur|Meister|Baby|Partner|Familie|Mädchen|Junge|Person|Mensch|Bewerber|Teilnehmer|Kranke|Senior|Nutzer|Fahrer|Elektriker|Koch|Köchin|Polizist|Vorgesetzt|Leiter|Pflegekr|Kräfte|Ehe|Tante|Onkel|Enkel|Großmutter|Großvater|Großeltern|Student|Auszubild|Hausarzt|Kassierer|Verkäufer|Kellner|Empfang|Bewohnerin|Angehörig|Klient|Beschäftigt|Firma|Chefin|Dame|Herren|Kollegium|Abteilung|Praxis|Mitbewohner|Vermieterin)/;
// Nomen aus der Wortliste; ein großgeschriebenes Wort, das kein bekanntes Nomen
// ist und nicht wie eins endet, ist sehr wahrscheinlich ein Name (Anna, Herr Roth).
const NOMEN = new Set();
for (const v of D.VOKABELN || []) for (const w of String(v[1] || '').split(/[^A-Za-zÄÖÜäöüß-]+/)) if (/^[A-ZÄÖÜ]/.test(w)) NOMEN.add(w);
const istName = (w) => !NOMEN.has(w) && !/(ung|heit|keit|schaft|tion|ment|tät|nis|ei|um|chen|zeug|werk|platz|zimmer|haus|plan|tag|stelle|karte|zeit)$/.test(w);
// „es“ fehlt bewusst: meist unpersönlich (es regnet, wie geht es dir)
const P3 = new Set(['ihn', 'ihm', 'ihr', 'ihnen', 'sie', 'er']);
const DATIV = new Set(['ihm', 'ihnen']);
const fill = (l) => l.satz.replace(LUECKE, l.opts[l.idx]);

for (const l of luecken) {
  const antwort = String(l.opts[l.idx]);
  const woerter = antwort.split(/\s+/);
  const pron = woerter.filter((w) => P3.has(w));
  const ganzerSatz = fill(l);

  // 1) Pronomen ohne Bezugswort (Fehler aus der 5-Minuten-Runde, PR 104)
  if (pron.length) {
    const rest = l.satz.replace(LUECKE, ' ');
    const tokens = rest.split(/[^A-Za-zÄÖÜäöüß]+/).filter(Boolean);
    const kandidaten = tokens.filter((w) => /^[A-ZÄÖÜ]/.test(w) && !NICHT_BEZUG.has(w) && !kleinWoerter.has(w.toLowerCase()))
      .concat((rest.match(/\b(Herrn?|Frau) [A-ZÄÖÜ]/g) || []));
    const personen = kandidaten.filter((w) => PERSON.test(w) || istName(w));
    // „ihr“ als Possessiv oder „ihr“ = 2. Person Plural braucht keinen Dativ-Bezug
    const dativ = pron.filter((w) => DATIV.has(w) || (w === 'ihr' && (woerter.length > 1 || l.opts.some((o) => /^(sie|ihm|ihn|ihnen|ihre)$/.test(o))))).length;
    if (kandidaten.length < pron.length) H(l.id, l.satz, 'Lösung „' + antwort + '“ enthält Pronomen, aber im Satz steht kein (ausreichendes) Bezugswort');
    else if (dativ && personen.length === 0) H(l.id, l.satz, 'Lösung „' + antwort + '“ (Dativ, Person) – im Satz steht keine Person, auf die sich das Pronomen bezieht');
  }

  // 2) doppeltes Wort nach dem Einsetzen („den den“, „zu zu“)
  const dop = ganzerSatz.match(/\b([A-Za-zÄÖÜäöüß]{2,})\s+\1\b/i);
  if (dop && !/^(die|das)$/i.test(dop[1])) H(l.id, l.satz, 'nach dem Einsetzen steht „' + dop[0] + '“ doppelt');
}

// 3) gleicher Lückensatz an zwei Stellen: was hier richtig ist, darf dort nicht als falsch gelten
const nachSatz = new Map();
for (const l of luecken) {
  const k = norm(l.satz);
  if (!nachSatz.has(k)) nachSatz.set(k, []);
  nachSatz.get(k).push(l);
}
for (const [, ls] of nachSatz) {
  for (const a of ls) for (const b of ls) if (a !== b) {
    const r = norm(a.opts[a.idx]);
    if (b.opts.some((o, i) => i !== b.idx && norm(o) === r)) F(a.id + ' / ' + b.id, '„' + a.opts[a.idx] + '“ ist bei gleichem Satz einmal richtig, einmal falsch');
  }
}

// ---------- Ausgabe ----------
const ok = new Set(fs.existsSync(OKDATEI) ? fs.readFileSync(OKDATEI, 'utf8').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#')) : []);
const neu = hinweise.filter((h) => !ok.has(h.key));

console.log('B2-Inhaltscheck: ' + luecken.length + ' Lückenaufgaben, ' + (D.QUIZ || []).length + ' Quizfragen, ' + lhIds.size + ' Lese-/Hörtexte, ' + (D.SIM || []).length + ' Simulationen geprüft.');
if (fehler.length) {
  console.log('\n✗ ' + fehler.length + ' FEHLER:');
  for (const f of fehler) console.log('  - ' + f);
}
const zeigen = ARGS.has('--alle') ? hinweise : neu;
if (zeigen.length) {
  console.log('\n! ' + zeigen.length + (ARGS.has('--alle') ? '' : ' neue') + ' HINWEISE (bitte Aufgabe ansehen):');
  for (const h of zeigen) console.log('  - ' + h.text);
}
if (ARGS.has('--ok') && neu.length) {
  fs.appendFileSync(OKDATEI, neu.map((h) => h.key).join('\n') + '\n');
  console.log('\n' + neu.length + ' Hinweise als geprüft eingetragen.');
} else if (neu.length) {
  console.log('\nWenn eine Aufgabe trotz Hinweis eindeutig ist: mit --ok in ' + path.basename(OKDATEI) + ' eintragen.');
}
const gesperrt = fehler.length || (neu.length && !ARGS.has('--ok'));
console.log(gesperrt ? '\nErgebnis: NICHT OK' : '\nErgebnis: OK (' + (hinweise.length - neu.length) + ' geprüfte Hinweise)');
process.exit(gesperrt ? 1 : 0);
