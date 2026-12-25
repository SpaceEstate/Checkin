// Test del collegamento tra pagamento e check-in: sessioni di altri sistemi ignorate, rete di sicurezza se il webhook non arriva,
// indirizzi di ritorno controllati, nessun dettaglio interno nelle risposte. Tutto simulato: nessuna chiamata a Stripe.
import './setup-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { makeHandler as makeWebhook } from '../api/stripeWebhook.js';
import { makeHandler as makeSessione } from '../api/get-session.js';
import { makeHandler as makePagamento, numeroPrenotazioneValido, chiavePubblicabile } from '../api/crea-pagamento-stripe.js';
import { urlAmmesso } from '../api/_sito.js';
import { cercaPrenotazione, trovaPerDataEAppartamento } from '../api/verifica-prenotazione.js';
import { elaboraCheckin, checkinIdDa } from '../api/_elabora-checkin.js';
import { TASSA_PER_NOTTE, ETA_MINIMA_IMPOSTA, NOTTI_MASSIME_IMPOSTA, eSoggettoImposta, totaleImposta } from '../api/_imposta-soggiorno.js';
import { requireApi, memStore, fintoRes, fintoReq, checkinFamiglia, catturaLog, NOW, ENV_DRIVE } from './helpers.mjs';

const Stripe = requireApi('stripe');
const stripeLocale = new Stripe('sk_test_finto_nessuna_chiamata');
const SEGRETO_WH = 'whsec_prova_locale';
const ENV = Object.assign({ EMAIL_PROPRIETARIO: 'gestore@esempio.invalid', EMAIL_USER: 'mittente@esempio.invalid', EMAIL_PASSWORD: 'x', SHEET_ID: 'FOGLIO_FINTO' }, ENV_DRIVE);
const TEMP = 'temp_1762000000000_abc123';
const sessioneCheckin = over => Object.assign({ id: 'cs_test_pag0001', status: 'complete', payment_status: 'paid', amount_total: 1350, customer_details: { email: 'ospite@esempio.invalid' },
  metadata: { dataCheckin: '2026-11-05', appartamento: 'La Columbera - Torre, Appartamento con 2 camere da letto', numeroOspiti: '3', numeroNotti: '3', tipoGruppo: 'famiglia', totale: '13.5', lingua: 'it', temp_session_id: TEMP } }, over || {});
// pagamento di una prenotazione del sito (La Columbera): stesso account Stripe, nessun metadato del check-in
const sessionePrenotazione = () => ({ id: 'cs_test_sito0001', status: 'complete', payment_status: 'paid', amount_total: 54000, customer_details: { email: 'altro@esempio.invalid' }, metadata: { code: 'ABC123' } });

function reqRaw(payload, headers) {
  const buf = Buffer.from(payload);
  return { method: 'POST', headers, async *[Symbol.asyncIterator]() { yield buf; } };
}
function scenario() {
  const store = memStore(), ospite = [], gestore = [], foglio = [];
  const deps = {
    store, env: ENV, now: () => NOW,
    salvaSuSheet: async righe => { foglio.push(...JSON.parse(JSON.stringify(righe))); },
    inviaEmailOspite: async p => { ospite.push(JSON.parse(JSON.stringify(p))); return { success: true }; },
    inviaEmailGestore: async a => { gestore.push(a.riferimento); },
    log: () => {}
  };
  store.sessioni.set(TEMP, { data: checkinFamiglia(), expires: NOW + 2 * 3600e3 });
  const webhook = makeWebhook({ stripe: stripeLocale, endpointSecret: SEGRETO_WH, store, dipendenze: () => deps });
  const consegna = async (session, tipo) => {
    const evento = JSON.stringify({ id: 'evt_' + Math.random().toString(36).slice(2), object: 'event', type: tipo || 'checkout.session.completed', data: { object: session } });
    const r = fintoRes();
    await catturaLog(() => webhook(reqRaw(evento, { 'stripe-signature': stripeLocale.webhooks.generateTestHeaderString({ payload: evento, secret: SEGRETO_WH }) }), r));
    return r;
  };
  const fintoStripe = s => ({ checkout: { sessions: { retrieve: async id => { if (id !== s.id) throw Object.assign(new Error('No such checkout.session: ' + id), { code: 'resource_missing' }); return s; } } } });
  const fallback = async (s, deps2) => {
    const r = fintoRes();
    await catturaLog(() => makeSessione(fintoStripe(s), { elabora: x => elaboraCheckin(x, deps) , ...(deps2 || {}) })(fintoReq('GET', null, {}, { session_id: s.id, lang: 'it', elabora: '1' }), r));
    return r;
  };
  return { store, deps, ospite, gestore, foglio, consegna, fallback };
}
const conteggi = x => [x.foglio.length, x.ospite.length, x.gestore.length];

test('webhook: il pagamento di una prenotazione del sito (stesso account Stripe) non è un check-in e viene ignorato senza errori', async () => {
  const x = scenario();
  let r = await x.consegna(sessionePrenotazione());
  assert.equal(r.statusCode, 200); assert.equal(r.body.ignored, true);
  assert.deepEqual(conteggi(x), [0, 0, 0], 'nessuna email, nessuna riga sul foglio');
  assert.equal(x.store.registri.size, 0, 'nessun registro tecnico creato');
  assert.equal(x.store.sessioni.size, 1, 'i dati temporanei del check-in non sono toccati');
  // pagamento non ancora riuscito: si aspetta
  r = await x.consegna(sessioneCheckin({ payment_status: 'unpaid' }));
  assert.equal(r.statusCode, 200); assert.equal(r.body.ignored, true); assert.deepEqual(conteggi(x), [0, 0, 0]);
  // il check-in vero viene elaborato
  r = await x.consegna(sessioneCheckin());
  assert.equal(r.statusCode, 200); assert.equal(r.body.ignored, undefined); assert.deepEqual(conteggi(x), [3, 1, 1]);
});

