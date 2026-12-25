// Intervento 3 (informativa e link): controlli statici sulla pagina di check-in. Nessuna rete, nessun servizio reale.
//  - link all'informativa del sito presente e coerente (stesso URL) nel modulo, in ogni passaggio e nella pagina di successo;
//  - la casella "ho letto l'informativa" è una presa visione: non si chiama "consenso" e non viene inviata al server;
//  - testi nuovi presenti in tutte le lingue; nessun preconnect verso server di terzi non necessari;
//  - copie in public/ identiche agli originali (build.sh le sovrascrive comunque); nessun file locale mancante.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { COPIA } from './fixtures/lacolumbera/estrai.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const PRIVACY_URL = 'https://la-columbera.vercel.app/privacy.html';

test('informativa: link presente nel modulo, in ogni passaggio e nella pagina di successo (stesso URL)', () => {
  const idx = read('index.html'), ok = read('successo-pagamento.html');
  const links = s => [...s.matchAll(/href="([^"]*privacy[^"]*)"/g)].map(m => m[1]);
  assert.ok(links(idx).length >= 2, 'index.html: link nel passaggio finale e nel piè di pagina');
  assert.ok(links(ok).length >= 1, 'successo-pagamento.html: link mancante');
  for (const u of links(idx).concat(links(ok))) assert.equal(u, PRIVACY_URL);
  // il piè di pagina sta fuori dai passaggi del modulo, quindi è visibile in tutti
  const form = idx.slice(idx.indexOf('<form'), idx.indexOf('</form>'));
  assert.ok(idx.slice(idx.indexOf('</form>')).includes(PRIVACY_URL), 'link fuori dal modulo (visibile in ogni passaggio)');
  assert.ok(form.includes(PRIVACY_URL), 'link accanto alla casella del passaggio finale');
  assert.match(COPIA.file['privacy.html'][0], /^<title>.*(privacy|informativa).*<\/title>$/i, 'privacy.html esiste nel repo LaColumbera');
});

test('presa visione: non è un consenso e non viene inviata né registrata', () => {
  const idx = read('index.html'), js = read('checkin.js');
  assert.ok(!/consent/i.test(idx), 'index.html: niente "consent"');
  assert.ok(idx.includes('id="privacy-presa-visione"') && js.includes("getElementById('privacy-presa-visione')"));
  const i = js.indexOf('async function raccogliDatiPrenotazioneConCompressione'), body = js.slice(i, js.indexOf('\nasync function', i + 10) > 0 ? js.indexOf('\nasync function', i + 10) : i + 8000);
  assert.ok(i > 0 && !/privacy/i.test(body), 'i dati inviati al server non contengono la casella privacy');
});

test('testi: chiavi nuove presenti in it/en/de; informativa breve coerente con il flusso reale', () => {
  const ctx = { window: {}, document: { querySelectorAll: () => [], documentElement: {}, addEventListener() {} }, localStorage: undefined, console };
  vm.createContext(ctx);
  vm.runInContext(read('i18n.js') + '\n;this.__UI = I18N_UI;', ctx);
  const UI = ctx.__UI;
  for (const l of ['it', 'en', 'de']) for (const k of ['stepFinal.infoBreve', 'footer.privacy', 'stepFinal.privacyText', 'guest.subtitle', 'guest.documentoAvvisoIdentita', 'notif.privacyRichiesta', 'notif.privacyAccettata'])
    assert.ok(UI[l] && typeof UI[l][k] === 'string' && UI[l][k].length > 0, l + ': ' + k);
  const it = UI.it;
  assert.ok(!/accett|consenso/i.test(it['notif.privacyAccettata'] + it['notif.privacyRichiesta'] + it['stepFinal.privacyText']), 'nessun "accetto"/"consenso" per una presa visione');
  for (const w of ['Questura', 'imposta di soggiorno', 'Stripe', '24 ore', 'non è un consenso']) assert.ok(it['stepFinal.infoBreve'].includes(w), 'informativa breve: ' + w);
  // 14/11/2026: il PDF di riepilogo non si crea più, nessun servizio esterno (Browserless) lo genera né riceve i dati: l'informativa breve non
  // lo nomina più, in nessuna lingua (e il gestore riceve «un riepilogo dei dati inseriti» nel testo dell'email)
  for (const l of ['it', 'en', 'de']) assert.ok(!/Browserless|PDF|Stati Uniti|United States|USA/.test(UI[l]['stepFinal.infoBreve']), l + ': informativa breve senza PDF né Browserless');
  assert.ok(/riepilogo dei dati inseriti/.test(it['stepFinal.infoBreve']) && /summary of the data entered/.test(UI.en['stepFinal.infoBreve']) && /Zusammenfassung der eingegebenen Daten/.test(UI.de['stepFinal.infoBreve']));
  assert.ok(!/Browserless|PDF/.test(read('index.html').slice(read('index.html').indexOf('privacy-info'), read('index.html').indexOf('privacy-info') + 1200)), 'index.html: testo di riserva dell\'informativa breve senza PDF né Browserless');
  assert.ok(/non sostituisce/i.test(it['guest.documentoAvvisoIdentita']), "l'immagine non sostituisce il controllo del documento originale");
  // imposta di soggiorno (14/11/2026, conferma del titolare): dai 14 anni, al massimo 10 notti, in tutte le lingue (prima: dai 4 anni)
  for (const l of ['it', 'en', 'de']) {
    const nota = UI[l]['summary.totaleNota'];
    assert.ok(/\b14\b/.test(nota) && /\b10\b/.test(nota) && !/\b4 (anni|Jahren)|aged 4\b/.test(nota), l + ': nota dell\'imposta con 14 anni e 10 notti: ' + nota);
  }
  // testo «Verifica dell'identità all'arrivo»: tolto su richiesta del titolare (14/11/2026), non compariva mai nel modulo
  for (const l of ['it', 'en', 'de']) assert.deepEqual(Object.keys(UI[l]).filter(k => /^stepFinal\.identita/.test(k)), [], l + ': nessun testo sulla verifica dell\'identità all\'arrivo');
  assert.ok(!/identita/.test(read('index.html')), 'index.html: nessun riferimento a quel testo');
});

