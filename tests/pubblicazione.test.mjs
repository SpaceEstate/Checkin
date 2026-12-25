// tests/pubblicazione.test.mjs — la copia del sito che Vercel pubblica (build.mjs: da public/ a dist/).
// Dal 15 al 24/09/2026 i18n.js c'era su GitHub e mancava su Vercel, perché la copia nasceva da un elenco scritto a mano (build.sh) e da
// file doppi. Qui si prova che la fonte è una sola, che alla copia non manca niente e che, se manca un file usato, non si pubblica.
import './setup-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { costruisci, snellisci } from '../build.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'checkin-sito-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const elenco = dir => { const r = []; (function giro(d) { for (const x of fs.readdirSync(path.join(dir, d), { withFileTypes: true })) if (x.isDirectory()) giro(d + x.name + '/'); else r.push(d + x.name); })(''); return r.sort(); };
const costruisciIn = (nome, opzioni) => { const d = path.join(tmp, nome); return Object.assign(costruisci(Object.assign({ destinazione: d }, opzioni)), { cartella: d, leggi: f => fs.readFileSync(path.join(d, f), 'utf8') }); };
const SCRIPT_MODULO = ['i18n.js', 'checkin.js', 'campi-elenco.js', 'fotocamera.js'];

test('una sola fonte: i file del sito stanno solo in public/; alla radice ci sono le pagine di rimando per i vecchi link', () => {
  for (const f of elenco(PUBLIC)) if (!['index.html', 'successo-pagamento.html'].includes(f)) assert.ok(!fs.existsSync(path.join(ROOT, f)), f + ' è anche alla radice: due copie');
  assert.equal(read('successo-pagamento.html'), read('index.html'));
  assert.equal(read('404.html'), read('index.html'));
  assert.ok(!fs.existsSync(path.join(ROOT, 'build.sh')), 'niente più elenco a mano');
  const v = JSON.parse(read('vercel.json'));
  assert.equal(v.buildCommand, 'node build.mjs');
  assert.equal(v.outputDirectory, 'dist');
  assert.ok(read('.gitignore').split('\n').includes('/dist/'), 'la copia costruita non entra nel repository');
});

test('pagine di rimando (vecchi link spaceestate.github.io/Checkin/…): portano a Vercel con tutto ciò che segue «?» e «#»', () => {
  const [, codice] = /<script>([\s\S]*?)<\/script>/.exec(read('index.html'));
  const apri = u => { const l = new URL(u); let a = null; vm.runInNewContext(codice, { location: { pathname: l.pathname, search: l.search, hash: l.hash, replace(x) { a = x; } } }); return a; };
  const G = 'https://spaceestate.github.io/Checkin/', V = 'https://checkin-six-coral.vercel.app/';
  for (const [da, a] of [['', ''], ['index.html', ''], ['index.html#k=BK2611050001&lang=de', '#k=BK2611050001&lang=de'], ['?canceled=true', '?canceled=true'],
    ['successo-pagamento.html?session_id=cs_live_a1B2&temp_session=x%2By&lang=en', 'successo-pagamento.html?session_id=cs_live_a1B2&temp_session=x%2By&lang=en'],
    ['successo-pagamento?session_id=1#x', 'successo-pagamento.html?session_id=1#x'], ['pagina-che-non-esiste?a=1', '?a=1']]) assert.equal(apri(G + da), V + a, da);
});

