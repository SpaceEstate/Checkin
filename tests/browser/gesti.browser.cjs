// tests/browser/gesti.browser.cjs — il modulo del check-in usato come lo usa un ospite vero: tasto e gesto «indietro», tocchi ripetuti, rete assente
// o server lento in ogni passo, pagina ricaricata, uscita e ritorno durante il pagamento (25/12/2026). Nessuno deve perdere quello che ha scritto
// e di pagamento ne parte sempre uno solo. Chromium vero, risposte del server finte, nessuna rete.
// Uso: node --test tests/browser/gesti.browser.cjs        (serve Playwright: vedi CLAUDE.md, «Prove nel browser»)
const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { avvia } = require('./server-prova.cjs');
const { IPHONE, STRIPE_FINTO, avviaBrowser, chiudiBrowser, apri, notifica, passoAttivo, compila, soggiornoAMano, avanti } = require('./aiuti.cjs');

test.before(() => avviaBrowser());
test.after(chiudiBrowser);

const DOMINIO = 'checkin-prova.test';
const dormi = ms => new Promise(ok => setTimeout(ok, ms));
const passo = (page, id) => page.waitForSelector('#' + id + '.active');
const indietro = page => page.evaluate(() => history.back());
const pagamenti = x => x.rete.filter(r => /\/api\/crea-pagamento-stripe$/.test(r.url)).length;
const NELLA_PAGINA = { clientSecret: 'cs_test_x_secret_y', sessionId: 'cs_test_x', publishableKey: 'pk_test_x', totale: 3 };
const conferma = page => page.click('label[for="privacy-presa-visione"]');
const campiPronti = page => page.waitForFunction(() => !document.getElementById('pay-panel').hidden && !document.getElementById('btn-paga-ora').disabled);
const pulsante = page => page.evaluate(() => { const b = document.querySelector('.btn-payment'); return { attivo: !b.disabled, testo: b.textContent.trim() }; });
async function finoAlRiepilogo(page, ospiti = 1) {
  await soggiornoAMano(page, { ospiti });
  await avanti(page, 'step-1', 'step-2');
  await compila(page, 1);
  if (ospiti > 1) { await avanti(page, 'step-2', 'step-3'); await compila(page, 2, { nome: 'Anna', genere: 'F' }); }
  await avanti(page, ospiti > 1 ? 'step-3' : 'step-2', 'step-final');
}

// ---- Verifica della prenotazione ----

test('verifica: Invio ripetuto fa una sola ricerca; una risposta tardiva non riporta indietro chi ha scelto di compilare a mano; server muto: dopo 20 secondi un messaggio e si riprova; senza rete lo si dice nelle tre lingue', async () => {
  const ricerche = x => x.srv.stato.richiesteApi.filter(r => r.nome === 'verifica-prenotazione').length;
  let via;
  const muto = () => new Promise(ok => { via = ok; });
  let x = await apri({ contesto: IPHONE, api: async n => { if (n === 'verifica-prenotazione') await muto(); } }), p = x.page;
  try {
    await p.fill('#numero-prenotazione', 'PROVA1');
    await p.focus('#numero-prenotazione');
    for (let i = 0; i < 3; i++) await p.keyboard.press('Enter');
    await dormi(200); via(); await passo(p, 'step-1'); await dormi(200);
    assert.equal(ricerche(x), 1);
    // si torna al primo passo, si cerca di nuovo e intanto si sceglie di compilare a mano
    await p.click('#step-1 .btn-secondary'); await p.click('.confirm-overlay .btn-primary'); await passo(p, 'step-0');
    await p.click('#step-0 .btn-primary'); await dormi(200);
    await soggiornoAMano(p, { ospiti: 1, notti: 5 });
    await avanti(p, 'step-1', 'step-2');
    await p.fill('[name="ospite1_cognome"]', 'Esempio');
    via(); await dormi(500);
    assert.equal(await passoAttivo(p), 'step-2', 'la risposta tardiva non conta più');
    assert.deepEqual(await p.evaluate(() => [document.getElementById('numero-notti').value, document.getElementById('numero-notti').readOnly, document.getElementById('numero-ospiti').value, numeroPrenotazioneVerificato]), ['5', false, '1', '']);
    assert.equal(await p.textContent('#step-0 .btn-primary').then(s => s.trim()), 'Verifica e continua →');
    assert.deepEqual(x.errori, []);
  } finally { await x.chiudi(); }

  // il server non risponde mai: l'orologio della pagina va avanti di 20 secondi
  x = await apri({ contesto: IPHONE, prepara: c => c.clock.install(), api: async n => { if (n === 'verifica-prenotazione') await muto(); } }); p = x.page;
  try {
    await p.fill('#numero-prenotazione', 'PROVA1');
    await p.click('#step-0 .btn-primary');
    await dormi(200);
    assert.equal(await p.isDisabled('#step-0 .btn-primary'), true);
    await p.clock.fastForward(20500);
    await p.waitForFunction(() => !document.querySelector('#step-0 .btn-primary').disabled);
    assert.match(await notifica(p), /Errore nella verifica/);
    via(); await dormi(200);
    assert.equal(await passoAttivo(p), 'step-0');
    // senza rete: il messaggio dice perché
    await x.context.setOffline(true);
    for (const [lingua, atteso] of [['it', /Connessione assente/], ['en', /No connection/], ['de', /Keine Verbindung/]]) {
      await p.evaluate(l => impostaLingua(l), lingua);
      await p.evaluate(() => document.querySelectorAll('.notification').forEach(n => n.remove()));
      await p.evaluate(() => { window.fetch = () => Promise.reject(new TypeError('Failed to fetch')); return verificaPrenotazione(); });
      assert.match(await notifica(p), atteso);
      assert.equal(await p.isDisabled('#step-0 .btn-primary'), false);
      assert.equal(await p.inputValue('#numero-prenotazione'), 'PROVA1');
    }
    assert.deepEqual(x.errori, []);
  } finally { await x.chiudi(); }
});