test('webhook perso: la pagina di successo (get-session?elabora=1) elabora il check-in comunque, con la stessa elaborazione e senza duplicati', async () => {
  const x = scenario(), s = sessioneCheckin();
  // il webhook NON arriva; l'ospite torna sulla pagina di successo
  let r = await x.fallback(s);
  assert.equal(r.statusCode, 200); assert.equal(r.body.elaborazione, 'completato');
  assert.deepEqual(conteggi(x), [3, 1, 1], 'righe sul foglio, email all\'ospite e al gestore');
  assert.equal(x.store.sessioni.size, 0, 'dati temporanei eliminati dopo l\'elaborazione');
  // chiamata ripetuta dalla pagina e webhook che arriva dopo: nulla in più
  await x.fallback(s);
  r = await x.consegna(s); assert.equal(r.statusCode, 200);
  assert.deepEqual(conteggi(x), [3, 1, 1], 'nessun duplicato');
  assert.equal(x.store.registri.size, 1);
  assert.equal(x.store.registri.get(checkinIdDa(s.id)).email_ospite_stato, 'inviata');
});

test('webhook e pagina di successo insieme: chi arriva secondo trova il lavoro già fatto o in corso, mai doppioni', async () => {
  const x = scenario(), s = sessioneCheckin();
  let r = await x.consegna(s); assert.equal(r.statusCode, 200);
  assert.deepEqual(conteggi(x), [3, 1, 1]);
  r = await x.fallback(s); assert.equal(r.body.elaborazione, 'completato');
  assert.deepEqual(conteggi(x), [3, 1, 1]);
  // il webhook sta ancora lavorando (lease): la pagina non avvia un secondo giro
  const y = scenario(); const reg = await y.store.ottieniOCreaRegistro({ checkinId: checkinIdDa(s.id), stripeSessionId: s.id, tempSessionId: TEMP, dataArrivo: '2026-11-05' });
  assert.ok(reg); assert.equal(await y.store.acquisisciLease(checkinIdDa(s.id), 55e3), true);
  r = await y.fallback(s); assert.equal(r.statusCode, 200); assert.equal(r.body.elaborazione, 'in_corso'); assert.deepEqual(conteggi(y), [0, 0, 0]);
});

test('get-session ?elabora=1: solo sessioni pagate del check-in; un errore interno non arriva alla pagina', async () => {
  const x = scenario();
  let r = await x.fallback(sessionePrenotazione());
  assert.equal(r.statusCode, 400, 'una sessione del sito di prenotazione non è un check-in'); assert.deepEqual(conteggi(x), [0, 0, 0]);
  r = await x.fallback(sessioneCheckin({ payment_status: 'unpaid' }));
  assert.equal(r.statusCode, 400, 'non pagata'); assert.deepEqual(conteggi(x), [0, 0, 0]);
  const s = sessioneCheckin();
  r = fintoRes();
  const { righe } = await catturaLog(() => makeSessione({ checkout: { sessions: { retrieve: async () => s } } }, { elabora: async () => { throw Object.assign(new Error('password del database: segretissima'), { code: 'XX01' }); } })(fintoReq('GET', null, {}, { session_id: s.id, elabora: '1' }), r));
  assert.equal(r.statusCode, 200); assert.equal(r.body.elaborazione, 'errore');
  assert.ok(!JSON.stringify(r.body).includes('segretissima') && !righe.join('\n').includes('segretissima'), 'il dettaglio dell\'errore non esce né nella risposta né nei log');
});

test('get-session ?elabora=1: oltre 7 giorni dal pagamento non si rielabora (riaprendo la pagina di successo dopo la pulizia del registro l\'ospite riceveva di nuovo l\'email di benvenuto)', async () => {
  const creata = Math.floor(NOW / 1000);
  const x = scenario(), s = sessioneCheckin({ created: creata });
  let r = await x.fallback(s, { now: () => NOW + 3600e3 });
  assert.equal(r.body.elaborazione, 'completato'); assert.deepEqual(conteggi(x), [3, 1, 1]);
  // 31 giorni dopo il registro tecnico non c'è più (pulizia giornaliera) e l'ospite riapre il link della pagina di successo
  x.store.registri.clear();
  r = await x.fallback(s, { now: () => NOW + 31 * 86400e3 });
  assert.equal(r.statusCode, 200); assert.equal(r.body.elaborazione, 'non_necessaria');
  assert.deepEqual(conteggi(x), [3, 1, 1], 'nessuna email in più, nessuna riga in più');
  assert.equal(x.store.registri.size, 0, 'nessun registro ricreato');
  // entro i 7 giorni la rete di sicurezza resta: webhook perso e pagina aperta qualche giorno dopo
  const y = scenario();
  r = await y.fallback(sessioneCheckin({ created: creata }), { now: () => NOW + 6 * 86400e3 });
  assert.equal(r.body.elaborazione, 'completato'); assert.deepEqual(conteggi(y), [3, 1, 1]);
  // una sessione senza data di creazione si elabora come prima
  const z = scenario();
  r = await z.fallback(sessioneCheckin(), { now: () => NOW + 400 * 86400e3 });
  assert.equal(r.body.elaborazione, 'completato');
  // dettagli e codici della pagina si leggono sempre, anche molto dopo (richiesta senza ?elabora)
  r = fintoRes();
  await catturaLog(() => makeSessione({ checkout: { sessions: { retrieve: async () => s } } }, { now: () => NOW + 400 * 86400e3 })(fintoReq('GET', null, {}, { session_id: s.id, lang: 'it' }), r));
  assert.equal(r.statusCode, 200); assert.equal(r.body.dataCheckin, '2026-11-05');
});

test('get-session: un errore di Stripe non rivela il suo messaggio (può contenere parti della chiave)', async () => {
  const r = fintoRes();
  const stripeKo = { checkout: { sessions: { retrieve: async () => { throw Object.assign(new Error('Invalid API Key provided: sk_live_****abcd'), { type: 'StripeAuthenticationError' }); } } } };
  const { righe } = await catturaLog(() => makeSessione(stripeKo)(fintoReq('GET', null, {}, { session_id: 'cs_test_x' }), r));
  assert.equal(r.statusCode, 500);
  assert.ok(!JSON.stringify(r.body).includes('sk_live') && !righe.join('\n').includes('sk_live'), 'nessuna parte della chiave');
  const r2 = fintoRes();
  await catturaLog(() => makeSessione({ checkout: { sessions: { retrieve: async () => { throw Object.assign(new Error('No such checkout.session'), { code: 'resource_missing' }); } } } })(fintoReq('GET', null, {}, { session_id: 'cs_test_y' }), r2));
  assert.equal(r2.statusCode, 404);
});

