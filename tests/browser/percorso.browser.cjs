// tests/browser/percorso.browser.cjs — il check-in dall'inizio alla fine con un browser vero: indirizzi, ritorno dal pagamento, vecchi link,
// anteprime. Il server è quello VERO (funzioni di api/), con Stripe, database, foglio ed email finti: vedi server-vero.mjs.
// Servono Playwright e le librerie di api/, quindi si esegue sulla copia di prova (CLAUDE.md, «Prove nel browser»):
//   NODE_PATH=/tmp/pw/node_modules node --test tests/browser/percorso.browser.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { DOC, IPHONE, STRIPE_FINTO, avviaBrowser, chiudiBrowser, apri, notifica, passoAttivo, compila, soggiornoAMano, avanti, verifica } = require('./aiuti.cjs');

const ROOT = path.join(__dirname, '..', '..');
const UFFICIALE = 'checkin-six-coral.vercel.app', VECCHIO = 'https://spaceestate.github.io/';
test.before(() => avviaBrowser());
test.after(chiudiBrowser);

// Apre il check-in da un nome del sito, con il server vero. Restituisce anche «fuori»: le richieste a qualsiasi altro nome.
async function apriVero(nome, { env, nellaPagina, vecchio, ...o } = {}) {
  const { serverVero, paginaStripeFinta, PAGINA_STRIPE } = await import('./server-vero.mjs');
  const server = serverVero({ env, nellaPagina }), bloccate = [];
  const x = await apri(Object.assign({ dominio: nome, api: server.risposta, contesto: IPHONE, stripe: STRIPE_FINTO.replace("type: 'error', error: { message: 'prova' }", "type: 'success'"),
    prepara: async context => {
      // il vecchio indirizzo: spento (progetto privato) oppure, per i vecchi link, le pagine di rimando servite come fa GitHub Pages
      await context.route(VECCHIO + '**', route => {
        const u = new URL(route.request().url()), rel = u.pathname.replace(/^\/Checkin\//, '') || 'index.html';
        if (!vecchio) { bloccate.push(u.href); return route.abort(); }
        const trovato = u.pathname.startsWith('/Checkin/') && ['index.html', 'successo-pagamento.html'].includes(rel);
        return route.fulfill({ status: trovato ? 200 : 404, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, trovato ? rel : '404.html')) });
      });
      await context.route(PAGINA_STRIPE + '**', route => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: paginaStripeFinta(server, route.request().url().slice(PAGINA_STRIPE.length)) }));
    } }, o));
  return Object.assign(x, { server, bloccate, fuori: () => [...new Set(x.rete.map(r => new URL(r.url).host).filter(h => h && h !== nome))] });
}

// Dalla prenotazione verificata (3 ospiti) al riepilogo, con la presa visione dell'informativa
async function finoAlRiepilogo(p) {
  if (await passoAttivo(p) === 'step-0') await verifica(p);
  await p.selectOption('#tipo-gruppo', 'famiglia');
  await avanti(p, 'step-1', 'step-2');
  await compila(p, 1); await avanti(p, 'step-2', 'step-3');
  await compila(p, 2, { nome: 'Anna', genere: 'F' }); await avanti(p, 'step-3', 'step-4');
  await compila(p, 3, { nome: 'Luca', nascita: '2015-03-01' }); await avanti(p, 'step-4', 'step-final');
  await p.click('label[for="privacy-presa-visione"]');      // la casella vera è nascosta sotto quella disegnata
}

