// build.mjs — prepara il sito da pubblicare: da public/ (unica fonte) a dist/ (la cartella che Vercel mette in rete).
//
//   node build.mjs [cartella di destinazione]        predefinita: dist/, esclusa da git
//
// Nessun elenco di file da tenere aggiornato a mano: decide questo programma, con quattro regole uguali per tutti.
//  1. Ogni pagina (public/*.html) esce in un file solo: stili e script indicati con <link rel="stylesheet"> e <script src> finiscono
//     dentro la pagina. Chi la apre riceve una versione intera: dopo una pubblicazione non può avere la pagina nuova con uno script
//     vecchio o il contrario, nemmeno riaprendo una scheda dopo giorni. E all'apertura basta una richiesta.
//  2. I file che si scaricano a parte (caratteri, immagini, elenco dei comuni, moduli e librerie della scansione) escono in
//     v/<impronta>/…, dove l'impronta dipende dal contenuto: file cambiato = indirizzo nuovo. Il browser può quindi tenerli per un anno
//     senza richiederli (vercel.json) e una pagina rimasta aperta non riceve mai un file di un'altra versione.
//  3. Se una pagina, uno stile o uno script nomina un file che in public/ non c'è, il programma si ferma con un errore: Vercel non
//     pubblica e resta in rete la versione di prima.
//  4. Tutto il resto di public/ esce allo stesso indirizzo (per esempio le foto della cassetta).
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const QUI = path.dirname(fileURLToPath(import.meta.url));

// File di public/ utili solo a chi lavora al progetto: non si pubblicano.
const SOLO_PROGETTO = [/\.cjs$/, /(^|\/)package\.json$/, /(^|\/)LEGGIMI\.md$/, /\.sha256$/];
// Cartelle i cui file viaggiano insieme (si cercano fra loro, o c'è una licenza da accompagnare): un'impronta per tutta la cartella.
// Prima le librerie della scansione: pesano 14 MB e cambiano di rado, così un ritocco ai moduli non le fa riscaricare.
const INSIEME = ['scansione/vendor/', 'scansione/', 'elenchi/', 'fonts/'];
// I browser li chiedono anche da soli, senza guardare la pagina: escono anche all'indirizzo fisso.
const INDIRIZZO_FISSO = ['favicon.ico', 'apple-touch-icon.png'];
// Testi degli script che sembrano file ma non lo sono.
const NON_FILE = ['Stripe.js'];

const ESTENSIONI = 'html|css|js|mjs|json|png|jpe?g|webp|svg|ico|woff2|wasm|gz';
const NEGLI_SCRIPT = new RegExp('(["\'`])(\\.?\\/?[\\w-][\\w./-]*\\.(?:' + ESTENSIONI + ')|\\.\\/(?:[\\w-]+\\/)+)(?=["\'`?#])', 'g');
const NEGLI_STILI = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
const NEGLI_ATTRIBUTI = /\b(?:href|src)="([^"]*)"/g;
const esterno = u => /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(u);