test('pagamento: Stripe riporta l\'ospite solo a indirizzi del check-in; qualsiasi altro indirizzo è sostituito da quello predefinito', async () => {
  for (const [u, ok] of [
    ['https://spaceestate.github.io/Checkin/successo-pagamento.html?session_id={CHECKOUT_SESSION_ID}&temp_session=temp_1_a&lang=it', true],
    ['https://spaceestate.github.io/Checkin/index.html?canceled=true', true],
    ['https://checkin-six-coral.vercel.app/index.html', true],
    ['https://checkin-git-main-prova.vercel.app/successo-pagamento.html', false],      // un altro nome del sito vale solo se la richiesta arriva da lì (sotto)
    ['https://evil.example/', false], ['https://spaceestate.github.io.evil.example/Checkin/', false], ['https://checkin-six-coral.vercel.app.evil.example/x', false],
    ['http://spaceestate.github.io/Checkin/', false], ['javascript:alert(1)', false], ['', false], [undefined, false], [{ a: 1 }, false]
  ]) assert.equal(urlAmmesso(u), ok, String(u));
  let creata = null;
  const fintoStripe = { checkout: { sessions: { create: async p => { creata = p; return { id: 'cs_test_x', url: 'https://checkout.stripe.invalid/x' }; } } } };
  const d = checkinFamiglia();
  const buono = 'https://spaceestate.github.io/Checkin/successo-pagamento.html?session_id={CHECKOUT_SESSION_ID}&temp_session=temp_1_a&lang=de';
  let r = fintoRes(); await catturaLog(() => makePagamento(fintoStripe)(fintoReq('POST', Object.assign({}, d, { successUrl: buono, cancelUrl: 'https://spaceestate.github.io/Checkin/?canceled=true' })), r));
  assert.equal(r.statusCode, 200); assert.equal(creata.success_url, buono); assert.equal(creata.cancel_url, 'https://spaceestate.github.io/Checkin/?canceled=true');
  r = fintoRes(); await catturaLog(() => makePagamento(fintoStripe)(fintoReq('POST', Object.assign({}, d, { successUrl: 'https://evil.example/ruba', cancelUrl: 'https://evil.example/' })), r));
  assert.equal(r.statusCode, 200);
  assert.equal(creata.success_url, 'https://checkin-six-coral.vercel.app/successo-pagamento.html?session_id={CHECKOUT_SESSION_ID}');
  assert.equal(creata.cancel_url, 'https://checkin-six-coral.vercel.app/index.html?canceled=true');
  // si torna da dove si è partiti: indirizzo ufficiale, o l'altro nome del sito pubblicato a cui è arrivata la richiesta (mai quello di un altro)
  for (const [host, sito, torna] of [['checkin-six-coral.vercel.app', 'https://checkin-six-coral.vercel.app/', true], ['checkin-git-main-prova.vercel.app', 'https://checkin-git-main-prova.vercel.app/', true],
    ['checkin-six-coral.vercel.app', 'https://checkin-git-main-prova.vercel.app/', false], ['evil.example/@checkin-six-coral.vercel.app', 'https://evil.example/', false]]) {
    const su = sito + 'successo-pagamento.html?session_id={CHECKOUT_SESSION_ID}&temp_session=t&lang=en', giu = sito + '?canceled=true';
    r = fintoRes(); await catturaLog(() => makePagamento(fintoStripe, { VERCEL_ENV: 'production' })(fintoReq('POST', Object.assign({}, d, { successUrl: su, cancelUrl: giu }), { host }), r));
    assert.equal(r.statusCode, 200);
    assert.deepEqual([creata.success_url === su, creata.cancel_url === giu], [torna, torna], host + ' → ' + sito);
  }
});

test('imposta di soggiorno (14/11/2026, conferma del titolare): 1,50 € a notte dai 14 anni, minori di 14 esenti, al massimo 10 notti; il server ricalcola e il modulo ha gli stessi valori', async () => {
  assert.deepEqual([TASSA_PER_NOTTE, ETA_MINIMA_IMPOSTA, NOTTI_MASSIME_IMPOSTA], [1.5, 14, 10]);
  for (const [eta, atteso] of [[0, false], [3, false], [4, false], [13, false], [14, true], [15, true], [46, true], [NaN, false], [undefined, false]]) assert.equal(eSoggettoImposta(eta), atteso, String(eta));
  for (const [soggetti, notti, atteso] of [[1, 1, 1.5], [3, 3, 13.5], [2, 10, 30], [2, 11, 30], [2, 30, 30], [1, 14, 15], [0, 5, 0], [2, 0, 0], [1, '7', 10.5], [3, 'x', 0]]) assert.equal(totaleImposta(soggetti, notti), atteso, soggetti + ' ospiti, ' + notti + ' notti');
  // stessi valori nel modulo (checkin.js): una prova che li confronta, perché le due copie non divergano
  const src = fs.readFileSync(new URL('../public/checkin.js', import.meta.url), 'utf8');
  const m = /const TASSA_PER_NOTTE = ([\d.]+), ETA_MINIMA_IMPOSTA = (\d+), NOTTI_MASSIME_IMPOSTA = (\d+);/.exec(src);
  assert.ok(m, 'costanti dell\'imposta in checkin.js');
  assert.deepEqual([+m[1], +m[2], +m[3]], [TASSA_PER_NOTTE, ETA_MINIMA_IMPOSTA, NOTTI_MASSIME_IMPOSTA], 'modulo e server hanno la stessa regola');
  assert.ok(/eta >= ETA_MINIMA_IMPOSTA \? 'summary\.etaSoggetta'/.test(src) && /Math\.min\(numeroNotti, NOTTI_MASSIME_IMPOSTA\)/.test(src), 'il modulo usa le costanti (riepilogo e totale)');
  assert.ok(!/eta >= 4\b/.test(src), 'la vecchia soglia dei 4 anni non c\'è più nel modulo');
  // sul server, attraverso la creazione del pagamento: età il giorno del confronto, notti oltre la decima non si pagano
  const nato = anni => { const d = new Date(); d.setFullYear(d.getFullYear() - anni); d.setDate(d.getDate() - 2); return d.toISOString().slice(0, 10); };       // compiuti da due giorni
  const quasi = anni => { const d = new Date(); d.setFullYear(d.getFullYear() - anni); d.setDate(d.getDate() + 2); return d.toISOString().slice(0, 10); };      // li compie tra due giorni
  let creata = null;
  const fintoStripe = { checkout: { sessions: { create: async p => { creata = p; return { id: 'cs_test_x', url: 'https://checkout.stripe.invalid/x' }; } } } };
  const paga = async (nascite, notti) => {
    const d = Object.assign(checkinFamiglia(), { numeroNotti: notti, numeroOspiti: nascite.length, ospiti: nascite.map((n, i) => ({ numero: i + 1, isResponsabile: i === 0, nascita: n })) });
    const r = fintoRes(); await catturaLog(() => makePagamento(fintoStripe)(fintoReq('POST', d), r));
    return [r.statusCode, r.statusCode === 200 ? creata.line_items[0].price_data.unit_amount : r.body.error];
  };
  assert.deepEqual(await paga([nato(46), nato(14)], 3), [200, 900], 'a 14 anni compiuti si paga');
  assert.deepEqual(await paga([nato(46), quasi(14)], 3), [200, 450], 'a 13 anni (ne compie 14 tra due giorni) è esente');
  assert.deepEqual(await paga([nato(46), nato(12), nato(4), nato(1)], 2), [200, 300], 'bambini di 12, 4 e 1 anno esenti (prima si pagava dai 4)');
  assert.deepEqual(await paga([nato(46), nato(30)], 10), [200, 3000]);
  assert.deepEqual(await paga([nato(46), nato(30)], 14), [200, 3000], 'oltre 10 notti non si paga altro');
  assert.deepEqual(await paga([nato(46)], 30), [200, 1500]);
  assert.equal(creata.metadata.totale, '15', 'il totale nei metadati è quello tassato');
  assert.equal(creata.metadata.numeroNotti, '30', 'le notti del soggiorno restano quelle vere');
  // soli esenti (non può accadere: il responsabile ha almeno 18 anni): importo non valido, come prima per zero
  assert.deepEqual(await paga([nato(10), nato(5)], 3), [400, 'Importo non valido']);
});