// ---- Pagamento ----

test('pagamento: due tocchi, spunta tolta e rimessa, lingua cambiata mentre si prepara: un solo salvataggio e un solo pagamento; tornando ai dati la preparazione si ferma e la volta dopo partono i dati nuovi', async () => {
  let ritardo = 900;
  const x = await apri({ contesto: IPHONE, dominio: DOMINIO, stripe: STRIPE_FINTO, api: async n => {
    if (n === 'salva-dati-temporanei') await dormi(ritardo);
    if (n === 'crea-pagamento-stripe') return NELLA_PAGINA;
  } }), p = x.page;
  try {
    await finoAlRiepilogo(p);
    await conferma(p);
    await p.evaluate(() => { const b = document.querySelector('.btn-payment'); b.click(); b.click(); procediAlPagamento(); });
    await dormi(200);
    await p.evaluate(() => { const c = document.getElementById('privacy-presa-visione'); c.click(); c.click(); });
    assert.equal((await pulsante(p)).attivo, false, 'la spunta non riattiva il pulsante');
    await p.evaluate(() => impostaLingua('en')); await dormi(250);
    assert.equal((await pulsante(p)).attivo, false, 'e nemmeno la lingua');
    await p.evaluate(() => { document.querySelector('.btn-payment').click(); procediAlPagamento(); });
    await campiPronti(p);
    await dormi(300);
    assert.deepEqual([x.srv.stato.salvataggi.length, pagamenti(x)], [1, 1]);
    await p.click('#btn-pay-modifica');
    assert.deepEqual(await pulsante(p), { attivo: true, testo: 'Continue to payment · €3.00' });
    // si riparte e, mentre i dati si salvano, si torna indietro a correggere
    await p.click('.btn-payment'); await dormi(200);
    await p.click('#step-final .btn-secondary'); await passo(p, 'step-2');
    await p.fill('[name="ospite1_cognome"]', 'Corretto');
    await dormi(1300);
    assert.equal(await passoAttivo(p), 'step-2');
    assert.equal(await p.isHidden('#pay-panel'), true, 'il pagamento fermato non si apre di nascosto');
    assert.equal(pagamenti(x), 1, 'e sul server non si crea');
    ritardo = 0;
    await avanti(p, 'step-2', 'step-final');
    await p.click('.btn-payment:not([disabled])');
    await p.waitForSelector('#pay-panel:not([hidden])');
    assert.equal(x.srv.stato.salvataggi.at(-1).ricevuto.datiPrenotazione.ospiti[0].cognome, 'Corretto');
    assert.equal(pagamenti(x), 2);
    assert.deepEqual(x.errori, []);
  } finally { await x.chiudi(); }
});