export function costruisci({ sorgente = path.join(QUI, 'public'), destinazione = path.join(QUI, 'dist'), trasforma = (f, testo) => testo } = {}) {
  const elenco = elencoFile(sorgente).filter(f => !SOLO_PROGETTO.some(re => re.test(f)));
  const cE = new Set(elenco), inPagina = new Set(), indirizzo = new Map(), uscita = new Map();
  const errore = m => { throw new Error('Sito non pubblicabile: ' + m); };
  const testo = f => trasforma(f, fs.readFileSync(path.join(sorgente, f), 'utf8'));
  const cartella = f => (f.includes('/') ? f.slice(0, f.lastIndexOf('/') + 1) : '');
  const gruppoDi = f => INSIEME.find(g => f.startsWith(g));
  controllaImpronte(sorgente, errore);

  // Un indirizzo scritto in un file («./vendor/mrz/mrz.js», «fonts/x.woff2?v=3», «vendor/») → il file, o la cartella, di public/.
  function risolvi(scritto, da, basi) {
    const nudo = scritto.replace(/[?#].*$/, '').replace(/^\.?\//, '');
    for (const b of basi) {
      const f = path.posix.normalize(b + nudo);
      if (cE.has(f) || (f.endsWith('/') && elenco.some(x => x.startsWith(f)))) return f;
    }
    return errore('«' + scritto + '», nominato in ' + da + ', non c\'è in public/');
  }
  // Indirizzo pubblicato di un file o di una cartella; i file isolati (immagini, icone) ricevono qui la loro impronta.
  function pubblicato(f) {
    if (indirizzo.has(f)) return indirizzo.get(f);
    if (gruppoDi(f)) return errore('«' + f + '» usato prima di avere un\'impronta');
    const contenuto = fs.readFileSync(path.join(sorgente, f)), a = 'v/' + impronta([[f, contenuto]]) + '/' + f;
    uscita.set(a, contenuto); indirizzo.set(f, a);
    return a;
  }

  // Cartelle con un'impronta sola. I moduli si cercano fra loro con «./…» (stessa cartella, non cambia); i file di un'altra cartella con
  // impronta (le librerie) si raggiungono risalendo da v/<impronta>/scansione/.
  for (const g of INSIEME) {
    const file = elenco.filter(f => gruppoDi(f) === g);
    if (!file.length) continue;
    const contenuti = file.map(f => {
      if (!/^[^/]+\.(js|mjs)$/.test(f.slice(g.length)) || g === 'scansione/vendor/') return [f, fs.readFileSync(path.join(sorgente, f))];
      const nuovo = testo(f).replace(NEGLI_SCRIPT, (tutto, v, u) => {
        const t = risolvi(u, f, [g, g + 'vendor/']);
        if (gruppoDi(t) === g || !u.startsWith('./')) return tutto;
        const risali = '../'.repeat(cartella('v/x/' + f).split('/').length - 2);
        return v + risali + indirizzo.get(t).slice('v/'.length);
      });
      return [f, Buffer.from(snellisci(nuovo, 'js'))];
    });
    const base = 'v/' + impronta(contenuti) + '/';
    for (const [f, c] of contenuti) { uscita.set(base + f, c); indirizzo.set(f, base + f); }
    for (const c of new Set(file.map(cartella)).add(g)) indirizzo.set(c, base + c);
  }

  // Stili e script delle pagine: gli indirizzi scritti diventano quelli pubblicati (le pagine restano alla radice, come oggi).
  const stile = (css, da) => css.replace(NEGLI_STILI, (tutto, v, u) => (esterno(u) ? tutto : 'url(' + v + pubblicato(risolvi(u, da, [cartella(da)])) + v + ')'));
  const script = (js, da) => js.replace(NEGLI_SCRIPT, (tutto, v, u) => {
    if (NON_FILE.includes(u)) return tutto;
    const f = risolvi(u, da, ['']);
    return f.endsWith('.html') ? tutto : v + /^(\.?\/)?/.exec(u)[0] + pubblicato(f);
  });
  const pagine = elenco.filter(f => /^[^/]+\.html$/.test(f));
  if (!pagine.includes('index.html')) errore('manca index.html');
  for (const f of pagine) {
    const pezzi = [], metti = s => '\u0000' + (pezzi.push(s) - 1) + '\u0000';
    const dentro = (u, est) => { const g = risolvi(u, f, ['']); if (!g.endsWith(est)) errore(f + ': «' + u + '» non è un file ' + est); inPagina.add(g); return g; };
    // In una passata sola, nell'ordine della pagina: i commenti spariscono, stili e script entrano nella pagina.
    let html = testo(f).replace(/<!--[\s\S]*?-->\n?|<link\b[^>]*rel="stylesheet"[^>]*>|<style>([\s\S]*?)<\/style>|<script\b([^>]*)>([\s\S]*?)<\/script>/g, (tutto, css, attributi, codice) => {
      if (tutto.startsWith('<!--')) return '';
      if (css !== undefined) return metti('<style>\n' + stile(snellisci(css, 'css'), f) + '</style>');
      if (tutto.startsWith('<link')) {
        const m = /^<link rel="stylesheet" href="([^"]+)">$/.exec(tutto) || errore(f + ': stile non previsto: ' + tutto), g = dentro(m[1], '.css');
        return metti('<style>\n' + sicuro(stile(snellisci(testo(g), 'css'), g), /<\/style/i, g) + '</style>');
      }
      const m = /^ src="([^"]+)"$/.exec(attributi);
      if (attributi && (!m || codice)) errore(f + ': script non previsto: <script' + attributi + '>');
      const g = m ? dentro(m[1], '.js') : f;
      return metti('<script>\n' + sicuro(script(snellisci(m ? testo(g) : codice, 'js'), g), /<!--|<\/?script/i, g) + '</script>');
    });
    html = html.replace(NEGLI_ATTRIBUTI, (tutto, u) => {
      if (!u || esterno(u)) return tutto;
      const t = risolvi(u, f, ['']);
      return t.endsWith('.html') ? tutto : tutto.replace(u, pubblicato(t));
    });
    html = html.replace(/\u0000(\d+)\u0000/g, (tutto, i) => pezzi[i]);
    uscita.set(f, Buffer.from(html));
  }
  function sicuro(codice, vietato, da) {
    const m = vietato.exec(codice);
    return m ? errore(da + ': «' + m[0] + '» dentro il codice chiuderebbe la pagina a metà') : codice;
  }

  // Il resto di public/, allo stesso indirizzo.
  const altri = elenco.filter(f => !inPagina.has(f) && !uscita.has(f) && !indirizzo.has(f));
  for (const f of altri.concat(INDIRIZZO_FISSO.filter(f => cE.has(f)))) uscita.set(f, fs.readFileSync(path.join(sorgente, f)));

  svuota(destinazione, sorgente, errore);
  for (const [f, c] of uscita) { const p = path.join(destinazione, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); }
  return { file: [...uscita.keys()].sort(), pagine, altri, indirizzo };
}

