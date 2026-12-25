// tests/browser/server-prova.cjs — server LOCALE di prova del check-in: serve il sito come lo pubblica Vercel (la copia costruita da
// build.mjs, con le regole di cache di vercel.json) e risponde al posto delle API del check-in (checkin-six-coral.vercel.app/api).
// Nessuna rete, nessun Stripe, nessun database, nessuna email: i «salvataggi» restano in memoria per la durata della prova e si
// possono vedere in /prova/registro.
//
// Usato da tests/browser/scansione.browser.cjs (prove automatiche) e, a mano, per provare il flusso da ospite:
//   node tests/browser/server-prova.cjs [porta] [spenta|prova|attiva]
// poi aprire http://localhost:<porta>/  (prenotazione di prova: PROVA1).
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHash } = require('crypto');

const ROOT = path.join(__dirname, '..', '..');
const API = 'https://checkin-six-coral.vercel.app/api/';
const TIPI = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.wasm': 'application/wasm', '.gz': 'application/gzip', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml' };

const domani = () => new Date(Date.now() + 86400e3).toISOString().slice(0, 10);

// Copie del sito costruite per le prove, in una cartella temporanea che sparisce alla fine del programma.
const COPIE = fs.mkdtempSync(path.join(os.tmpdir(), 'checkin-prova-'));
process.on('exit', () => fs.rmSync(COPIE, { recursive: true, force: true }));
let copie = 0;
const pronte = new Map();
// Costruisce il sito con build.mjs. scansione: valore del flag SCANSIONE_DOCUMENTI; trasforma(file, testo): modifica un file della
// fonte (per simulare una versione nuova). Restituisce la cartella.
async function costruisciSito({ scansione = 'attiva', trasforma } = {}) {
  if (!trasforma && pronte.has(scansione)) return pronte.get(scansione);
  const { costruisci } = await import(path.join(ROOT, 'build.mjs')), destinazione = path.join(COPIE, String(++copie));
  costruisci({ destinazione, trasforma: (f, testo) => {
    const t = f === 'checkin.js' ? testo.replace(/const SCANSIONE_DOCUMENTI = '[a-z]+';/, "const SCANSIONE_DOCUMENTI = '" + scansione + "';") : testo;
    return trasforma ? trasforma(f, t) : t;
  } });
  if (!trasforma) pronte.set(scansione, destinazione);
  return destinazione;
}

// Intestazioni di Vercel per un file del sito: quelle di vercel.json e, se non dicono altro, «ricontrolla sempre».
const REGOLE = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')).headers.map(h => [new RegExp('^' + h.source + '$'), h.headers]);
function intestazioni(percorso) {
  const h = { 'Cache-Control': 'public, max-age=0, must-revalidate' };
  for (const [re, elenco] of REGOLE) if (re.test(percorso)) for (const x of elenco) h[x.key] = x.value;
  return h;
}

// Risposte finte delle API (le stesse per le prove automatiche e per la prova a mano).
function creaApi(stato) {
  return async function api(nome, corpo) {
    stato.richiesteApi.push({ nome, byte: JSON.stringify(corpo || {}).length });
    if (nome === 'verifica-prenotazione') {
      const numero = String((corpo && corpo.numeroPrenotazione) || '').trim().toUpperCase();
      if (numero !== 'PROVA1') return { found: false };
      return { found: true, dati: { numeroPrenotazione: 'PROVA1', dataCheckin: domani(), appartamento: 'La Columbera - Torre, Appartamento con 2 camere da letto', numeroOspiti: 3, numeroNotti: 2 } };
    }
    if (nome === 'verifica-dati-alloggiati') return { disponibile: true, ok: true, problemi: [] };
    if (nome === 'salva-dati-temporanei') {
      // stessa minimizzazione del server vero: si vede esattamente cosa verrebbe conservato
      const { minimizzaDatiCheckin } = await import(path.join(ROOT, 'api', '_validazione-checkin.js'));
      const m = minimizzaDatiCheckin(corpo && corpo.datiPrenotazione);
      stato.salvataggi.push({ ricevuto: corpo, minimizzato: m });
      return m.ok ? { success: true, expiresAt: new Date(Date.now() + 7200e3).toISOString() } : { success: false, error: m.errore };
    }
    if (nome === 'crea-pagamento-stripe') return { checkoutUrl: '/prova/pagamento-finto' };   // relativo: vale anche aperto da un altro dispositivo
    if (nome === 'get-session') return { success: false };
    return { error: 'non previsto nella prova' };
  };
}

// Nella prova a mano il sito chiama le API vere: questo frammento, aggiunto SOLO dal server di prova, le devia sulle risposte finte.
const DEVIATORE = `<script>(function(){var f=window.fetch;window.fetch=function(u,o){if(typeof u==='string'&&u.indexOf(${JSON.stringify(API)})===0){u='/prova/api/'+u.slice(${API.length}).split('?')[0];}return f.call(this,u,o);};})();</script>`;