test('pagina di Stripe: si torna all\'indirizzo da cui si è partiti, ufficiale o altro nome del sito pubblicato; il check-in si registra una volta; spaceestate.github.io non serve mai', async () => {
  for (const nome of [UFFICIALE, 'checkin-git-main-prova.vercel.app']) {
    const x = await apriVero(nome);
    try {
      const p = x.page;
      await finoAlRiepilogo(p);
      // annullato: si torna al modulo, con l'avviso, e non si registra nulla
      await p.click('.btn-payment');
      await p.waitForURL('https://checkout.stripe.com/**');
      await p.click('#annulla');
      await p.waitForURL('https://' + nome + '/**');
      await p.waitForFunction(() => /annullato/i.test((document.querySelector('.notification') || {}).textContent || ''));
      assert.equal(p.url(), 'https://' + nome + '/', 'parametro dell\'annullo tolto');
      assert.deepEqual([x.server.foglio.length, x.server.emailOspite.length], [0, 0], 'annullato: nulla di registrato');
      // pagato: pagina finale dello stesso indirizzo, con codice e dati; foglio, email all'ospite e al gestore
      await finoAlRiepilogo(p);
      await p.click('.btn-payment');
      await p.waitForURL('https://checkout.stripe.com/**');
      const id = p.url().split('/').pop();
      x.server.paga(id);
      await p.click('#paga');
      await p.waitForURL('https://' + nome + '/successo-pagamento.html?session_id=' + id + '&temp_session=temp_*&lang=it');
      await p.waitForFunction(() => /0001/.test(document.getElementById('codice-cassetta').textContent));
      assert.match(await p.textContent('#booking-details'), /Torre/);
      for (let i = 0; i < 50 && !x.server.emailGestore.length; i++) await new Promise(ok => setTimeout(ok, 100));
      assert.deepEqual([x.server.foglio.length, x.server.emailOspite.length, x.server.emailGestore.length], [3, 1, 1], 'tre righe nel foglio, un\'email all\'ospite e una al gestore');
      assert.equal(x.server.sessioni.get(id).richiesta.line_items[0].price_data.unit_amount, 600, 'due ospiti soggetti all\'imposta per due notti');
      await p.reload();
      await p.waitForFunction(() => /0001/.test(document.getElementById('codice-cassetta').textContent));
      assert.deepEqual([x.server.foglio.length, x.server.emailOspite.length], [3, 1], 'riaprendo la pagina finale non si registra e non si scrive di nuovo');
      assert.deepEqual(x.bloccate, [], 'nessuna richiesta al vecchio indirizzo');
      assert.deepEqual(x.fuori(), ['checkout.stripe.com'], 'la pagina parla solo con il proprio server (e con Stripe per pagare)');
      assert.deepEqual(x.errori, []);
    } finally { await x.chiudi(); }
  }
});

test('campi della carta nella pagina: a pagamento riuscito si arriva alla pagina finale dello stesso indirizzo', async () => {
  const nome = 'checkin-git-main-prova.vercel.app', x = await apriVero(nome, { nellaPagina: true });
  try {
    const p = x.page;
    await finoAlRiepilogo(p);
    await p.click('.btn-payment');
    await p.waitForSelector('#btn-paga-ora:not([disabled])');
    const [id, s] = [...x.server.sessioni][0];
    assert.match(s.richiesta.return_url, new RegExp('^https://' + nome.replace(/\./g, '\\.') + '/successo-pagamento\\.html\\?session_id=\\{CHECKOUT_SESSION_ID\\}&'), 'se la banca chiede conferma su un\'altra pagina');
    x.server.paga(id);
    await p.fill('#pay-email', 'ospite@esempio.invalid');
    await p.click('#btn-paga-ora');
    await p.waitForURL('https://' + nome + '/successo-pagamento.html?session_id=' + id + '&**');
    await p.waitForFunction(() => /0001/.test(document.getElementById('codice-cassetta').textContent));
    assert.equal(x.server.sessioni.size, 1, 'una sola sessione di pagamento');
    assert.deepEqual([x.bloccate, x.fuori()], [[], ['js.stripe.com']]);
  } finally { await x.chiudi(); }
});

