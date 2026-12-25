// tests/browser/gesti.browser.cjs — il modulo del check-in usato come lo usa un ospite vero: tasto e gesto «indietro», tocchi ripetuti, rete assente
// o server lento in ogni passo, pagina ricaricata, uscita e ritorno durante il pagamento (25/12/2026). Nessuno deve perdere quello che ha scritto
// e di pagamento ne parte sempre uno solo. Chromium vero, risposte del server finte, nessuna rete.
// Uso: node --test tests/browser/gesti.browser.cjs        (serve Playwright: vedi CLAUDE.md, «Prove nel browser»)
const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { avvia } = require('./server-prova.cjs');
const { DOC, IPHONE, STRIPE_FINTO, avviaBrowser, chiudiBrowser, apri, notifica, passoAttivo, compila, soggiornoAMano, avanti, verifica } = require('./aiuti.cjs');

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

// ---- «Indietro» ----

test('«indietro» del telefono: un passo alla volta con tutti i dati scritti, dal primo si esce; «avanti» del browser fa gli stessi controlli del pulsante; «Indietro» della pagina e del telefono contano gli stessi passi', async () => {
  const x = await apri({ contesto: IPHONE }), p = x.page;
  try {
    await verifica(p);
    await p.selectOption('#tipo-gruppo', 'famiglia');
    await avanti(p, 'step-1', 'step-2');
    await compila(p, 1);
    await avanti(p, 'step-2', 'step-3');
    await compila(p, 2, { nome: 'Anna', genere: 'F' });
    await avanti(p, 'step-3', 'step-4');
    await compila(p, 3, { nome: 'Luca' });
    await avanti(p, 'step-4', 'step-final');
    // dal riepilogo al primo passo, uno alla volta
    for (const id of ['step-4', 'step-3', 'step-2', 'step-1', 'step-0']) { await p.goBack(); assert.equal(await passoAttivo(p), id); }
    assert.equal(await p.inputValue('#numero-prenotazione'), 'PROVA1');
    // e di nuovo avanti: i dati ci sono tutti, il riepilogo si rifà
    for (const id of ['step-1', 'step-2', 'step-3', 'step-4', 'step-final']) { await p.goForward(); assert.equal(await passoAttivo(p), id); }
    assert.equal(await p.locator('.guest-summary').count(), 3);
    assert.deepEqual(await p.evaluate(() => [1, 2, 3].map(n => document.querySelector(`[name="ospite${n}_nome"]`).value)), ['Mario', 'Anna', 'Luca']);
    assert.equal(await p.evaluate(() => document.getElementById('ospite1_documento_fronte').files.length), 1, 'la foto è ancora lì');
    // «Indietro» della pagina, poi quello del telefono: due passi, non lo stesso due volte
    await p.click('#step-final .btn-secondary'); await passo(p, 'step-4');
    await p.goBack(); assert.equal(await passoAttivo(p), 'step-3');
    // due tocchi veloci su «Indietro»
    await p.evaluate(() => { indietroStep(); indietroStep(); });
    assert.equal(await passoAttivo(p), 'step-1');
    await dormi(400);
    assert.equal(await passoAttivo(p), 'step-1', 'la cronologia non riporta avanti');
    assert.equal(await p.evaluate(() => history.state.voce), 1);
    // «avanti» del browser con un dato mancante: si resta al passo, con il messaggio
    await p.goForward(); assert.equal(await passoAttivo(p), 'step-2');
    await p.fill('[name="ospite1_cognome"]', '');
    await p.evaluate(() => history.forward()); await dormi(400);
    assert.equal(await passoAttivo(p), 'step-2');
    assert.match(await notifica(p), /Cognome/);
    assert.equal(await p.evaluate(() => history.state.voce), 2, 'anche la cronologia è rimasta al passo');
    // si torna indietro fino a uscire: nessuna voce in più
    for (const id of ['step-1', 'step-0']) { await p.goBack(); assert.equal(await passoAttivo(p), id); }
    p.on('dialog', d => d.accept());
    await p.goBack();
    assert.equal(p.url(), 'about:blank');
    assert.deepEqual(x.errori, []);
  } finally { await x.chiudi(); }
});