test('nessun preconnect verso Stripe: Stripe.js si carica solo quando l\'ospite sceglie di pagare (pagamento nella pagina)', () => {
  const idx = read('index.html');
  assert.ok(!/rel="(preconnect|dns-prefetch)"[^>]*stripe/i.test(idx));
  assert.ok(!/<script[^>]+stripe/i.test(idx));
});

test('copie in public/ identiche e nessun file locale mancante', () => {
  for (const f of ['index.html', 'checkin.css', 'checkin.js', 'i18n.js', 'successo-pagamento.html', 'fonts.css']) assert.equal(read('public/' + f), read(f), 'public/' + f);
  for (const f of ['index.html', 'successo-pagamento.html']) for (const m of read(f).matchAll(/(?:href|src)="([^"]+)"/g)) {
    const u = m[1]; if (/^(https?:|mailto:|tel:|#|data:)/.test(u)) continue;
    const p = u.split('?')[0].split('#')[0]; if (!p) continue;
    assert.ok(fs.existsSync(path.join(ROOT, p)) || fs.existsSync(path.join(ROOT, 'public', p)), f + ': ' + u);
  }
});

test('caratteri serviti dal sito: nessuna richiesta a Google Fonts, file presenti (radice e public) con le licenze', () => {
  for (const f of ['index.html', 'successo-pagamento.html', 'checkin.css', 'fonts.css']) assert.ok(!/googleapis|gstatic|fonts\.google/.test(read(f)), f + ': riferimento a Google Fonts');
  const css = read('fonts.css');
  const file = [...css.matchAll(/url\((fonts\/[^)]+)\)/g)].map(m => m[1]);
  assert.ok(file.length >= 6, 'file dei caratteri dichiarati');
  for (const u of file) for (const base of ['', 'public/']) assert.ok(fs.existsSync(path.join(ROOT, base + u)), base + u + ' mancante');
  for (const l of ['OFL-Fraunces.txt', 'OFL-Manrope.txt', 'OFL-PinyonScript.txt']) assert.ok(fs.existsSync(path.join(ROOT, 'fonts', l)) && fs.existsSync(path.join(ROOT, 'public', 'fonts', l)), 'licenza ' + l);
  assert.ok(/fonts\.css/.test(read('index.html')) && /fonts\.css/.test(read('successo-pagamento.html')));
  assert.ok(!/'Inter'/.test(read('checkin.css') + read('successo-pagamento.html')), 'Inter non è più disponibile: si usa Manrope');
});

test('selettore della lingua: bandiere disegnate (non emoji, che su Windows diventano lettere), nome della lingua, tasti grandi, stato premuto', () => {
  const nodi = [], sel = { dataset: {}, appendChild: n => nodi.push(n) };
  const el = () => { const a = {}; return { attrs: a, setAttribute: (k, v) => { a[k] = String(v); }, getAttribute: k => a[k], addEventListener() {}, classList: { toggle() {} } }; };
  const ctx = { window: {}, document: { getElementById: id => id === 'language-selector' ? sel : null, createElement: el, querySelectorAll: () => [], querySelector: () => null, documentElement: { setAttribute() {} }, addEventListener() {} }, localStorage: undefined, console };
  vm.createContext(ctx);
  vm.runInContext(read('i18n.js') + '\n;inizializzaSelettoreLingua(); this.__ok = true;', ctx);
  assert.equal(nodi.length, 3);
  const attesi = { it: ['Italiano', 'IT'], en: ['English', 'EN'], de: ['Deutsch', 'DE'] };
  for (const b of nodi) {
    const [nome, codice] = attesi[b.attrs['data-lang']];
    assert.equal(b.className, 'lang-flag'); assert.equal(b.type, 'button'); assert.equal(b.attrs['aria-label'], nome, 'nome nella sua lingua');
    assert.match(b.innerHTML, /^<svg class="lang-bandiera"[^>]*aria-hidden="true"/, 'bandiera SVG');
    assert.ok(b.innerHTML.includes('<span class="lang-nome" aria-hidden="true">' + nome + '</span>') && b.innerHTML.includes('<span class="lang-codice" aria-hidden="true">' + codice + '</span>'), b.attrs['data-lang']);
    assert.ok(!/[\u{1F1E6}-\u{1F1FF}]/u.test(b.innerHTML + (b.textContent || '')), 'niente emoji di bandiera');
  }
  assert.ok(!/[\u{1F1E6}-\u{1F1FF}]/u.test(read('i18n.js')), 'nessuna emoji di bandiera in i18n.js');
  assert.match(read('i18n.js'), /btn\.setAttribute\('aria-pressed'/, 'il tasto della lingua scelta risulta premuto');
  for (const [f, css] of [['checkin.css', read('checkin.css')], ['successo-pagamento.html', read('successo-pagamento.html')]]) {
    assert.ok(/\.lang-flag\s*\{[^}]*min-height:\s*42px/.test(css), f + ': tasti alti almeno 42px');
    assert.ok(/@media \(max-width: 400px\)\s*\{[^}]*\.lang-flag[^}]*\}\s*\.lang-nome \{ display: none; \}\s*\.lang-codice \{ display: inline; \}/.test(css.replace(/\s+/g, ' ')), f + ': sigla al posto del nome solo sui telefoni stretti');
  }
});
