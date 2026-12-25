// tests/browser/gesti.browser.cjs — il modulo del check-in usato come lo usa un ospite vero: tasto e gesto «indietro», tocchi ripetuti, rete assente
// o server lento in ogni passo, pagina ricaricata, uscita e ritorno durante il pagamento (25/12/2026). Nessuno deve perdere quello che ha scritto
// e di pagamento ne parte sempre uno solo. Chromium vero, risposte del server finte, nessuna rete.
// Uso: node --test tests/browser/gesti.browser.cjs        (serve Playwright: vedi CLAUDE.md, «Prove nel browser»)
const test = require('node:test');
const assert = require('node:assert/strict');
const { IPHONE, avviaBrowser, chiudiBrowser, apri, notifica, passoAttivo, soggiornoAMano, avanti } = require('./aiuti.cjs');

test.before(() => avviaBrowser());
test.after(chiudiBrowser);

const dormi = ms => new Promise(ok => setTimeout(ok, ms));
const passo = (page, id) => page.waitForSelector('#' + id + '.active');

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