test('pagamento: server che non risponde o rete assente: un messaggio, i dati restano e si riprova', async () => {
  let muto = true;
  const x = await apri({ contesto: IPHONE, dominio: DOMINIO, stripe: STRIPE_FINTO, prepara: c => c.clock.install(), api: async n => {
    if (n !== 'crea-pagamento-stripe') return undefined;
    if (muto) await new Promise(() => {});
    return NELLA_PAGINA;
  } }), p = x.page;
  try {
    await finoAlRiepilogo(p);
    await conferma(p);
    await p.click('.btn-payment');
    await p.waitForFunction(() => /Creazione pagamento/.test(document.querySelector('.btn-payment').textContent));
    await p.clock.fastForward(30500);
    await p.waitForFunction(() => !document.querySelector('.btn-payment').disabled);
    assert.match(await notifica(p), /problema/);
    assert.equal(await p.isDisabled('#privacy-presa-visione'), false);
    // senza rete
    await x.context.setOffline(true);
    await p.evaluate(() => { window.__fetch = window.fetch; window.fetch = () => Promise.reject(new TypeError('Failed to fetch')); });
    await p.click('.btn-payment');
    await p.waitForFunction(() => /Connessione assente/.test((document.querySelector('.notification') || {}).textContent || ''));
    assert.deepEqual(await pulsante(p), { attivo: true, testo: 'Continua al pagamento · €3.00' });
    assert.equal(await p.inputValue('[name="ospite1_cognome"]'), 'Esempio');
    // torna la rete e il server risponde
    await x.context.setOffline(false);
    await p.evaluate(() => { window.fetch = window.__fetch; });
    muto = false;
    await p.click('.btn-payment');
    await campiPronti(p);
    assert.deepEqual(x.errori, []);
  } finally { await x.chiudi(); }
});

test('«indietro» dopo essere usciti: dalla pagina di Stripe il riepilogo è di nuovo pronto, con i dati; dopo un pagamento riuscito il modulo riparte da capo e non si paga due volte', async () => {
  // Il browser vero tiene in memoria la pagina che si lascia; quello ridotto delle altre prove no, e nemmeno con le regole di rete di Playwright
  const srv = await avvia({ scansione: 'spenta' });
  const intero = await chromium.launch({ channel: 'chromium', ignoreDefaultArgs: ['--disable-back-forward-cache'] });
  const context = await intero.newContext(IPHONE), p = await context.newPage(), errori = [];
  p.on('pageerror', e => errori.push(e.message));
  try {
    await p.goto(srv.url);
    await p.evaluate(() => { window.addEventListener('pageshow', e => { if (e.persisted) window.__tornata = (window.__tornata || 0) + 1; }); });
    await finoAlRiepilogo(p);
    await conferma(p);
    // il server risponde con la pagina di Stripe (finta)
    await p.evaluate(() => { vaiSuStripe('/prova/pagamento-finto'); });
    await p.waitForURL('**/prova/pagamento-finto');
    await indietro(p); await dormi(600);
    assert.equal(await p.evaluate(() => window.__tornata), 1, 'la pagina è tornata dalla memoria del browser');
    assert.equal(await passoAttivo(p), 'step-final');
    assert.deepEqual(await pulsante(p), { attivo: true, testo: 'Continua al pagamento · €3.00' });
    assert.equal(await p.isDisabled('#privacy-presa-visione'), false);
    assert.equal(await p.inputValue('[name="ospite1_cognome"]'), 'Esempio');
    // pagamento riuscito nella pagina: si va alla pagina finale; tornando indietro non c'è più nulla da pagare
    await p.evaluate(() => {
      pagamentoNellaPagina = { element: null, azioni: null, inCorso: true, timer: 0 };
      document.getElementById('pay-panel').hidden = false;
      window.location.href = 'successo-pagamento.html?session_id=cs_test_x&temp_session=temp_x&lang=it';
    });
    await p.waitForURL('**/successo-pagamento.html?**');
    await indietro(p); await dormi(1500);
    assert.equal(await passoAttivo(p), 'step-0');
    assert.equal(await p.evaluate(() => document.querySelectorAll('[name="ospite1_cognome"]').length), 0, 'i dati dell\'ospite non ci sono più');
    assert.equal(await p.isHidden('#pay-panel'), true);
    assert.equal(await p.evaluate(() => (history.state || {}).voce || 0), 0);
    assert.deepEqual(errori, []);
  } finally { await intero.close(); await srv.chiudi(); }
});