test('copia completa: ogni file nominato dalle pagine, dagli stili e dai moduli è nella copia; librerie e licenze comprese', () => {
  const r = costruisciIn('completa'), ci = new Set(r.file);
  assert.deepEqual(elenco(r.cartella), r.file, 'i file scritti sono quelli dichiarati');
  // cercati qui in modo indipendente da build.mjs: ogni attributo, ogni url(…) e ogni indirizzo versionato delle pagine
  let visti = 0;
  for (const p of ['index.html', 'successo-pagamento.html']) {
    const html = r.leggi(p);
    for (const m of html.matchAll(/(?:href|src)="([^"]+)"|url\(["']?([^"'()\s]+)["']?\)|["'`](?:\.\/)?(v\/[^"'`]+)["'`]/g)) {
      const u = m[1] || m[2] || m[3]; if (/^(https?:|data:|mailto:|tel:|#)/.test(u) || u.includes('${')) continue;
      assert.ok(ci.has(u.split(/[?#]/)[0].replace(/^\.\//, '')), p + ': manca ' + u); visti++;
    }
    assert.ok(!/<link[^>]+stylesheet|<script[^>]+src=/.test(html), p + ': stili e script stanno dentro la pagina');
    assert.ok(!/\?v=/.test(html), p + ': nessuna versione scritta a mano');
  }
  assert.ok(visti >= 20, 'riferimenti controllati: ' + visti);
  // gli script del modulo ci sono tutti, interi e nell'ordine di prima
  const html = r.leggi('index.html'), pos = SCRIPT_MODULO.map(f => html.indexOf(snellisci(read('public/' + f), 'js').slice(0, 300)));
  assert.ok(pos.every((p, i) => p > 0 && (i === 0 || p > pos[i - 1])), 'ordine degli script: ' + pos);
  assert.ok(html.includes('const I18N_UI') && r.leggi('successo-pagamento.html').includes('const I18N_UI'), 'i testi delle tre lingue (il file che mancava su Vercel)');
  // moduli della scansione: ogni import e la cartella delle librerie portano a file che ci sono
  const mod = r.file.filter(f => /\/scansione\/[^/]+\.js$/.test(f));
  assert.equal(mod.length, 3);
  for (const f of mod) for (const m of r.leggi(f).matchAll(/from '(\.[^']+)'|new URL\('(\.[^']+)', import\.meta\.url\)/g)) {
    const a = path.posix.join(path.posix.dirname(f), m[1] || m[2]);
    assert.ok(ci.has(a) || (a.endsWith('/') && r.file.some(x => x.startsWith(a))), f + ' → ' + a);
    if (m[2]) for (const n of [...r.leggi(f).matchAll(/new URL\((?:\w+\(\) \? )?'([^'.][^']*)'(?: : '([^']+)')?, VENDOR\)/g)].flatMap(x => [x[1], x[2]].filter(Boolean)))
      assert.ok(ci.has(a + n) || r.file.some(x => x.startsWith(a + n.replace(/\/?$/, '/'))), 'libreria ' + n);
  }
  const vendor = r.file.find(f => f.endsWith('/scansione/vendor/tesseract/tesseract.min.js')).replace(/tesseract\/tesseract\.min\.js$/, '');
  for (const riga of read('public/scansione/vendor/impronte.sha256').trim().split('\n')) {
    const [h, f] = riga.split(/\s+/);
    assert.equal(createHash('sha256').update(fs.readFileSync(path.join(r.cartella, vendor, f))).digest('hex'), h, f);
  }
  for (const l of ['fonts/OFL-Fraunces.txt', 'fonts/OFL-Manrope.txt', 'fonts/OFL-PinyonScript.txt', 'elenchi/LICENZA-codice-fiscale-it.txt']) assert.ok(r.file.some(f => f.endsWith('/' + l)), 'licenza ' + l);
  // chiesti dai browser da soli, e foto della cassetta: allo stesso indirizzo di prima; i file di lavoro non si pubblicano
  for (const f of ['favicon.ico', 'apple-touch-icon.png', 'images/cassetta/1_ingresso_proprieta.jpg', 'images/cassetta/2_cassetta_sicurezza.jpg', 'images/cassetta/3_ubicazione_cassetta.jpg']) assert.ok(ci.has(f), f);
  assert.ok(!r.file.some(f => /\.cjs$|package\.json$|LEGGIMI|\.sha256$/.test(f)));
});

test('se manca un file usato dal sito la costruzione si ferma e lo nomina: Vercel non pubblica e resta la versione di prima', () => {
  const copia = path.join(tmp, 'fonte'); fs.cpSync(PUBLIC, copia, { recursive: true });
  const { altri } = costruisciIn('intera', { sorgente: copia });
  const usati = elenco(copia).filter(f => !altri.includes(f) && !/LICEN[SZ]|OFL-|LEGGIMI|\.cjs$|package\.json$/i.test(f)).concat(['scansione/vendor/tesseract/LICENSE.md']);
  for (const f of ['i18n.js', 'checkin.js', 'checkin.css', 'fonts.css', 'campi-elenco.js', 'fotocamera.js', 'successo-pagamento.html', 'elenchi/comuni.js', 'img/brand/logo.png', 'scansione/immagine.js', 'scansione/vendor/mrz/mrz.js']) assert.ok(usati.includes(f), f + ' risulta usato');
  for (const f of usati) {
    fs.renameSync(path.join(copia, f), path.join(tmp, 'tolto'));
    assert.throws(() => costruisci({ sorgente: copia, destinazione: path.join(tmp, 'mancante') }), e => e.message.startsWith('Sito non pubblicabile: ') && e.message.includes(path.basename(f)), 'senza ' + f);
    fs.renameSync(path.join(tmp, 'tolto'), path.join(copia, f));
  }
  assert.ok(!fs.existsSync(path.join(tmp, 'mancante')), 'nessuna copia a metà');
  // una libreria cambiata per sbaglio, uno script che chiuderebbe la pagina a metà, un file nominato male
  const prova = (f, cambia, attesa) => { const p = path.join(copia, f), prima = fs.readFileSync(p); fs.writeFileSync(p, cambia(prima)); assert.throws(() => costruisci({ sorgente: copia, destinazione: path.join(tmp, 'mancante') }), attesa); fs.writeFileSync(p, prima); };
  prova('scansione/vendor/mrz/mrz.js', b => b + '\n', /mrz\.js non è la libreria registrata/);
  prova('campi-elenco.js', b => b + "\nconst x = '</script>';\n", /campi-elenco\.js: «<\/script» dentro il codice/);
  prova('checkin.css', b => b + '\n.x { background: url(img/brand/logo-nuovo.png); }\n', /logo-nuovo\.png», nominato in checkin\.css, non c'è/);
  prova('checkin.js', b => b + "\nimport('./scansione/altro.js');\n", /altro\.js», nominato in checkin\.js, non c'è/);
  costruisci({ sorgente: copia, destinazione: path.join(tmp, 'mancante') });      // rimessi a posto, si costruisce di nuovo
});

test('indirizzi con l\'impronta: cambiano solo se cambia il contenuto, e le librerie da 14 MB restano dove sono quando si ritoccano i moduli', () => {
  const a = costruisciIn('v1'), b = costruisciIn('v2');
  assert.deepEqual(b.file, a.file, 'due costruzioni della stessa fonte danno la stessa copia');
  for (const f of a.file) assert.ok(fs.readFileSync(path.join(a.cartella, f)).equals(fs.readFileSync(path.join(b.cartella, f))), f);
  const modulo = costruisciIn('v3', { trasforma: (f, t) => (f === 'scansione/immagine.js' ? t + '\nexport const PROVA = 1;\n' : t) });
  const di = (r, fine) => r.file.find(f => f.endsWith(fine));
  assert.notEqual(di(modulo, '/scansione/immagine.js'), di(a, '/scansione/immagine.js'), 'modulo cambiato = indirizzo nuovo');
  assert.equal(path.posix.dirname(di(modulo, '/scansione/immagine.js')), path.posix.dirname(di(modulo, '/scansione/scansione-documento.js')), 'i moduli viaggiano insieme');
  for (const f of ['/vendor/tesseract/worker.min.js', '/elenchi/comuni.js', '/img/brand/logo.png', '/fonts/manrope-latin-wght-normal.woff2']) assert.equal(di(modulo, f), di(a, f), f);
  assert.ok(modulo.leggi('index.html').includes(di(modulo, '/scansione/scansione-documento.js')), 'la pagina nomina il modulo nuovo');
});

test('cache (vercel.json): i file con l\'impronta valgono un anno senza ricontrolli, le pagine si ricontrollano a ogni apertura', () => {
  const { headers } = JSON.parse(read('vercel.json'));
  assert.equal(headers.length, 1, 'nessun\'altra regola: per le pagine vale quella di Vercel, «max-age=0, must-revalidate»');
  assert.equal(headers[0].source, '/v/(.*)');
  assert.deepEqual(headers[0].headers, [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }, { key: 'Access-Control-Allow-Origin', value: '*' }]);      // «*»: i caratteri servono anche nel riquadro di Stripe
});

test('codice alleggerito (via commenti e rientri): stesso programma, pezzo per pezzo, secondo un analizzatore vero; stringhe e modelli intatti', () => {
  const acorn = createRequire(path.join(ROOT, 'api', 'package.json'))('acorn');
  const pezzi = (c, modulo) => [...acorn.tokenizer(c, { ecmaVersion: 'latest', sourceType: modulo ? 'module' : 'script' })].map(t => t.type.label + ' ' + (t.type.label === 'regexp' ? t.value.pattern + '/' + t.value.flags : c.slice(t.start, t.end)));
  const casi = [...SCRIPT_MODULO, 'elenchi/comuni.js', 'scansione/scansione-documento.js', 'scansione/lettura-documento.js', 'scansione/immagine.js'].map(f => [f, read('public/' + f)]);
  for (const m of read('public/successo-pagamento.html').matchAll(/<script>([\s\S]*?)<\/script>/g)) casi.push(['successo-pagamento.html', m[1]]);
  for (const [f, codice] of casi) {
    const corto = snellisci(codice, 'js'), modulo = f.startsWith('scansione/');
    assert.deepEqual(pezzi(corto, modulo), pezzi(codice, modulo), f);
    if (f !== 'elenchi/comuni.js') assert.ok(corto.length < codice.length * 0.95, f + ': alleggerito');
  }
  // casi difficili, uno per riga; il risultato si confronta anche eseguendolo
  for (const c of ['const a = 6 / 2 / 1; // tre\na', "const r = /[/'\"`]\\//g.test('a/b'); // non è un commento\nr", 'const u = "http://x/*y*/"; /* via */ u', '`riga //uno\n   /* due */ ${ 1 /* tre */ + `${2}` // quattro\n } fine`',
    'let i = 4; const x = (i + 2) / 3; /* a\n b */ x', 'if (true) /x/.test("x")\n// fine', 'const f = () => {\n  return /* no */ `a\n    b`;\n};\nf()', "'it\\'s // ok'", 'const o = { a: 1 }\n/* a */ // b\no.a'])
    assert.deepEqual(vm.runInNewContext(snellisci(c, 'js')), vm.runInNewContext(c), c);
  // al minimo dubbio il testo resta com'è
  for (const c of ['{ } /a"b/.test("x") // y', '`mai chiuso // x', '/* mai chiuso', '"a capo\n" // x']) assert.equal(snellisci(c, 'js'), c);
  assert.equal(snellisci('/* a */\n.x {\n  content: "/* b */";\n\n  color: red; /* c */\n}\n', 'css'), '.x {\ncontent: "/* b */";\ncolor: red;\n}\n');
});

test('build.mjs cancella solo una copia fatta da lui: mai una cartella con altro dentro, mai public/', () => {
  const altro = path.join(tmp, 'altro'); fs.mkdirSync(altro); fs.writeFileSync(path.join(altro, 'appunti.txt'), 'x');
  assert.throws(() => costruisci({ destinazione: altro }), /contiene altro: non la cancello/);
  assert.ok(fs.existsSync(path.join(altro, 'appunti.txt')));
  for (const d of [ROOT, PUBLIC, path.join(PUBLIC, 'dist')]) assert.throws(() => costruisci({ destinazione: d }), /non può contenere public/);
  assert.ok(fs.existsSync(path.join(PUBLIC, 'index.html')));
});