test('anteprima di Vercel: si guarda il modulo e si cerca la prenotazione, ma non si registra nulla; il messaggio dà l\'indirizzo giusto nelle tre lingue', async () => {
  for (const [lingua, attesa] of [['it', /anteprima/], ['en', /preview/], ['de', /Vorschau/]]) {
    const x = await apriVero('checkin-abc123-prova.vercel.app', { env: { VERCEL_ENV: 'preview' }, lingua });
    try {
      const p = x.page;
      await finoAlRiepilogo(p);
      await p.click('.btn-payment');
      await p.waitForFunction(() => /checkin-six-coral\.vercel\.app/.test((document.querySelector('.notification') || {}).textContent || ''));
      assert.match(await notifica(p), attesa, lingua);
      assert.ok(await p.isEnabled('.btn-payment'), 'il pulsante torna utilizzabile');
      assert.deepEqual([x.server.salvataggi.size, x.server.sessioni.size, x.server.foglio.length], [0, 0, 0], 'nulla di registrato');
      assert.equal(await p.inputValue('[name="ospite2_nome"]'), 'Anna', 'ciò che è scritto resta');
    } finally { await x.chiudi(); }
  }
});

test('vecchi link spaceestate.github.io/Checkin/…: arrivano su Vercel con prenotazione, lingua e sessione del pagamento', async () => {
  // dall'area clienti: numero e lingua dopo «#»
  for (const link of ['Checkin/#k=PROVA1&lang=de', 'Checkin/index.html#k=PROVA1&lang=de', 'Checkin#k=PROVA1&lang=de']) {
    const x = await apriVero(UFFICIALE, { vecchio: true, indirizzo: VECCHIO + link });
    try {
      await x.page.waitForSelector('#step-1.active');
      assert.equal(x.page.url(), 'https://' + UFFICIALE + '/', link + ': il numero non resta nell\'indirizzo');
      assert.equal(await x.page.getAttribute('html', 'lang'), 'de', link);
      assert.equal(await x.page.inputValue('#numero-ospiti'), '3', link + ': dati della prenotazione');
      assert.equal(x.rete.filter(r => /k=PROVA1/.test(r.url)).length, 0, 'il numero dopo «#» non arriva a nessun server');
      await x.page.goBack();
      assert.equal(x.page.url(), 'about:blank', link + ': il tasto «indietro» non riporta sulla pagina di rimando');
    } finally { await x.chiudi(); }
  }
  // link della pagina finale (chi aveva pagato prima del passaggio)
  const x = await apriVero(UFFICIALE, { vecchio: true });
  try {
    const p = x.page;
    await finoAlRiepilogo(p);
    await p.click('.btn-payment');
    await p.waitForURL('https://checkout.stripe.com/**');
    const id = p.url().split('/').pop();
    x.server.paga(id);
    await p.goto(VECCHIO + 'Checkin/successo-pagamento.html?session_id=' + id + '&temp_session=temp_1_a&lang=en');
    await p.waitForURL('https://' + UFFICIALE + '/successo-pagamento.html?session_id=' + id + '&temp_session=temp_1_a&lang=en');
    await p.waitForFunction(() => /0001/.test(document.getElementById('codice-cassetta').textContent));
    assert.equal(await p.getAttribute('html', 'lang'), 'en');
  } finally { await x.chiudi(); }
});

// ---- Caricamento dei passi: niente salti ----

// Registra gli spostamenti di contenuto (layout-shift) e, a ogni fotogramma, dove sta un elemento
const REGISTRA_SPOSTAMENTI = () => {
  window.__spostamenti = [];
  new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__spostamenti.push({ t: Math.round(e.startTime), v: +e.value.toFixed(3), chi: e.sources.map(s => s.node && s.node.nodeType === 1 ? (s.node.id || s.node.className || s.node.tagName) + ' ' + Math.round(s.previousRect.top) + '→' + Math.round(s.currentRect.top) : '?') }); }).observe({ type: 'layout-shift', buffered: true });
};