test('pagamento: il numero di prenotazione verificato nel primo passo va nei metadati (sessione e pagamento) per l\'area clienti di La Columbera; senza verifica o non valido non c\'è', async () => {
  for (const [v, atteso] of [[' 558r te56 487a9 ', '558RTE56487A9'], ['HMSEDESZCW', 'HMSEDESZCW'], [6877180932, '6877180932'], ['M-ABC1234', 'M-ABC1234'],
    ['<b>x</b>', ''], ['ab', ''], ['A'.repeat(41), ''], [null, ''], [undefined, ''], [{ a: 1 }, ''], [['ABC123'], '']]) assert.equal(numeroPrenotazioneValido(v), atteso, String(v));
  let creata = null;
  const fintoStripe = { checkout: { sessions: { create: async p => { creata = p; return { id: 'cs_test_x', url: 'https://checkout.stripe.invalid/x' }; } } } };
  const d = checkinFamiglia();
  let r = fintoRes(); await catturaLog(() => makePagamento(fintoStripe)(fintoReq('POST', Object.assign({}, d, { numeroPrenotazione: '558r te56 487a9' })), r));
  assert.equal(r.statusCode, 200);
  assert.equal(creata.metadata.numeroPrenotazione, '558RTE56487A9'); assert.equal(creata.payment_intent_data.metadata.numeroPrenotazione, '558RTE56487A9');
  assert.equal(creata.metadata.dataCheckin, d.dataCheckin, 'resta un check-in (dataCheckin) anche con il numero');
  for (const altro of [undefined, '', '<script>']) {
    r = fintoRes(); await catturaLog(() => makePagamento(fintoStripe)(fintoReq('POST', Object.assign({}, d, { numeroPrenotazione: altro })), r));
    assert.equal(r.statusCode, 200); assert.ok(!('numeroPrenotazione' in creata.metadata) && !('numeroPrenotazione' in creata.payment_intent_data.metadata), String(altro));
  }
});

test('pagamento nella pagina (come sul sito di La Columbera): con la chiave pubblicabile la sessione è «elements» (API dahlia solo per questa chiamata), stessi importi e metadati; senza, o con chiavi di tipo diverso, la pagina di Stripe come prima', async () => {
  const chiamate = [];
  const fintoStripe = { checkout: { sessions: { create: async (p, o) => { chiamate.push({ p, o }); return p.ui_mode === 'elements' ? { id: 'cs_test_el', client_secret: 'cs_test_el_secret_x', url: null } : { id: 'cs_test_h', url: 'https://checkout.stripe.invalid/h' }; } } } };
  const d = Object.assign(checkinFamiglia(), { numeroPrenotazione: 'HMSEDESZCW', ui: 'elements', successUrl: 'https://spaceestate.github.io/Checkin/successo-pagamento.html?session_id={CHECKOUT_SESSION_ID}&temp_session=t1&lang=en', cancelUrl: 'https://spaceestate.github.io/Checkin/?canceled=true' });
  const ENV_EL = { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_PUBLISHABLE_KEY: 'pk_test_prova' };
  let r = fintoRes(); await catturaLog(() => makePagamento(fintoStripe, ENV_EL)(fintoReq('POST', d), r));
  assert.equal(r.statusCode, 200);
  const el = chiamate.pop();
  assert.deepEqual([r.body.clientSecret, r.body.publishableKey, r.body.sessionId, r.body.checkoutUrl], ['cs_test_el_secret_x', 'pk_test_prova', 'cs_test_el', undefined], 'la pagina riceve la chiave della sessione, non un indirizzo');
  assert.deepEqual(el.o, { apiVersion: '2026-08-26.dahlia' }, 'versione delle API dei campi nella pagina, solo per questa chiamata');
  assert.equal(el.p.ui_mode, 'elements');
  for (const k of ['success_url', 'cancel_url', 'locale', 'allow_promotion_codes']) assert.ok(!(k in el.p), k + ' non ammesso nella pagina');
  assert.equal(el.p.return_url, d.successUrl, 'se la banca porta su un\'altra pagina si torna alla pagina di successo');
  assert.equal(el.p.line_items[0].price_data.unit_amount, Math.round(r.body.totale * 100), 'importo ricalcolato dal server');
  assert.equal(el.p.metadata.dataCheckin, d.dataCheckin, 'resta un check-in (il webhook lo riconosce)');
  assert.equal(el.p.metadata.numeroPrenotazione, 'HMSEDESZCW'); assert.equal(el.p.payment_intent_data.metadata.numeroPrenotazione, 'HMSEDESZCW');
  assert.ok(el.p.expires_at - Math.floor(Date.now() / 1000) <= 1800, 'scade dopo 30 minuti');
  // senza chiave, con formato sbagliato o di tipo diverso (prova/reale), o se la pagina non la chiede: pagina di Stripe, come prima
  for (const [env, ui] of [[{ STRIPE_SECRET_KEY: 'sk_test_x' }, 'elements'], [{ STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_PUBLISHABLE_KEY: 'pk_live_x' }, 'elements'],
    [{ STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_PUBLISHABLE_KEY: 'chiave a caso' }, 'elements'], [ENV_EL, undefined]]) {
    r = fintoRes(); await catturaLog(() => makePagamento(fintoStripe, env)(fintoReq('POST', Object.assign({}, d, { ui })), r));
    const h = chiamate.pop();
    assert.equal(r.statusCode, 200); assert.equal(r.body.checkoutUrl, 'https://checkout.stripe.invalid/h'); assert.equal(r.body.clientSecret, undefined);
    assert.equal(h.p.ui_mode, undefined); assert.equal(h.o, undefined, 'versione delle API di sempre'); assert.equal(h.p.success_url, d.successUrl); assert.equal(h.p.locale, d.lingua || 'it');
  }
});