// Impronta di un insieme di file: dipende dai nomi e dal contenuto.
function impronta(file) {
  const h = createHash('sha256');
  for (const [f, c] of file) h.update(f + '\0' + c.length + '\0').update(c);
  return h.digest('hex').slice(0, 10);
}

function elencoFile(radice) {
  const r = [];
  (function giro(d) {
    for (const x of fs.readdirSync(path.join(radice, d), { withFileTypes: true })) {
      if (x.name.startsWith('.')) continue;
      if (x.isDirectory()) giro(d + x.name + '/'); else r.push(d + x.name);
    }
  })('');
  return r.sort();
}

// Librerie con l'elenco delle impronte (scansione/vendor/impronte.sha256): ci sono tutte, e sono quelle registrate.
function controllaImpronte(sorgente, errore) {
  const f = 'scansione/vendor/impronte.sha256';
  if (!fs.existsSync(path.join(sorgente, f))) return errore('manca ' + f);
  for (const riga of fs.readFileSync(path.join(sorgente, f), 'utf8').trim().split('\n')) {
    const [attesa, nome] = riga.split(/\s+/), p = path.join(sorgente, 'scansione/vendor', nome);
    if (!fs.existsSync(p)) errore('manca scansione/vendor/' + nome);
    if (createHash('sha256').update(fs.readFileSync(p)).digest('hex') !== attesa) errore('scansione/vendor/' + nome + ' non è la libreria registrata');
  }
}

// La destinazione si cancella solo se è vuota o è una copia fatta da qui: un percorso sbagliato non deve cancellare altro.
function svuota(destinazione, sorgente, errore) {
  const d = path.resolve(destinazione), s = path.resolve(sorgente);
  if ((s + path.sep).startsWith(d + path.sep) || (d + path.sep).startsWith(s + path.sep)) errore('la destinazione non può contenere public/ né starci dentro');
  if (fs.existsSync(d) && fs.readdirSync(d).length && !(fs.existsSync(path.join(d, 'index.html')) && fs.existsSync(path.join(d, 'v')))) errore(d + ' contiene altro: non la cancello');
  fs.rmSync(d, { recursive: true, force: true });
  fs.mkdirSync(d, { recursive: true });
}