function paginaFinta(stato) {
  const ultimo = stato.salvataggi[stato.salvataggi.length - 1];
  const dati = ultimo && ultimo.minimizzato && ultimo.minimizzato.dati;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ospiti = dati ? dati.ospiti.map(o => `<tr><td>${o.numero}</td><td>${esc(o.cognome)}</td><td>${esc(o.nome)}</td><td>${esc(o.genere)}</td><td>${esc(o.nascita)}</td><td>${esc(o.cittadinanza)}</td><td>${esc(o.luogoNascita)}${o.comune ? ' · ' + esc(o.comune) + ' (' + esc(o.provincia) + ')' : ''}</td><td>${o.numero === 1 ? esc(o.tipoDocumento) + ' · ' + esc(o.numeroDocumento) + ' · ' + esc(o.luogoRilascio) : '—'}</td></tr>`).join('') : '';
  const documenti = dati ? dati.documenti.map(d => `<li>${esc(d.lato)}: ${esc(d.mime)}, ${Math.round(d.base64.length * 0.75 / 1024)} KB</li>`).join('') : '';
  const totaleImmagini = ultimo ? (JSON.stringify(ultimo.ricevuto).match(/data:image\//g) || []).length : 0;
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Prova: pagamento simulato</title>
  <style>body{font-family:system-ui,sans-serif;margin:16px;color:#1e1917;background:#faf5ec}table{border-collapse:collapse;width:100%;font-size:14px}td,th{border:1px solid #dccfb6;padding:6px;text-align:left}h1{font-size:20px}.ok{color:#2e7d4f;font-weight:700}</style></head><body>
  <h1>Prova del check-in: pagamento simulato (nessun addebito, nessun dato inviato)</h1>
  ${dati ? `<p>Dati che il server vero conserverebbe dopo la minimizzazione:</p><table><tr><th>#</th><th>Cognome</th><th>Nome</th><th>Sesso</th><th>Nascita</th><th>Cittadinanza</th><th>Nascita (Stato/comune)</th><th>Documento (solo responsabile)</th></tr>${ospiti}</table>
  <p>Immagini nel salvataggio: <b>${totaleImmagini}</b> (solo il documento del responsabile)</p><ul>${documenti}</ul>
  <p class="ok">Le foto degli altri ospiti non sono state inviate: il salvataggio contiene solo le immagini caricate nei riquadri del responsabile.</p>`
    : '<p>Nessun salvataggio ricevuto.</p>'}
  <p><a href="/">Ricomincia</a></p></body></html>`;
}

async function avvia(opzioni) {
  const o = Object.assign({ porta: 0, scansione: 'attiva', inietta: false, trasforma: undefined }, opzioni || {});
  const stato = { richiesteApi: [], salvataggi: [], file: [], mancanti: [], base: '' };
  let sito = await costruisciSito(o);
  const api = creaApi(stato);
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/prova/api/')) {
        if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
        let corpo = '';
        for await (const c of req) corpo += c;
        const r = await api(url.pathname.slice('/prova/api/'.length), corpo ? JSON.parse(corpo) : {});
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(r));
      }
      if (url.pathname === '/prova/pagamento-finto') { res.writeHead(200, { 'Content-Type': TIPI['.html'] }); return res.end(paginaFinta(stato)); }
      if (url.pathname === '/prova/registro') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ richiesteApi: stato.richiesteApi, salvataggi: stato.salvataggi.map(s => s.minimizzato) }, null, 1));
      }
      let rel = decodeURIComponent(url.pathname);
      if (rel.endsWith('/')) rel += 'index.html';
      const file = path.normalize(path.join(sito, rel)), ext = path.extname(file).toLowerCase(), testate = intestazioni(url.pathname);
      if (!file.startsWith(sito + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        stato.mancanti.push(rel);
        res.writeHead(404, testate); return res.end();      // come Vercel: le regole di cache valgono anche per i file che non ci sono
      }
      stato.file.push(rel);
      let corpo = fs.readFileSync(file);
      if (o.inietta && ext === '.html') corpo = Buffer.from(corpo.toString('utf8').replace('<head>', '<head>' + DEVIATORE));
      const etag = '"' + createHash('sha1').update(corpo).digest('hex') + '"';
      Object.assign(testate, { 'Content-Type': TIPI[ext] || 'application/octet-stream', ETag: etag });
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, testate); return res.end(); }
      res.writeHead(200, testate);
      res.end(corpo);
    } catch (e) {
      res.writeHead(500); res.end();
    }
  });
  await new Promise(ok => server.listen(o.porta, '127.0.0.1', ok));
  stato.base = 'http://127.0.0.1:' + server.address().port + '/';
  // pubblica(opzioni): mette in rete una versione nuova, tutta insieme come fa Vercel
  return { url: stato.base, stato, api, pubblica: async nuova => { sito = await costruisciSito(Object.assign({ scansione: o.scansione }, nuova)); }, chiudi: () => new Promise(ok => server.close(ok)) };
}

module.exports = { avvia, API, costruisciSito };

if (require.main === module) {
  const porta = parseInt(process.argv[2], 10) || 8765, scansione = process.argv[3] || 'prova';
  avvia({ porta, scansione, inietta: true }).then(s => {
    process.stdout.write('Check-in di prova su ' + s.url + (scansione === 'prova' ? '#scansione=prova' : '') + ' (scansione: ' + scansione + ', prenotazione di prova PROVA1)\n');
  });
}