test('chiave pubblicabile: ok solo se ha il formato giusto ed è dello stesso tipo della chiave segreta', () => {
  assert.deepEqual(chiavePubblicabile({}), { pk: '', stato: 'manca' });
  assert.deepEqual(chiavePubblicabile({ STRIPE_PUBLISHABLE_KEY: 'sk_test_x' }), { pk: '', stato: 'formato' });
  assert.deepEqual(chiavePubblicabile({ STRIPE_SECRET_KEY: 'sk_live_x', STRIPE_PUBLISHABLE_KEY: 'pk_test_x' }), { pk: '', stato: 'tipo' });
  assert.deepEqual(chiavePubblicabile({ STRIPE_SECRET_KEY: 'rk_live_x', STRIPE_PUBLISHABLE_KEY: ' pk_live_abc ' }), { pk: 'pk_live_abc', stato: 'ok' });
});

test('check-in senza numero («Non ho il numero di prenotazione»): il numero si cerca nel foglio Prenotazioni per data di arrivo e appartamento e va nel pagamento; solo se la prenotazione possibile è una sola', async () => {
  const riga = (n, d, a, notti, stato) => ({ get: k => ({ 'Numero Prenotazione': n, 'Data Check-in': d, 'Appartamento': a, 'Numero Notti': notti, 'STATO': stato })[k] });
  const T = '"La Columbera - Torre, Appartamento con 2 camere da letto"', C = '"La Columbera - Corte, Appartamento con 1 camere da letto"';
  const rows = [riga('6397656355', '30/10/2026', T, '2', 'DA_VERIFICARE'), riga('5679231822', '26/10/2026', T, '4', 'CONFERMATA'), riga('5956862602', '27/11/2026', C, '2', 'ANNULLATA'),
    riga('111', '2026-12-10', T, '2', 'CONFERMATA'), riga('222', '10/12/2026', T, '5', 'CONFERMATA'), riga('', '01/12/2026', C, '3', '')];
  assert.equal(trovaPerDataEAppartamento(rows, '2026-10-30', 'La Columbera - Torre, Appartamento con 2 camere da letto', '2'), '6397656355', 'unica (anche «da verificare»)');
  assert.equal(trovaPerDataEAppartamento(rows, '2026-10-30', 'La Columbera - Corte', '2'), '', 'appartamento diverso');
  assert.equal(trovaPerDataEAppartamento(rows, '2026-10-30', 'La Columbera - Torre + La Columbera - Corte', '2'), '', 'tutti e due gli appartamenti: non si indovina');
  assert.equal(trovaPerDataEAppartamento(rows, '2026-11-27', 'Corte', '2'), '', 'annullata');
  assert.equal(trovaPerDataEAppartamento(rows, '2026-12-10', 'Torre', '3'), '', 'due possibili, notti diverse da entrambe');
  assert.equal(trovaPerDataEAppartamento(rows, '2026-12-10', 'Torre', '5'), '222', 'le notti scelgono (date in formati diversi nel foglio)');
  assert.equal(trovaPerDataEAppartamento(rows, '2026-12-01', 'Corte', '3'), '', 'riga senza numero');
  // nel pagamento: numero trovato nel foglio (numeroDa = foglio); se l'ospite l'ha verificato vale il suo e il foglio non si interroga
  let creata = null, cercate = 0;
  const fintoStripe = { checkout: { sessions: { create: async p => { creata = p; return { id: 'cs_test_x', url: 'https://checkout.stripe.invalid/x' }; } } } };
  const deps = { cercaNumero: async (d, a, n) => { cercate++; return trovaPerDataEAppartamento(rows, d, a, n); } };
  const d = Object.assign(checkinFamiglia(), { dataCheckin: '2026-10-30', appartamento: 'La Columbera - Torre, Appartamento con 2 camere da letto', numeroNotti: 2 });
  let r = fintoRes(); await catturaLog(() => makePagamento(fintoStripe, undefined, deps)(fintoReq('POST', d), r));
  assert.equal(r.statusCode, 200);
  assert.deepEqual([creata.metadata.numeroPrenotazione, creata.metadata.numeroDa, creata.payment_intent_data.metadata.numeroPrenotazione, cercate], ['6397656355', 'foglio', '6397656355', 1]);
  r = fintoRes(); await catturaLog(() => makePagamento(fintoStripe, undefined, deps)(fintoReq('POST', Object.assign({}, d, { numeroPrenotazione: 'HMSEDESZCW' })), r));
  assert.deepEqual([creata.metadata.numeroPrenotazione, creata.metadata.numeroDa, cercate], ['HMSEDESZCW', 'ospite', 1], 'numero dell\'ospite: il foglio non si interroga');
  // foglio che non risponde: si paga lo stesso, senza numero
  r = fintoRes(); await catturaLog(() => makePagamento(fintoStripe, undefined, { cercaNumero: async () => { throw new Error('giù'); } })(fintoReq('POST', d), r));
  assert.equal(r.statusCode, 200); assert.ok(!('numeroPrenotazione' in creata.metadata) && !('numeroDa' in creata.metadata));
});