test('«indietro» con una domanda aperta chiude la domanda; pagina ricaricata a metà: riparte dal primo passo e «indietro» esce subito', async () => {
  const x = await apri({ contesto: IPHONE }), p = x.page;
  try {
    await verifica(p);
    await p.click('#step-1 .btn-secondary');
    await p.waitForSelector('.confirm-overlay');
    await indietro(p); await p.waitForSelector('.confirm-overlay', { state: 'detached' });
    await dormi(300);
    assert.equal(await passoAttivo(p), 'step-1');
    await p.click('#step-1 .btn-secondary'); await p.click('.confirm-overlay .btn-primary'); await passo(p, 'step-0');
    await dormi(200);
    assert.equal(await p.evaluate(() => (history.state || {}).voce || 0), 0, '«Torna indietro» della pagina è un passo indietro anche per il telefono');
    await verifica(p);
    await p.selectOption('#tipo-gruppo', 'famiglia');
    await avanti(p, 'step-1', 'step-2');
    await p.reload();
    await dormi(400);
    assert.equal(await passoAttivo(p), 'step-0');
    assert.equal(await p.evaluate(() => (history.state || {}).voce || 0), 0);
    await p.goBack();
    assert.equal(p.url(), 'about:blank', 'un solo «indietro» per uscire, non uno per ogni passo di prima');
    // e tornando con «avanti» alla pagina non si salta la verifica
    await p.goForward(); await p.waitForSelector('#step-0.active');
    await p.evaluate(() => history.forward()); await dormi(400);
    assert.equal(await passoAttivo(p), 'step-0');
    assert.deepEqual(x.errori, []);
  } finally { await x.chiudi(); }
});