// Toglie da stili e script i commenti, gli spazi a inizio e fine riga e le righe vuote: circa un terzo di peso in meno e gli appunti di
// lavoro restano nel progetto. Il codice non cambia (le prove confrontano le due versioni con un analizzatore vero). Al minimo dubbio
// su che cosa sia un commento, il file resta com'è.
export function snellisci(codice, tipo) {
  const js = tipo === 'js', n = codice.length, pila = [], tonde = [];
  let esito = '', riga = '', ultimo = '', parola = '', i = 0;
  const chiudiRiga = () => { const r = riga.trim(); if (r) esito += r + '\n'; riga = ''; };
  // Testo da lasciare com'è, anche su più righe (stringhe e modelli `…`): la riga in corso non si può più rifinire a sinistra
  const intatto = s => { riga = riga ? riga.replace(/^\s+/, '') + s : s; if (s.includes('\n')) { esito += riga; riga = ''; } };
  while (i < n) {
    const c = codice[i], d = codice[i + 1];
    if (c === '/' && d === '*') {
      const f = codice.indexOf('*/', i + 2);
      if (f < 0) return codice;
      if (js && codice.slice(i, f).includes('\n')) chiudiRiga(); else riga += ' ';
      i = f + 2; continue;
    }
    if (js && c === '/' && d === '/') { const f = codice.indexOf('\n', i); i = f < 0 ? n : f; continue; }
    if (c === '\n') { chiudiRiga(); i++; continue; }
    if (c === '"' || c === "'") {
      let f = i + 1;
      while (f < n && codice[f] !== c) { if (codice[f] === '\n') return codice; f += codice[f] === '\\' ? 2 : 1; }
      if (f >= n) return codice;
      riga += codice.slice(i, f + 1); i = f + 1; ultimo = c; parola = ''; continue;
    }
    if (js && (c === '`' || (c === '}' && pila[pila.length - 1] === '${'))) {      // inizio di un modello, o ripresa dopo ${…}
      if (c === '}') pila.pop();
      let f = i + 1;
      while (f < n && codice[f] !== '`' && !(codice[f] === '$' && codice[f + 1] === '{')) f += codice[f] === '\\' ? 2 : 1;
      if (f >= n) return codice;
      const apre = codice[f] === '$';
      if (apre) pila.push('${');
      intatto(codice.slice(i, f + (apre ? 2 : 1))); i = f + (apre ? 2 : 1); ultimo = apre ? '{' : '`'; parola = ''; continue;
    }
    if (js && c === '/') {
      const resto = codice.slice(i + 1, codice.indexOf('\n', i) < 0 ? n : codice.indexOf('\n', i));
      const dopoParola = /^(return|typeof|case|in|of|delete|void|throw|new|else|do|instanceof|yield|await)$/.test(parola);
      if (ultimo === '}' && /["'`/]/.test(resto)) return codice;      // dopo un blocco: divisione o espressione regolare? nel dubbio il file resta com'è
      if (!dopoParola && /[\w$)\]}"'`]/.test(ultimo)) { riga += c; ultimo = c; parola = ''; i++; continue; }      // divisione
      let f = i + 1, classe = false;
      while (f < n && (classe || codice[f] !== '/')) { if (codice[f] === '\n') return codice; if (codice[f] === '[') classe = true; else if (codice[f] === ']') classe = false; f += codice[f] === '\\' ? 2 : 1; }
      if (f >= n) return codice;
      riga += codice.slice(i, f + 1); i = f + 1; ultimo = ')'; parola = ''; continue;
    }
    if (js && c === '(') tonde.push(/^(if|while|for|with)$/.test(parola));
    if (js && c === ')') { riga += c; i++; ultimo = tonde.pop() ? '(' : ')'; parola = ''; continue; }      // dopo «if (…)» può cominciare un'espressione
    if (js && c === '{') pila.push('{');
    if (js && c === '}') { if (pila.pop() !== '{') return codice; }
    riga += c; i++;
    if (/\s/.test(c)) continue;
    parola = /[\w$]/.test(c) ? (/[\w$]/.test(codice[i - 2] || '') ? parola + c : c) : '';
    ultimo = c;
  }
  chiudiRiga();
  return pila.length ? codice : esito;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const destinazione = path.resolve(process.argv[2] || path.join(QUI, 'dist'));
  try {
    const r = costruisci({ destinazione });
    for (const p of r.pagine) console.log(p + ': ' + Math.round(fs.statSync(path.join(destinazione, p)).size / 1024) + ' KB, tutto compreso');
    console.log(r.file.length + ' file in ' + destinazione + '; allo stesso indirizzo, perché nessuna pagina li nomina: ' + (r.altri.join(', ') || 'nessuno'));
  } catch (e) { console.error(e.message); process.exit(1); }
}