test('pagamento: il numero scritto dall\'ospite si ricontrolla nel foglio Prenotazioni; se non c\'è (o è annullata) non va nel pagamento e si cerca per data e appartamento; foglio che non risponde: si tiene come prima', async () => {
  const riga = v => ({ get: k => v[k] });
  const rows = [riga({ 'Numero Prenotazione': 'HMSEDESZCW', STATO: 'CONFERMATA', 'Data Check-in': '2026-10-30', Appartamento: 'La Columbera - Torre', 'Numero Notti': '2' }),
    riga({ 'Numero Prenotazione': 'ANNUL123', STATO: 'ANNULLATA', 'Data Check-in': '2026-10-31', Appartamento: 'La Columbera - Torre', 'Numero Notti': '2' }),
    riga({ 'Numero Prenotazione': 'ALTRA999', STATO: 'CONFERMATA', 'Data Check-in': '2026-12-01', Appartamento: 'La Columbera - Torre', 'Numero Notti': '3' })];
  let creata = null, abbinamenti = 0, controlli = 0;
  const fintoStripe = { checkout: { sessions: { create: async p => { creata = p; return { id: 'cs_test_x', url: 'https://checkout.stripe.invalid/x' }; } } } };
  const deps = (over) => Object.assign({ numeroNelFoglio: async n => { controlli++; return !!cercaPrenotazione(rows, n); },
    cercaNumero: async (d, a, n) => { abbinamenti++; return trovaPerDataEAppartamento(rows, d, a, n); } }, over || {});
  const d = Object.assign(checkinFamiglia(), { dataCheckin: '2026-10-30', appartamento: 'La Columbera - Torre, Appartamento con 2 camere da letto', numeroNotti: 2 });
  const paga = async (extra, dd) => { const r = fintoRes(); await catturaLog(() => makePagamento(fintoStripe, undefined, dd)(fintoReq('POST', Object.assign({}, d, extra)), r)); assert.equal(r.statusCode, 200); return [creata.metadata.numeroPrenotazione, creata.metadata.numeroDa]; };
  // numero che c'è: vale, anche scritto a gruppi; il foglio non si interroga una seconda volta per l'abbinamento
  assert.deepEqual(await paga({ numeroPrenotazione: 'HMSEDESZCW' }, deps()), ['HMSEDESZCW', 'ospite']);
  assert.deepEqual([controlli, abbinamenti], [1, 0]);
  // numero di un'altra prenotazione che esiste: è sempre una prenotazione del foglio, vale (non si confronta con la data: la verifica del primo passo ha già bloccato i campi)
  assert.deepEqual(await paga({ numeroPrenotazione: 'ALTRA999' }, deps()), ['ALTRA999', 'ospite']);
  // numero inventato: non va nel pagamento; per data e appartamento si trova quello vero
  assert.deepEqual(await paga({ numeroPrenotazione: 'INVENTATO1' }, deps()), ['HMSEDESZCW', 'foglio']);
  assert.equal(abbinamenti, 1);
  // numero di una prenotazione annullata: come inventato (qui per data e appartamento non c'è nulla: nessun numero)
  assert.deepEqual(await paga({ numeroPrenotazione: 'ANNUL123', dataCheckin: '2026-10-31' }, deps()), [undefined, undefined]);
  // foglio che non risponde o dà errore: si tiene il numero dell'ospite, il pagamento non si blocca
  assert.deepEqual(await paga({ numeroPrenotazione: 'HMSEDESZCW' }, deps({ numeroNelFoglio: async () => null })), ['HMSEDESZCW', 'ospite']);
  assert.deepEqual(await paga({ numeroPrenotazione: 'HMSEDESZCW' }, deps({ numeroNelFoglio: async () => { throw new Error('giù'); } })), ['HMSEDESZCW', 'ospite']);
  // senza numero non si ricontrolla nulla
  const prima = controlli;
  await paga({}, deps());
  assert.equal(controlli, prima);
  // la lettura vera: foglio non configurato (nei test non ci sono le credenziali di Google) = numero tenuto, nessuna rete
  assert.deepEqual(await paga({ numeroPrenotazione: 'QUALSIASI1' }, undefined), ['QUALSIASI1', 'ospite']);
});

test('verifica prenotazione: il numero si trova anche scritto con spazi, punti o trattini e in minuscolo; prima vale la corrispondenza esatta', () => {
  const riga = n => ({ get: k => k === 'Numero Prenotazione' ? n : '' });
  const rows = [riga('558RTE56487A9'), riga(6877180932), riga('HM-ABC123'), riga('HMABC123')];
  for (const [n, i] of [['558RTE56487A9', 0], ['558r te56 487a9', 0], ['6877.180.932', 1], ['6877180932', 1], [' hm-abc123 ', 2], ['HMABC123', 3]]) assert.equal(cercaPrenotazione(rows, n), rows[i], n);
  for (const n of ['558RTE56487A', 'XX', '--']) assert.equal(cercaPrenotazione(rows, n), undefined, n);
  assert.equal(cercaPrenotazione(rows, 'hm abc123'), undefined, 'due righe possibili (HM-ABC123 e HMABC123): non si indovina');
});