test('con i dati di un ospite scritti il browser chiede conferma prima di ricaricare o uscire, e tirando giù la pagina non la si ricarica; senza dati, o andando a pagare, nessuna domanda', async () => {
  const x = await apri({ contesto: IPHONE, dominio: DOMINIO, api: n => (n === 'crea-pagamento-stripe' ? { checkoutUrl: 'https://checkout.stripe.test/paga' } : undefined),
    prepara: c => c.route('https://checkout.stripe.test/**', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Stripe finto</title>' })) }), p = x.page;
  const domande = [];
  let risposta = 'dismiss';
  p.on('dialog', d => { domande.push(d.type()); return d[risposta](); });
  const trattenuta = () => p.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY);
  try {
    await soggiornoAMano(p, { ospiti: 1 });
    await p.reload();
    assert.deepEqual(domande, [], 'solo date e notti: nessuna domanda');
    assert.equal(await trattenuta(), 'auto');
    await soggiornoAMano(p, { ospiti: 1 });
    await avanti(p, 'step-1', 'step-2');
    assert.equal(await trattenuta(), 'contain');
    await p.fill('[name="ospite1_cognome"]', 'Esempio');
    await p.evaluate(() => { setTimeout(() => location.reload(), 0); }); await dormi(800);
    assert.deepEqual(domande, ['beforeunload']);
    assert.equal(await p.inputValue('[name="ospite1_cognome"]'), 'Esempio', 'chi resta ha ancora i suoi dati');
    await compila(p, 1);
    await avanti(p, 'step-2', 'step-final');
    await conferma(p);
    await p.click('.btn-payment');
    await p.waitForURL('https://checkout.stripe.test/paga');
    assert.deepEqual(domande, ['beforeunload'], 'andando a pagare nessuna domanda');
    risposta = 'accept';
    assert.deepEqual(x.errori, []);
  } finally { await x.chiudi(); }
});

test('riquadro del pagamento: «indietro» lo chiude e resta al riepilogo; mentre la banca risponde non fa nulla, e due tocchi su «Paga» sono una sola conferma', async () => {
  const lento = STRIPE_FINTO.replace("return Promise.resolve({ type: 'error', error: { message: 'prova' } });", "window.__conferme = (window.__conferme || 0) + 1; return new Promise(function (ok) { window.__banca = ok; });");
  assert.notEqual(lento, STRIPE_FINTO);
  const x = await apri({ contesto: IPHONE, dominio: DOMINIO, stripe: lento, api: n => (n === 'crea-pagamento-stripe' ? NELLA_PAGINA : undefined) }), p = x.page;
  const apriPagamento = async () => { await p.click('.btn-payment'); await campiPronti(p); };
  try {
    await finoAlRiepilogo(p);
    await conferma(p);
    await apriPagamento();
    await p.goBack();
    assert.equal(await p.isHidden('#pay-panel'), true);
    assert.equal(await passoAttivo(p), 'step-final');
    assert.deepEqual(await pulsante(p), { attivo: true, testo: 'Continua al pagamento · €3.00' });
    await apriPagamento();
    await p.fill('#pay-email', 'ospite@esempio.invalid');
    await p.click('#btn-paga-ora');
    await p.waitForFunction(() => window.__banca);
    await p.evaluate(() => { document.getElementById('btn-paga-ora').onclick(); });
    await indietro(p); await dormi(400);
    assert.equal(await p.isVisible('#pay-panel'), true, 'il riquadro del pagamento resta');
    assert.equal(await p.evaluate(() => window.__conferme), 1, 'una sola conferma alla banca');
    // carta rifiutata: ora «Modifica i dati» lo chiude, ed è un passo indietro anche per il telefono
    await p.evaluate(() => window.__banca({ type: 'error', error: { message: 'Carta rifiutata (prova)' } }));
    await p.waitForFunction(() => /Carta rifiutata/.test(document.getElementById('pay-err').textContent));
    await p.click('#btn-pay-modifica'); await dormi(200);
    await p.goBack(); assert.equal(await passoAttivo(p), 'step-2');
    // «indietro» mentre si prepara il pagamento: la preparazione si ferma
    await avanti(p, 'step-2', 'step-final');
    await p.click('.btn-payment'); await p.goBack();
    assert.equal(await passoAttivo(p), 'step-2');
    await dormi(500);
    assert.equal(await p.isHidden('#pay-panel'), true);
    assert.deepEqual(x.errori, []);
  } finally { await x.chiudi(); }
});

// ---- Cambio di passo ----

test('cambio di passo: il titolo nuovo si vede subito, sotto la barra di avanzamento, e resta lì; il secondo tocco di un doppio tocco su «Avanti» non preme nulla nel passo nuovo; dopo la verifica niente si sposta', async () => {
  // «Avanti» premuto due volte nello stesso punto, 120 millisecondi dopo: chi ha preso i due tocchi e dove finisce il titolo del passo nuovo
  const doppioTocco = async (p, da, a) => {
    const b = p.locator('#' + da + ' .btn-primary').last(); await b.scrollIntoViewIfNeeded(); await dormi(150);
    const r = await b.boundingBox();
    await p.evaluate(() => { window.__tocchi = []; });
    await p.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); await passo(p, a); await dormi(120);
    await p.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); await dormi(700);
    const d = await p.evaluate(() => { const f = document.activeElement, t = document.querySelector('.step.active .step-title').getBoundingClientRect(), barra = document.getElementById('progress-wrapper').getBoundingClientRect();
      return { passo: document.querySelector('.step.active').id, tocchi: window.__tocchi, campo: f.matches('input, select, textarea, button'), titolo: Math.round(t.top), barra: Math.round(barra.top), altezza: innerHeight }; });
    assert.equal(d.passo, a, da);
    assert.deepEqual(d.tocchi.slice(1), [], 'il secondo tocco non preme nulla (' + a + ')');
    assert.equal(d.campo, false, 'nessun campo aperto (' + a + ')');
    assert.ok(d.barra >= 0 && d.barra < 40 && d.titolo > d.barra && d.titolo < d.altezza / 3, 'titolo visibile sotto la barra (' + a + '): ' + JSON.stringify(d));
  };
  const x = await apri({ contesto: { ...IPHONE, viewport: { width: 375, height: 667 } }, scansione: 'attiva' }), p = x.page;
  try {
    await p.evaluate(() => { document.addEventListener('click', e => { if (e.target.closest('button, a, input, select, label')) (window.__tocchi = window.__tocchi || []).push(e.target.id || e.target.className); }, true); });
    assert.equal(await p.textContent('#progress-label'), 'Passo 1 di 3');
    // dopo la verifica: l'altezza a cui stanno i campi del passo nuovo, fotogramma per fotogramma, è sempre la stessa
    const sopra = await p.evaluate(() => { const f = document.querySelector('.form-container'); window.__alto = new Set();
      const g = () => { const c = document.querySelector('#step-1.active .form-group'); if (c) { let y = 0; for (let e = c; e; e = e.offsetParent) y += e.offsetTop; window.__alto.add(y); } requestAnimationFrame(g); }; requestAnimationFrame(g); return f.offsetTop; });
    await verifica(p); await dormi(700);
    assert.equal(await p.evaluate(() => window.__alto.size), 1, 'i campi del soggiorno non si spostano');
    assert.equal(await p.evaluate(() => document.querySelector('.form-container').offsetTop), sopra, 'e nemmeno ciò che sta sopra');
    await p.selectOption('#tipo-gruppo', 'famiglia');
    await doppioTocco(p, 'step-1', 'step-2');
    await compila(p, 1);
    await doppioTocco(p, 'step-2', 'step-3');
    await compila(p, 2, { nome: 'Anna', genere: 'F' });
    await doppioTocco(p, 'step-3', 'step-4');
    await compila(p, 3, { nome: 'Luca' });
    await doppioTocco(p, 'step-4', 'step-final');
    // subito dopo il passo nuovo risponde come sempre
    await p.click('label[for="privacy-presa-visione"]');
    assert.equal(await p.isChecked('#privacy-presa-visione'), true);
    assert.deepEqual(x.errori, []);
  } finally { await x.chiudi(); }
});