test('passo «Ospite 1»: il riquadro «Documento di identità» è in cima da subito e non si sposta quando arriva il codice della scansione, anche lento; se non arriva resta lì e si carica a mano', async () => {
  for (const caso of ['lento', 'mai']) {
    const x = await apri({ scansione: 'attiva', contesto: IPHONE, initScript: REGISTRA_SPOSTAMENTI, prepara: async context => {
      await context.route(/\/scansione\/scansione-documento\.js/, async route => {
        if (caso === 'mai') return route.abort();
        await new Promise(ok => setTimeout(ok, 4000));
        return route.continue();
      });
    } });
    try {
      const p = x.page;
      await soggiornoAMano(p, { ospiti: 2 });
      await avanti(p, 'step-1', 'step-2');
      const dove = () => p.evaluate(() => {
        const s = document.getElementById('upload-side-1-fronte').closest('.document-section'), r = s.getBoundingClientRect(), titolo = document.querySelector('#step-2 .step-header').getBoundingClientRect(),
          campo = document.querySelector('[name="ospite1_cognome"]').getBoundingClientRect(), doc = document.getElementById('scan-doc-1').getBoundingClientRect();
        return { daTitolo: Math.round(r.top - titolo.bottom), primaDeiCampi: r.bottom < campo.top, vuotoSopra: Math.round(r.top - doc.top), alto: Math.round(r.height) };
      });
      const subito = await dove();
      assert.ok(subito.primaDeiCampi && subito.alto > 150, caso + ': il riquadro è sopra i campi appena si apre il passo (' + JSON.stringify(subito) + ')');
      assert.ok(subito.vuotoSopra < 60, caso + ': nessuna striscia vuota sopra il riquadro');
      await p.setInputFiles('#ospite1_documento_fronte', path.join(DOC, 'passaporto-de.jpg'));      // si può già usare
      if (caso === 'lento') await p.waitForSelector('#scan-pannello-1 .scan-esito', { state: 'attached', timeout: 15000 });
      else await p.waitForFunction(() => /non (è )?disponibile/i.test((document.querySelector('.notification') || {}).textContent || '') || document.querySelectorAll('.notification').length > 0);
      await p.waitForTimeout(700);
      const dopo = await dove();
      assert.deepEqual([dopo.daTitolo, dopo.primaDeiCampi], [subito.daTitolo, true], caso + ': il riquadro non si è mosso');
      assert.equal(await p.evaluate(() => document.getElementById('ospite1_documento_fronte').files.length), 1, caso + ': la foto già scelta è ancora lì');
      const salti = await p.evaluate(() => window.__spostamenti.filter(s => s.chi.some(c => /document-section|scan-doc|scan-pannello|form-grid/.test(c))));
      assert.deepEqual(salti, [], caso + ': nessuno spostamento nel passo');
      if (caso === 'mai') {
        // la scansione non c'è: il passo dell'ospite 2 non mostra riquadri vuoti, e il check-in va avanti a mano
        await compila(p, 1, { senzaFile: true });
        await avanti(p, 'step-2', 'step-3');
        assert.equal(await p.evaluate(() => document.getElementById('scan-doc-2').getBoundingClientRect().height), 0, 'nessun riquadro vuoto');
        // la rete torna mentre l'ospite scrive: la scansione compare sopra i campi e quello in uso resta fermo
        await p.click('[name="ospite2_nome"]');
        await p.keyboard.type('Ann');
        await p.waitForTimeout(700);
        const y = () => p.evaluate(() => Math.round(document.activeElement.getBoundingClientRect().top)), prima = await y();
        await x.context.unroute(/\/scansione\/scansione-documento\.js/);
        await p.evaluate(() => window.dispatchEvent(new Event('online')));
        await p.waitForSelector('#scan-pannello-2 .scan-lati', { state: 'attached' });
        assert.ok(await p.evaluate(() => document.getElementById('scan-doc-2').getBoundingClientRect().height) > 150, 'la scansione ora c\'è');
        await p.keyboard.type('a');
        await p.waitForTimeout(300);
        assert.deepEqual([await p.inputValue('[name="ospite2_nome"]'), Math.abs(await y() - prima) <= 1], ['Anna', true], 'il campo in uso non si è mosso: ' + prima + ' → ' + await y());
      }
    } finally { await x.chiudi(); }
  }
});