// ---- Pagamento nella pagina, lato browser (checkin.js) ----
// La parte «PAGAMENTO NELLA PAGINA» di checkin.js si esegue in un contesto isolato con una pagina e uno Stripe.js finti: nessuna rete, nessun
// browser. Lo Stripe finto si comporta come le Checkout Sessions «elements»: senza email nella sessione la conferma non riesce.
const CHECKIN_JS = fs.readFileSync(new URL('../public/checkin.js', import.meta.url), 'utf8');
function paginaPagamento({ emailSessione = null, caricamento = 'ok', esitoConferma = 'ok', rifiutaEmail = false } = {}) {
  const els = new Map(), log = { conferme: [], email: [], redirect: null, paginaStripe: 0, fetch: 0 };
  const el = id => {
    if (!els.has(id)) {
      const cls = new Set(), attr = {};
      els.set(id, { id, hidden: id === 'pay-panel', textContent: '', innerHTML: '', disabled: false, value: '', required: false, onclick: null, _ascolti: {},
        classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle: (c, on) => (on ?? !cls.has(c)) ? cls.add(c) : cls.delete(c) },
        setAttribute: (k, v) => { attr[k] = String(v); }, getAttribute: k => (k in attr ? attr[k] : null), removeAttribute: k => { delete attr[k]; },
        addEventListener(ev, fn) { (this._ascolti[ev] = this._ascolti[ev] || []).push(fn); }, scrollIntoView() {}, focus() { log.focus = id; } });
    }
    return els.get(id);
  };
  const sessione = { email: emailSessione };
  const azioni = {
    getSession: () => ({ email: sessione.email, canConfirm: !!sessione.email }),
    updateEmail: async e => {
      log.email.push(e);
      if (rifiutaEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || ''))) return { type: 'error', error: { code: e ? 'invalidEmail' : 'incompleteEmail', message: 'Email non valida (Stripe)' } };
      sessione.email = e; return { type: 'success', session: azioni.getSession() };
    },
    confirm: async args => {
      log.conferme.push(args);
      if (esitoConferma === 'eccezione') throw new Error('rete');
      if (!sessione.email && !(args && args.email)) return { type: 'error', error: { code: 'missing_email' } };      // come Stripe: senza email non si paga
      if (esitoConferma === 'rifiutata') return { type: 'error', error: { message: 'La carta è stata rifiutata.' } };
      return { type: 'success', session: azioni.getSession() };
    }
  };
  const StripeFinto = (pk, opz) => {
    log.pk = pk; log.locale = opz && opz.locale;
    return { initCheckoutElementsSdk: o => { log.clientSecret = o.clientSecret; return {
      createPaymentElement: () => ({ on(ev, fn) { if (ev === 'ready') fn(); }, mount(sel) { log.mount = sel; }, destroy() {} }),
      loadActions: async () => caricamento === 'ok' ? { type: 'success', actions: azioni } : { type: 'error', error: { message: 'chiave di un altro account' } } }; } };
  };
  const ctx = {
    console: { log() {}, warn() {}, error() {} }, URL, JSON, Promise, Error, Object, String, Math, encodeURIComponent,
    setTimeout: () => 0, clearTimeout: () => {},
    window: { Stripe: StripeFinto, location: { href: 'https://spaceestate.github.io/Checkin/index.html' } },
    document: { getElementById: el, querySelector: () => null, addEventListener() {}, createElement: () => ({}), head: { appendChild() {} } },
    t: (k, p) => k + (p ? ' ' + JSON.stringify(p) : ''), getLingua: () => 'it', calcolaTotale: () => 13.5, numeroNotti: 3, showNotification: m => { log.notifica = m; },
    fetch: () => { log.fetch++; throw new Error('nessuna chiamata al server da qui'); }
  };
  ctx.window.location = { set href(u) { log.redirect = u; }, get href() { return 'https://spaceestate.github.io/Checkin/index.html'; } };
  vm.createContext(ctx);
  const i = CHECKIN_JS.indexOf('// === PAGAMENTO NELLA PAGINA'), j = CHECKIN_JS.indexOf('\nfunction gestisciRitornoStripe');
  assert.ok(i > 0 && j > i, 'sezione del pagamento nella pagina trovata in checkin.js');
  vm.runInContext(CHECKIN_JS.slice(i, j), ctx);
  const avvia = () => ctx.mostraPagamentoNellaPagina({ clientSecret: 'cs_test_el_secret_x', publishableKey: 'pk_test_prova', sessionId: 'cs_test_el', totale: 13.5 }, 'temp_1', async () => { log.paginaStripe++; });
  return { el, log, avvia, sessione };
}

test('pagamento nella pagina (browser), com\'era: campi di Stripe con la chiave e la lingua giuste, «Paga» conferma subito, a pagamento riuscito la pagina di successo; carta rifiutata o errore: messaggio e si può riprovare; se i campi non si caricano, la pagina di Stripe', async () => {
  // sessione con l'email già nota a Stripe: il flusso che c'era prima continua a funzionare uguale
  let p = paginaPagamento({ emailSessione: 'ospite@esempio.invalid' });
  await p.avvia();
  assert.equal(p.el('pay-panel').hidden, false); assert.equal(p.el('pay-amount').textContent, '€13.50');
  assert.deepEqual([p.log.pk, p.log.locale, p.log.clientSecret, p.log.mount], ['pk_test_prova', 'it', 'cs_test_el_secret_x', '#pay-element']);
  const btn = p.el('btn-paga-ora');
  assert.equal(btn.disabled, false, 'pulsante attivo quando i campi sono pronti');
  const clic = btn.onclick();
  assert.equal(p.log.conferme.length, 1, 'la conferma parte subito, dentro il tocco dell\'ospite (Apple Pay e Google Pay lo richiedono)');
  assert.equal(p.log.conferme[0].redirect, 'if_required');
  await clic;
  assert.equal(p.log.redirect, 'successo-pagamento.html?session_id=cs_test_el&temp_session=temp_1&lang=it');
  assert.equal(p.log.fetch, 0);

  p = paginaPagamento({ emailSessione: 'ospite@esempio.invalid', esitoConferma: 'rifiutata' });
  await p.avvia(); await p.el('btn-paga-ora').onclick();
  assert.equal(p.el('pay-err').textContent, 'La carta è stata rifiutata.', 'il messaggio di Stripe arriva all\'ospite');
  assert.equal(p.el('btn-paga-ora').disabled, false, 'si può riprovare'); assert.equal(p.log.redirect, null);

  p = paginaPagamento({ emailSessione: 'ospite@esempio.invalid', esitoConferma: 'eccezione' });
  await p.avvia(); await p.el('btn-paga-ora').onclick();
  assert.equal(p.el('pay-err').textContent, 'pay.errore'); assert.equal(p.el('btn-paga-ora').disabled, false);

  p = paginaPagamento({ caricamento: 'ko' });
  await p.avvia();
  assert.equal(p.log.paginaStripe, 1, 'campi non caricati: si passa alla pagina di Stripe'); assert.equal(p.log.conferme.length, 0);
});