// ---- Telefoni stretti, tacca e rotazione ----

test('telefoni stretti (320 e 360 px) nelle tre lingue: nessun campo sotto i 16 px (l\'iPhone ingrandirebbe la pagina), riquadri del documento dentro la loro cornice, titoli mai spezzati a metà parola', async () => {
  const casi = [320, 360].flatMap(w => ['it', 'en', 'de'].map(l => [w, l]));
  const esiti = await Promise.allSettled(casi.map(async ([larghezza, lingua]) => {
    const x = await apri({ contesto: { ...IPHONE, viewport: { width: larghezza, height: 640 } }, scansione: 'attiva', lingua }), p = x.page, dove = larghezza + ' px, ' + lingua;
    const difetti = () => p.evaluate(() => {
      const passo = document.querySelector('.step.active'), si = e => e.offsetParent !== null, r = e => e.getBoundingClientRect(), trovati = [];
      for (const c of passo.querySelectorAll('input:not([type=checkbox]):not([type=file]), select, textarea')) if (si(c) && parseFloat(getComputedStyle(c).fontSize) < 16) trovati.push('campo piccolo: ' + (c.name || c.id));
      for (const s of passo.querySelectorAll('.upload-side')) {
        const cornice = r(s.closest('.document-section')), io = r(s);
        if (io.left < cornice.left || io.right > cornice.right) trovati.push('riquadro fuori dalla cornice: ' + s.className);
        for (const d of s.querySelectorAll('button, label, span')) if (si(d) && (r(d).left < io.left - 1 || r(d).right > io.right + 1)) trovati.push('fuori dal riquadro: ' + d.className);
      }
      for (const t of passo.querySelectorAll('h2, h3, h4')) { const w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT); let n; while (si(t) && (n = w.nextNode())) for (const m of n.data.matchAll(/[^\s()\u002d]+/g)) {
        const g = document.createRange(); g.setStart(n, m.index); g.setEnd(n, m.index + m[0].length);
        if (new Set([...g.getClientRects()].map(q => Math.round(q.top))).size > 1) trovati.push('parola spezzata: ' + m[0]);
      } }
      if (document.documentElement.scrollWidth > innerWidth) trovati.push('la pagina scorre di lato');
      return trovati;
    });
    try {
      assert.deepEqual(await difetti(), [], dove + ', passo 1');
      await soggiornoAMano(p, { ospiti: 1 });
      assert.deepEqual(await difetti(), [], dove + ', soggiorno');
      await avanti(p, 'step-1', 'step-2');
      await p.waitForSelector('#scan-pannello-1:not([hidden])', { state: 'attached' });
      await compila(p, 1, { senzaFile: true });
      // un nome di file lungo e senza spazi, come quelli dei telefoni
      await p.setInputFiles('#ospite1_documento_fronte', { name: 'Screenshot_20261225_101112_com.esempio.galleria.jpg', mimeType: 'image/jpeg', buffer: require('node:fs').readFileSync(require('node:path').join(DOC, 'passaporto-de.jpg')) });
      await p.waitForFunction(() => /Screenshot/.test(document.querySelector('.step.active .document-section').textContent));
      assert.deepEqual(await difetti(), [], dove + ', ospite 1');
      await avanti(p, 'step-2', 'step-final');
      assert.deepEqual(await difetti(), [], dove + ', riepilogo');
      assert.deepEqual(x.errori, []);
    } finally { await x.chiudi(); }
  }));
  for (const e of esiti) if (e.status === 'rejected') throw e.reason;
});

