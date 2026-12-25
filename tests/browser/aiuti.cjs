// tests/browser/aiuti.cjs — strumenti comuni alle prove del modulo nel browser (modulo.browser.cjs, percorso.browser.cjs): apertura del
// sito di prova con le risposte finte del server, e i passi che un ospite fa in ogni prova.
const path = require('path');
const { chromium } = require('playwright');
const { avvia, nomeApi } = require('./server-prova.cjs');

const DOC = path.join(__dirname, 'documenti-sintetici');
const IPHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };
const domani = () => new Date(Date.now() + 86400e3).toISOString().slice(0, 10);
let aperto = null;
const browser = () => aperto;
const avviaBrowser = async opzioni => { aperto = await chromium.launch(opzioni); };
const chiudiBrowser = async () => { if (aperto) await aperto.close(); };

// Apre una pagina del sito di prova. opzioni:
//  pagina    indirizzo dopo la radice (per esempio 'successo-pagamento.html?session_id=…')
//  lingua    lingua già scelta (memoria locale del browser)
//  contesto  opzioni del contesto di Playwright (telefono, fuso orario…)
//  api       (nome, corpo, indirizzo) → risposta finta di un'API; { __status, __body } per uno stato diverso da 200; undefined = quella di server-prova
//  dominio   nome finto da cui servire il sito: da «localhost» il modulo salta il pagamento (modalità di prova di checkin.js)
//  stripe    testo di uno Stripe.js finto servito al posto di https://js.stripe.com
//  prepara   (contesto, server di prova) → altre regole di rete, prima di aprire la pagina
//  indirizzo indirizzo intero da aprire al posto di radice + pagina (per esempio un vecchio link)
async function apri(o = {}) {
  const srv = await avvia({ scansione: o.scansione || 'spenta' });
  const context = await aperto.newContext(Object.assign({ viewport: { width: 1280, height: 900 } }, o.contesto || {}));
  if (o.lingua) await context.addInitScript(l => { try { localStorage.setItem('columbera_lingua', l); } catch (e) { /* memoria bloccata */ } }, o.lingua);
  if (o.initScript) await context.addInitScript(o.initScript);
  const page = await context.newPage();
  const rete = [], console_ = [], errori = [];
  context.on('request', r => rete.push({ metodo: r.method(), url: r.url(), corpo: r.postData() || '' }));
  page.on('console', m => console_.push(m.text()));
  page.on('pageerror', e => errori.push(e.message));
  let radice = srv.url;
  if (o.dominio) {
    radice = 'https://' + o.dominio + '/';
    await context.route(radice + '**', async route => {
      const u = new URL(route.request().url());
      try { await route.fulfill({ response: await route.fetch({ url: srv.url + u.pathname.slice(1) + u.search }) }); } catch (e) { await route.abort(); }
    });
  }
  // dopo la regola del nome finto: in Playwright vale l'ultima registrata. La pagina chiama sempre il proprio server
  await context.route(u => nomeApi(u.href) !== '', async route => {
    const url = route.request().url(), nome = nomeApi(url);
    const corpo = route.request().postData() ? JSON.parse(route.request().postData()) : {};
    let r = o.api ? await o.api(nome, corpo, url) : undefined;
    if (r === undefined) r = await srv.api(nome, corpo);
    await route.fulfill({ status: r.__status || 200, contentType: 'application/json', body: JSON.stringify(r.__body !== undefined ? r.__body : r) });
  });
  if (o.stripe) await context.route('https://js.stripe.com/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: o.stripe }));
  if (o.prepara) await o.prepara(context, srv);
  await page.goto(o.indirizzo || radice + (o.pagina || ''));
  return { srv, context, page, rete, console: console_, errori, chiudi: async () => { await context.close(); await srv.chiudi(); } };
}

const notifica = page => page.evaluate(() => { const n = document.querySelector('.notification'); return n ? n.textContent : ''; });
const passoAttivo = page => page.evaluate(() => { const s = document.querySelector('.step.active'); return s ? s.id : null; });
const tocca = (page, selettore, telefono) => (telefono ? page.tap(selettore) : page.click(selettore));

// Dati di un ospite scritti nei campi veri del modulo (come dopo una scelta dall'elenco)
async function compila(page, n, dati = {}) {
  const v = Object.assign({ cognome: 'Esempio', nome: 'Mario', genere: 'M', nascita: '1980-05-10', cittadinanza: 'Germania', luogo: 'Germania' }, dati);
  await page.evaluate(({ n, v }) => {
    const metti = (sel, val) => { const el = document.querySelector(sel); el.value = val; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    metti(`[name="ospite${n}_cognome"]`, v.cognome); metti(`[name="ospite${n}_nome"]`, v.nome);
    metti(`select[name="ospite${n}_genere"]`, v.genere); metti(`input[name="ospite${n}_nascita"]`, v.nascita);
    metti(`select[name="ospite${n}_cittadinanza"]`, v.cittadinanza); metti(`select[name="ospite${n}_luogo_nascita"]`, v.luogo);
    if (n === 1) { metti('select[name="ospite1_tipo_documento"]', 'PASSAPORTO ORDINARIO'); metti('input[name="ospite1_numero_documento"]', 'C01X00T47'); metti('select[name="ospite1_luogo_rilascio"]', 'Germania'); }
  }, { n, v });
  if (n === 1 && !dati.senzaFile) await page.setInputFiles('#ospite1_documento_fronte', path.join(DOC, 'passaporto-de.jpg'));
}

// Primo passo senza numero di prenotazione, poi i dati del soggiorno scritti a mano
async function soggiornoAMano(page, { ospiti = 1, notti = 2, data = domani() } = {}) {
  if (await passoAttivo(page) === 'step-0') { await page.click('.no-booking-link'); await page.waitForSelector('#step-1.active'); }
  await page.evaluate(d => { const i = document.getElementById('data-checkin'); i.value = d; i.dispatchEvent(new Event('change', { bubbles: true })); }, data);
  if (!(await page.isChecked('.apartment-checkbox[value*="Torre"]'))) await page.click('.apartment-chip:has(input[value*="Torre"])');
  await page.selectOption('#numero-ospiti', String(ospiti));
  await page.fill('#numero-notti', String(notti));
  if (ospiti > 1) await page.selectOption('#tipo-gruppo', 'famiglia');
}
const avanti = async (page, da, a) => { await page.click(`#${da} .btn-primary`); await page.waitForSelector(`#${a}.active`); };

// Prenotazione di prova verificata (PROVA1: Torre, 3 ospiti, 2 notti, arrivo domani) fino al passo dei dati del soggiorno
async function verifica(page, numero = 'PROVA1') {
  await page.fill('#numero-prenotazione', numero);
  await page.click('#step-0 .btn-primary');
  await page.waitForSelector('#step-1.active');
  await page.waitForFunction(() => /✓/.test(document.querySelector('#step-1 .step-subtitle').textContent));
}

const STRIPE_FINTO = `window.Stripe = function () { return { initCheckoutElementsSdk: function () { return {
  createPaymentElement: function () { return { on: function (e, f) { setTimeout(f, 20); }, mount: function () {}, destroy: function () {} }; },
  loadActions: function () { return Promise.resolve({ type: 'success', actions: { getSession: function () { return {}; }, updateEmail: function () { return Promise.resolve({ type: 'success' }); },
    confirm: function () { return Promise.resolve({ type: 'error', error: { message: 'prova' } }); } } }); } }; } }; };`;

module.exports = { DOC, IPHONE, STRIPE_FINTO, domani, browser, avviaBrowser, chiudiBrowser, apri, notifica, passoAttivo, tocca, compila, soggiornoAMano, avanti, verifica };