test('pagamento nella pagina senza email nella sessione (il check-in non la chiede prima del pagamento): campo email nel riquadro, va solo a Stripe (updateEmail) prima della conferma; vuota, sbagliata o rifiutata da Stripe: messaggio e nessuna conferma', async () => {
  // sessione senza email, come la crea oggi il server del check-in: prima di questa correzione Stripe rifiutava ogni pagamento
  let p = paginaPagamento();
  await p.avvia();
  const campo = p.el('pay-email-campo'), input = p.el('pay-email'), btn = p.el('btn-paga-ora'), err = p.el('pay-err');
  assert.equal(campo.hidden, false, 'il campo email si vede');
  await btn.onclick();
  assert.deepEqual([p.log.conferme.length, p.log.email.length], [0, 0], 'email vuota: nessuna chiamata a Stripe');
  assert.equal(err.textContent, 'pay.emailManca'); assert.equal(input.getAttribute('aria-invalid'), 'true'); assert.equal(btn.disabled, false);
  assert.equal(p.log.focus, 'pay-email', 'dopo «Paga» il cursore va sul campo email');
  input.value = 'mario.rossi@';
  await btn.onclick();
  assert.equal(p.log.conferme.length, 0); assert.equal(err.textContent, 'pay.emailNonValida');
  input.oninput();
  assert.equal(input.getAttribute('aria-invalid'), null, 'scrivendo si toglie il segno di errore'); assert.equal(err.textContent, '');
  input.value = '  ospite@esempio.invalid ';
  await btn.onclick();
  assert.deepEqual(p.log.email, ['ospite@esempio.invalid'], 'prima l\'email a Stripe (senza spazi)');
  assert.equal(p.log.conferme.length, 1); assert.equal(p.sessione.email, 'ospite@esempio.invalid');
  assert.equal(p.log.redirect, 'successo-pagamento.html?session_id=cs_test_el&temp_session=temp_1&lang=it', 'il pagamento riesce');
  assert.equal(p.log.fetch, 0, 'l\'email va solo a Stripe, non al server del check-in');

  // email scritta e lasciata (change) prima di toccare «Paga»: salvata subito su Stripe, poi la conferma parte dentro il tocco, senza attese
  p = paginaPagamento(); await p.avvia();
  p.el('pay-email').value = 'ospite@';
  await p.el('pay-email').onchange();
  assert.deepEqual([p.el('pay-err').textContent, p.el('pay-email').getAttribute('aria-invalid'), p.log.focus, p.log.email.length], ['pay.emailNonValida', 'true', undefined, 0],
    'lasciando il campo con un\'email sbagliata: segno e messaggio, nessuna chiamata a Stripe, il cursore non torna indietro');
  p.el('pay-email').value = 'ospite@esempio.invalid'; p.el('pay-email').oninput();
  await p.el('pay-email').onchange();
  assert.deepEqual(p.log.email, ['ospite@esempio.invalid']);
  const clic = p.el('btn-paga-ora').onclick();
  assert.equal(p.log.conferme.length, 1, 'email già su Stripe: la conferma parte subito');
  await clic;
  assert.equal(p.log.email.length, 1, 'l\'email non si manda due volte'); assert.ok(p.log.redirect);

  // carta rifiutata dopo l'email: messaggio di Stripe; si riprova senza rimandare l'email
  p = paginaPagamento({ esitoConferma: 'rifiutata' }); await p.avvia();
  p.el('pay-email').value = 'ospite@esempio.invalid';
  await p.el('btn-paga-ora').onclick(); await p.el('btn-paga-ora').onclick();
  assert.equal(p.el('pay-err').textContent, 'La carta è stata rifiutata.'); assert.deepEqual([p.log.email.length, p.log.conferme.length], [1, 2]);

  // email che Stripe non accetta: messaggio sul campo, nessuna conferma
  p = paginaPagamento({ rifiutaEmail: true }); await p.avvia();
  p.el('pay-email').value = 'ospite@esempio.invalid';
  await p.el('btn-paga-ora').onclick();
  assert.equal(p.log.conferme.length, 0); assert.equal(p.el('pay-err').textContent, 'pay.emailNonValida');
  assert.equal(p.el('pay-email').getAttribute('aria-invalid'), 'true'); assert.equal(p.el('btn-paga-ora').disabled, false);

  // sessione che ha già l'email (customer_email): niente campo, come prima
  p = paginaPagamento({ emailSessione: 'ospite@esempio.invalid' }); await p.avvia();
  assert.equal(p.el('pay-email-campo').hidden, true);
});

test('campo email del pagamento: nella pagina (prima dei campi della carta, tipo email, completamento automatico) e testi in it/en/de', () => {
  const idx = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const campo = (idx.match(/<input[^>]*id="pay-email"[^>]*>/) || [''])[0];
  assert.ok(campo, 'campo email nel riquadro del pagamento');
  for (const a of ['type="email"', 'autocomplete="email"', 'required']) assert.ok(campo.includes(a), a);
  assert.ok(idx.indexOf('id="pay-email-campo"') > idx.indexOf('id="pay-panel"') && idx.indexOf('id="pay-email-campo"') < idx.indexOf('id="pay-element"'), 'nel riquadro, prima dei campi della carta');
  const ctx = { window: {}, document: { querySelectorAll: () => [], documentElement: {}, addEventListener() {} }, localStorage: undefined, console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL('../public/i18n.js', import.meta.url), 'utf8') + '\n;this.__UI = I18N_UI;', ctx);
  for (const l of ['it', 'en', 'de']) for (const k of ['pay.emailLabel', 'pay.emailNota', 'pay.emailManca', 'pay.emailNonValida'])
    assert.ok(typeof ctx.__UI[l][k] === 'string' && ctx.__UI[l][k].length > 0, l + ': ' + k);
});