test('tacca e rotazione: barra di avanzamento e avvisi restano sotto la tacca, e girando il telefono i margini della pagina non si perdono', async () => {
  const x = await apri({ contesto: IPHONE }), p = x.page;
  const margini = () => p.evaluate(() => { const c = getComputedStyle(document.body); return [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].map(parseFloat); });
  const tacca = async insets => { await (await x.context.newCDPSession(p)).send('Emulation.setSafeAreaInsetsOverride', { insets }); await dormi(200); };
  try {
    await tacca({ top: 59, bottom: 34, left: 0, right: 0 });
    const prima = await margini();
    assert.ok(prima[0] >= 59 && prima[2] >= 34, String(prima));
    await soggiornoAMano(p, { ospiti: 1 });
    await avanti(p, 'step-1', 'step-2'); await dormi(600);
    assert.ok(await p.evaluate(() => document.getElementById('progress-wrapper').getBoundingClientRect().top) >= 58, 'la barra di avanzamento sta sotto la tacca'); // la pagina scorre a pixel interi
    await p.evaluate(() => showNotification('prova', 'info'));
    assert.ok(await p.evaluate(() => document.querySelector('.notification').getBoundingClientRect().top) >= 59, 'l\'avviso sta sotto la tacca');
    // il telefono girato: la tacca è di lato
    await p.setViewportSize({ width: 844, height: 390 }); await tacca({ top: 0, bottom: 21, left: 59, right: 59 });
    const girato = await margini();
    assert.ok(girato[1] >= 59 && girato[2] >= 21 && girato[3] >= 59, String(girato));
    await p.evaluate(() => { document.querySelectorAll('.notification').forEach(n => n.remove()); showNotification('prova', 'info'); }); await dormi(500);
    assert.ok(await p.evaluate(() => innerWidth - document.querySelector('.notification').getBoundingClientRect().right) >= 59, 'l\'avviso non finisce dietro la tacca');
    await p.setViewportSize({ width: 390, height: 844 }); await tacca({ top: 59, bottom: 34, left: 0, right: 0 });
    assert.deepEqual(await margini(), prima, 'tornando dritto i margini sono quelli di prima');
    assert.deepEqual(x.errori, []);
  } finally { await x.chiudi(); }
});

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
      document.getElementById('pay-panel').hidden = false; segnaVoce();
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
