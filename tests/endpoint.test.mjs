// Test degli endpoint: webhook Stripe (firma), metadati Stripe, salvataggio temporaneo, pre-verifica, admin, pulizia.
// Stripe è usato SOLO in locale (firma del webhook calcolata con un segreto di prova, sessioni finte): nessuna chiamata reale.
import './setup-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { makeHandler as makeWebhook } from '../api/stripeWebhook.js';
import { makeHandler as makePagamento } from '../api/crea-pagamento-stripe.js';
import { makeHandler as makeSessione } from '../api/get-session.js';
import { makeHandler as makeSalva } from '../api/salva-dati-temporanei.js';
import { makeHandler as makeVerifica } from '../api/verifica-dati-alloggiati.js';
import { makeHandler as makeAdmin } from '../api/admin-alloggiati.js';
import { makeHandler as makeVerificaNumero, LIMITE_FALLITI } from '../api/verifica-prenotazione.js';
import { chiaveUguale, adminAutorizzato } from '../api/_admin-auth.js';
import { checkinIdDa } from '../api/_elabora-checkin.js';
import { makeDrive } from '../api/_drive.js';
import { SITO, anteprima } from '../api/_sito.js';
import { requireApi, memStore, fintoRes, fintoReq, checkinFamiglia, caricaTabelleOk, caricaTabelleKo, catturaLog, contieneSensibili, fintoJpeg, fintoPdf, dataUri, NOW, fintaDriveApi, ENV_DRIVE } from './helpers.mjs';

const Stripe = requireApi('stripe');
const stripeLocale = new Stripe('sk_test_finto_nessuna_chiamata');
const SEGRETO_WH = 'whsec_prova_locale';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function reqRaw(payload, headers) {
  const buf = Buffer.from(payload);
  return { method: 'POST', headers, async *[Symbol.asyncIterator]() { yield buf; } };
}

test('webhook: firma non valida → 400 e nessuna elaborazione; firma valida → elaborazione; errore temporaneo → 500 (retry Stripe)', async () => {
  let chiamate = 0, esito = 'completato';
  const h = makeWebhook({ stripe: stripeLocale, endpointSecret: SEGRETO_WH, store: memStore(), dipendenze: () => ({}) });
  const evento = JSON.stringify({ id: 'evt_finto', object: 'event', type: 'checkout.session.completed', data: { object: { id: 'cs_test_finto', payment_status: 'paid', metadata: { dataCheckin: '2026-11-05' } } } });      // sessione del check-in (le altre sono ignorate: vedi pagamenti.test.mjs)
  // elaborazione sostituita: qui si verifica solo il contratto del webhook
  const modulo = await import('../api/_elabora-checkin.js');
  assert.ok(modulo.elaboraCheckin);
  const hFinto = makeWebhook({ stripe: stripeLocale, endpointSecret: SEGRETO_WH, store: memStore(), dipendenze: () => ({
    store: { ottieniOCreaRegistro: async () => { chiamate++; if (esito === 'boom') throw new Error('x'); return {}; }, acquisisciLease: async () => esito !== 'in_corso', rilasciaLease: async () => {}, aggiornaRegistro: async () => {}, leggiDatiTemporanei: async () => null },
    env: {}, caricaTabelle: caricaTabelleOk, drive: {}, inviaEmailOspite: async () => {}, inviaEmailGestore: async () => {}
  }) });
  let r = fintoRes();
  await (await catturaLog(() => h(reqRaw(evento, { 'stripe-signature': 't=1,v1=abc' }), r))).v;
  assert.equal(r.statusCode, 400);
  r = fintoRes();
  await catturaLog(() => hFinto(reqRaw(evento, {}), r));
  assert.equal(r.statusCode, 400, 'senza header di firma');
  const firma = stripeLocale.webhooks.generateTestHeaderString({ payload: evento, secret: SEGRETO_WH });
  r = fintoRes();
  await catturaLog(() => hFinto(reqRaw(evento, { 'stripe-signature': firma }), r));
  assert.equal(r.statusCode, 200); assert.equal(chiamate, 1);
  esito = 'in_corso'; r = fintoRes();
  await catturaLog(() => hFinto(reqRaw(evento, { 'stripe-signature': firma }), r));
  assert.equal(r.statusCode, 500, 'evento in elaborazione altrove: Stripe ritenterà');
  esito = 'boom'; r = fintoRes();
  await catturaLog(() => hFinto(reqRaw(evento, { 'stripe-signature': firma }), r));
  assert.equal(r.statusCode, 500);
  const altro = JSON.stringify({ id: 'evt_2', object: 'event', type: 'payment_intent.created', data: { object: {} } });
  r = fintoRes(); const prima = chiamate;
  await catturaLog(() => hFinto(reqRaw(altro, { 'stripe-signature': stripeLocale.webhooks.generateTestHeaderString({ payload: altro, secret: SEGRETO_WH }) }), r));
  assert.equal(r.statusCode, 200); assert.equal(chiamate, prima, 'altri eventi ignorati come prima');
});

test('Stripe: metadati senza dati personali, importo invariato (ricalcolato dal server)', async () => {
  let creata = null;
  const fintoStripe = { checkout: { sessions: { create: async p => { creata = p; return { id: 'cs_test_x', url: 'https://checkout.stripe.invalid/x' }; } } } };
  const h = makePagamento(fintoStripe);
  const d = checkinFamiglia();
  // anche se il browser mandasse tutto (vecchia versione del frontend), i dati personali non finiscono in Stripe
  const body = Object.assign({}, d, { totale: 0.01, tempSessionId: 'temp_1762000000000_abc123', ospiti: d.ospiti.map(o => Object.assign({}, o)) });
  const r = fintoRes();
  const { righe } = await catturaLog(() => h(fintoReq('POST', body), r));
  assert.equal(r.statusCode, 200);
  assert.deepEqual(Object.keys(creata.metadata).sort(), ['appartamento', 'dataCheckin', 'lingua', 'numeroNotti', 'numeroOspiti', 'temp_session_id', 'timestamp', 'tipoGruppo', 'totale']);
  assert.deepEqual(contieneSensibili(JSON.stringify(creata)), []);
  // tutti e 3 gli ospiti hanno almeno 14 anni (46, 15 e 22): 3 × 3 notti × 1,50 € = 13,50 € (il totale 0,01 del client è ignorato)
  assert.equal(creata.line_items[0].price_data.unit_amount, 1350);
  assert.equal(creata.metadata.totale, '13.5');
  assert.deepEqual(contieneSensibili(righe.join('\n')), []);
});

test('get-session: nessun dato anagrafico nella risposta', async () => {
  const fintoStripe = { checkout: { sessions: { retrieve: async () => ({ id: 'cs_test_x', status: 'complete', payment_status: 'paid', amount_total: 1350,
    metadata: { dataCheckin: '2026-11-05', appartamento: 'La Columbera - Torre', numeroOspiti: '3', numeroNotti: '3', resp_nome: 'Ermenegilda', resp_cognome: 'Provaccia' } }) } } };
  const r = fintoRes();
  await catturaLog(() => makeSessione(fintoStripe)(fintoReq('GET', null, {}, { session_id: 'cs_test_x', lang: 'it' }), r));
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.responsabile, undefined); assert.equal(r.body.altriOspiti, undefined);
  assert.deepEqual(contieneSensibili(JSON.stringify(r.body)), []);
});

test('salvataggio temporaneo: solo campi necessari, immagini verificate, scadenza 2 h, niente sovrascritture, log puliti', async () => {
  const store = memStore();
  const h = makeSalva({ store, now: () => NOW });
  const d = checkinFamiglia();
  const inviato = Object.assign({}, d, { totale: 13.5, timestamp: 'x', campoExtra: 'da scartare',
    ospiti: d.ospiti.map(o => Object.assign({ eta: 40, email: 'qualcuno@esempio.invalid' }, o)),
    documenti: [{ ospiteNumero: 1, lato: 'fronte', nomeFile: 'documento_fronte', tipo: 'image/jpeg', base64: dataUri('image/jpeg', fintoJpeg()) }] });
  let r = fintoRes();
  const { righe } = await catturaLog(() => h(fintoReq('POST', { sessionId: 'temp_1762000000000_abc123', datiPrenotazione: inviato }), r));
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  const salvato = store.sessioni.get('temp_1762000000000_abc123');
  assert.equal(salvato.expires, NOW + 2 * 3600e3);
  assert.equal(salvato.data.campoExtra, undefined); assert.equal(salvato.data.totale, undefined);
  assert.equal(salvato.data.ospiti[0].email, undefined); assert.equal(salvato.data.ospiti[0].eta, undefined);
  assert.equal(salvato.data.documenti[0].nomeFile, undefined);
  assert.deepEqual(contieneSensibili(righe.join('\n') + JSON.stringify(r.body)), []);
  // stessa sessione: niente sovrascrittura
  r = fintoRes(); await catturaLog(() => h(fintoReq('POST', { sessionId: 'temp_1762000000000_abc123', datiPrenotazione: inviato }), r));
  assert.equal(r.statusCode, 409);
  const casi = [
    [{ sessionId: '../../x', datiPrenotazione: inviato }, 400],
    [{ sessionId: 'temp_1762000000001_a', datiPrenotazione: Object.assign({}, inviato, { documenti: [{ lato: 'fronte', base64: Buffer.from('GIF89a' + 'x'.repeat(300)).toString('base64') }] }) }, 400],
    [{ sessionId: 'temp_1762000000002_a', datiPrenotazione: Object.assign({}, inviato, { documenti: [{ lato: 'fronte', base64: fintoJpeg().toString('base64') }, { lato: 'retro', base64: fintoJpeg().toString('base64') }, { lato: 'retro', base64: fintoJpeg().toString('base64') }] }) }, 400],
    [{ sessionId: 'temp_1762000000003_a', datiPrenotazione: Object.assign({}, inviato, { documenti: [{ lato: 'fronte', base64: fintoJpeg(1100 * 1024).toString('base64') }] }) }, 400],
    [{ sessionId: 'temp_1762000000004_a', datiPrenotazione: Object.assign({}, inviato, { documenti: [{ lato: 'retro', base64: fintoPdf().toString('base64') }] }) }, 200]
  ];
  for (const [body, atteso] of casi) { r = fintoRes(); await catturaLog(() => h(fintoReq('POST', body), r)); assert.equal(r.statusCode, atteso, JSON.stringify(r.body)); }
  r = fintoRes(); await catturaLog(() => h(fintoReq('GET', null, {}, { sessionId: 'temp_1762000000000_abc123' }), r));
  assert.equal(r.statusCode, 405, 'il GET che restituiva i dati completi non esiste più');
});

test('pre-verifica Alloggiati: problemi correggibili restituiti, servizio non disponibile = non blocca', async () => {
  const d = checkinFamiglia(); d.ospiti[2].comune = 'Reggio Emilia';
  let r = fintoRes();
  const { righe } = await catturaLog(() => makeVerifica({ store: memStore(), env: {}, caricaTabelle: caricaTabelleOk, now: () => NOW })(fintoReq('POST', d), r));
  assert.equal(r.body.disponibile, true); assert.equal(r.body.ok, false);
  assert.equal(r.body.problemi[0].campo, 'comune'); assert.equal(r.body.problemi[0].ospite, 3);
  assert.deepEqual(contieneSensibili(righe.join('\n')), []);
  r = fintoRes();
  await catturaLog(() => makeVerifica({ store: memStore(), env: {}, caricaTabelle: caricaTabelleKo, now: () => NOW })(fintoReq('POST', checkinFamiglia()), r));
  assert.deepEqual(r.body, { disponibile: false });
});

test('admin: autenticazione, eliminazione TXT solo con conferma esplicita, scarico TXT quando Drive non è disponibile', async () => {
  const store = memStore(), api = fintaDriveApi();
  const drive = makeDrive({ env: ENV_DRIVE, fetch: api.fetch, getToken: async () => 't' });
  const env = Object.assign({ ADMIN_SECRET: 'segreto-admin-di-prova' }, ENV_DRIVE);
  const h = makeAdmin({ store, env, drive, caricaTabelle: caricaTabelleOk, now: () => NOW });
  const id = checkinIdDa('cs_test_admin');
  await store.ottieniOCreaRegistro({ checkinId: id, stripeSessionId: 'cs_test_admin', tempSessionId: 'temp_1762000000000_zz', dataArrivo: '2026-11-05' });
  await store.salvaDatiTemporanei('temp_1762000000000_zz', checkinFamiglia(), new Date(NOW + 3600e3));
  const up = await drive.caricaTxt({ nomeFile: 'a.txt', contenuto: 'X', checkinId: id });
  await store.aggiornaRegistro(id, { drive_file_id: up.fileId, txt_stato: 'salvato_drive' });
  const H = { 'x-admin-secret': 'segreto-admin-di-prova' };
  let r = fintoRes(); await h(fintoReq('POST', { azione: 'elenco' }, { 'x-admin-secret': 'sbagliato' }), r); assert.equal(r.statusCode, 401);
  r = fintoRes(); await h(fintoReq('GET', null, {}, { azione: 'elenco', key: 'segreto-admin-di-prova' }), r); assert.equal(r.statusCode, 401, 'segreto in URL non accettato');
  r = fintoRes(); await h(fintoReq('GET', null, H, { azione: 'elenco' }), r);
  assert.equal(r.statusCode, 200); assert.deepEqual(contieneSensibili(JSON.stringify(r.body)), []);
  r = fintoRes(); await h(fintoReq('POST', { azione: 'scarica-txt', checkinId: id }, H), r);
  assert.equal(r.statusCode, 200); assert.ok(r.body.txt.split('\r\n')[0].length === 168);
  r = fintoRes(); await h(fintoReq('POST', { azione: 'elimina-txt', checkinId: id }, H), r);
  assert.equal(r.statusCode, 400, 'senza conferma non si elimina'); assert.equal(api.files.size, 1);
  r = fintoRes(); await h(fintoReq('POST', { azione: 'elimina-txt', checkinId: id, conferma: 'RICEVUTA_VERIFICATA' }, H), r);
  assert.equal(r.statusCode, 200); assert.equal(api.files.size, 0);
  assert.match(r.body.nota, /NON ha verificato la ricevuta/);
  assert.ok(store.registri.get(id).drive_eliminato_at);
  r = fintoRes(); await h(fintoReq('POST', { azione: 'elimina-dati-temporanei', checkinId: id, conferma: 'ELIMINA' }, H), r);
  assert.equal(r.statusCode, 200); assert.equal(store.sessioni.size, 0);
  r = fintoRes(); await h(fintoReq('POST', { azione: 'scarica-txt', checkinId: id }, H), r);
  assert.equal(r.statusCode, 410);
});

test('admin: prove di configurazione di Drive e tabelle senza dati personali', async () => {
  const H = { 'x-admin-secret': 'segreto-admin-di-prova' };
  const env = Object.assign({ ADMIN_SECRET: 'segreto-admin-di-prova' }, ENV_DRIVE);
  const api = fintaDriveApi();
  let h = makeAdmin({ store: memStore(), env, drive: makeDrive({ env: ENV_DRIVE, fetch: api.fetch, getToken: async () => 't' }), caricaTabelle: caricaTabelleOk, now: () => NOW });
  let r = fintoRes(); await h(fintoReq('POST', { azione: 'prova-drive' }, H), r);
  assert.equal(r.body.ok, true); assert.equal(api.files.size, 0, 'file di prova eliminato');
  assert.equal(api.log.filter(l => l.metodo === 'POST').length, 1);
  const api2 = fintaDriveApi({ quota: true });
  h = makeAdmin({ store: memStore(), env, drive: makeDrive({ env: ENV_DRIVE, fetch: api2.fetch, getToken: async () => 't' }), caricaTabelle: caricaTabelleKo, now: () => NOW });
  r = fintoRes(); await h(fintoReq('POST', { azione: 'prova-drive' }, H), r);
  assert.equal(r.body.ok, false); assert.match(r.body.suggerimento, /Drive condiviso/);
  r = fintoRes(); await h(fintoReq('POST', { azione: 'prova-tabelle' }, H), r);
  assert.equal(r.body.ok, false);
  h = makeAdmin({ store: memStore(), env: { ADMIN_SECRET: 'segreto-admin-di-prova' }, drive: {}, caricaTabelle: caricaTabelleOk, now: () => NOW });
  r = fintoRes(); await h(fintoReq('POST', { azione: 'prova-drive' }, H), r);
  assert.equal(r.body.ok, false); assert.equal(r.body.esito, 'Drive non configurato');
  r = fintoRes(); await h(fintoReq('POST', { azione: 'prova-tabelle' }, H), r);
  assert.equal(r.body.ok, true); assert.equal(r.body.italiaRiconosciuta, true);
});

test('admin: l\'azione prova-pdf non esiste più (il PDF di riepilogo non si crea, 14/11/2026)', async () => {
  const H = { 'x-admin-secret': 'segreto-admin-di-prova' };
  const h = makeAdmin({ store: memStore(), env: { ADMIN_SECRET: 'segreto-admin-di-prova', BROWSERLESS_API_TOKEN: 'finto' }, drive: {}, caricaTabelle: caricaTabelleOk, now: () => NOW });
  const r = fintoRes(); await h(fintoReq('POST', { azione: 'prova-pdf' }, H), r);
  assert.equal(r.statusCode, 400); assert.ok(!r.body.azioni.includes('prova-pdf'), 'elenco delle azioni senza prova-pdf');
});

test('pulizia programmata: CRON_SECRET rispettata, scaduti eliminati, registri con TXT ancora su Drive conservati', async () => {
  let t = NOW;
  const store = memStore(() => t);
  await store.salvaDatiTemporanei('temp_1_a', { x: 1 }, new Date(NOW + 1000));
  await store.salvaDatiTemporanei('temp_2_a', { x: 1 }, new Date(NOW + 3600e3 * 10));
  await store.ottieniOCreaRegistro({ checkinId: 'ckaaaaaaaaaaaaaaaa', stripeSessionId: 'cs_a' });
  await store.ottieniOCreaRegistro({ checkinId: 'ckbbbbbbbbbbbbbbbb', stripeSessionId: 'cs_b' });
  await store.aggiornaRegistro('ckbbbbbbbbbbbbbbbb', { drive_file_id: 'FILEID00000001' });
  const h = makeAdmin({ store, env: { CRON_SECRET: 'cron-prova', ADMIN_SECRET: 'segreto-admin-di-prova' }, drive: {}, caricaTabelle: caricaTabelleOk });
  let r = fintoRes(); await catturaLog(() => h(fintoReq('GET', null, {}), r)); assert.equal(r.statusCode, 401);
  t = NOW + 31 * 864e5;
  r = fintoRes(); await catturaLog(() => h(fintoReq('GET', null, { authorization: 'Bearer cron-prova' }), r));
  assert.equal(r.statusCode, 200);
  assert.equal(store.sessioni.size, 0);
  assert.deepEqual([...store.registri.keys()], ['ckbbbbbbbbbbbbbbbb'], 'il registro di un TXT non ancora eliminato da Drive resta come promemoria');
});

test('verifica del numero: una prenotazione annullata non si verifica (come non trovata, e conta tra i tentativi falliti); una riprenotata con lo stesso numero vale quella attiva', async () => {
  const riga = v => ({ get: k => v[k] });
  const base = { 'Data Check-in': '2026-12-20', 'Appartamento': 'La Columbera - Torre', 'Numero Ospiti': '2', 'Numero Notti': '2' };
  const r0 = extra => riga(Object.assign({}, base, extra));
  const righe = [r0({ 'Numero Prenotazione': 'ANN111', STATO: 'ANNULLATA' }), r0({ 'Numero Prenotazione': 'ATT222', STATO: 'DA VERIFICARE' }),
    r0({ 'Numero Prenotazione': 'DUE333', STATO: ' annullata ' }), r0({ 'Numero Prenotazione': 'DUE333', STATO: 'CONFERMATA', 'Numero Notti': '4' }), r0({ 'Numero Prenotazione': 'SENZA4' })];
  const store = memStore(), h = makeVerificaNumero({ leggiRighe: async () => righe, store });
  const chiama = async numero => { const r = fintoRes(); await catturaLog(() => h(fintoReq('POST', { numeroPrenotazione: numero }, { 'x-forwarded-for': '203.0.113.7' }), r)); return r; };
  let r = await chiama('ANN111');
  assert.equal(r.statusCode, 404); assert.equal(r.body.found, false, 'annullata: come un numero che non c\'è');
  assert.equal((await chiama('ann 111')).statusCode, 404, 'anche scritta con lo spazio e in minuscolo');
  assert.equal((await store.tentativiFalliti([...store.tentativi.keys()][0])), 2, 'i tentativi con numeri annullati contano come falliti');
  for (const [numero, notti] of [['ATT222', 2], ['SENZA4', 2], ['DUE333', 4]]) { r = await chiama(numero); assert.equal(r.statusCode, 200, numero); assert.equal(r.body.dati.numeroNotti, notti, numero); }
});

test('verifica del numero: niente numero né dati nei log, niente dettagli interni, tentativi falliti limitati per IP', async () => {
  const riga = v => ({ get: k => v[k] });
  const righe = [riga({ 'Numero Prenotazione': '6877180932', 'Data Check-in': '2026-11-05', 'Appartamento': 'La Columbera - Torre', 'Numero Ospiti': '3', 'Numero Notti': '2' })];
  const store = memStore();
  const h = makeVerificaNumero({ leggiRighe: async () => righe, store });
  const chiama = async (numero, ip) => { const r = fintoRes(); const { righe: log } = await catturaLog(() => h(fintoReq('POST', { numeroPrenotazione: numero }, { 'x-forwarded-for': ip || '203.0.113.7' }), r)); return { r, log: log.join('\n') }; };
  // trovata: dati come prima (anche scritto come lo mostra Booking), nessun dato nei log
  let { r, log } = await chiama('6877.180.932');
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.body.dati, { numeroPrenotazione: '6877180932', dataCheckin: '2026-11-05', appartamento: 'La Columbera - Torre', numeroOspiti: 3, numeroNotti: 2, tipoGruppo: null });
  for (const v of ['6877180932', '6877.180.932', '2026-11-05', 'Torre']) assert.ok(!log.includes(v), 'nei log: ' + v);
  // non trovata: 404 come prima, il numero provato non va nei log
  ({ r, log } = await chiama('ABC999'));
  assert.equal(r.statusCode, 404); assert.equal(r.body.found, false); assert.ok(!log.includes('ABC999'));
  // l'IP in chiaro non si salva
  assert.ok([...store.tentativi.keys()].every(k => /^verifica:[0-9a-f]{24}$/.test(k) && !k.includes('203.0.113.7')));
  // dopo LIMITE_FALLITI.max tentativi falliti lo stesso IP riceve 429, anche con il numero giusto; un altro IP no
  for (let i = 1; i < LIMITE_FALLITI.max; i++) assert.equal((await chiama('ABC' + i)).r.statusCode, 404);
  ({ r } = await chiama('6877180932'));
  assert.equal(r.statusCode, 429); assert.equal(r.body.found, false); assert.ok(r.headers['retry-after']);
  assert.equal((await chiama('6877180932', '198.51.100.9')).r.statusCode, 200);
  // le verifiche riuscite non consumano tentativi
  const store2 = memStore(), h2 = makeVerificaNumero({ leggiRighe: async () => righe, store: store2 });
  for (let i = 0; i < LIMITE_FALLITI.max + 5; i++) { const x = fintoRes(); await catturaLog(() => h2(fintoReq('POST', { numeroPrenotazione: '6877180932' }, {}), x)); assert.equal(x.statusCode, 200); }
  // contatore guasto o lento: la verifica funziona lo stesso (non si blocca mai un ospite per colpa del contatore)
  for (const guasto of [{ tentativiFalliti: async () => { throw new Error('db giù'); }, registraTentativoFallito: async () => { throw new Error('db giù'); } },
    { tentativiFalliti: () => new Promise(() => {}), registraTentativoFallito: () => new Promise(() => {}) }]) {
    const h3 = makeVerificaNumero({ leggiRighe: async () => righe, store: guasto, attesaMs: 50 });
    for (const [num, atteso] of [['6877180932', 200], ['ZZZ000', 404]]) { const x = fintoRes(); await catturaLog(() => h3(fintoReq('POST', { numeroPrenotazione: num }, {}), x)); assert.equal(x.statusCode, atteso); }
  }
  // foglio non raggiungibile: 500 senza il messaggio interno, né nella risposta né nei log
  const h4 = makeVerificaNumero({ leggiRighe: async () => { const e = new Error('dettaglio-interno-segreto'); e.code = 'ECONNRESET'; throw e; }, store });
  const x = fintoRes(); const { righe: l4 } = await catturaLog(() => h4(fintoReq('POST', { numeroPrenotazione: '6877180932' }, { 'x-forwarded-for': '192.0.2.1' }), x));
  assert.equal(x.statusCode, 500); assert.ok(!JSON.stringify(x.body).includes('dettaglio-interno-segreto')); assert.ok(!l4.join(' ').includes('dettaglio-interno-segreto'));
  // richieste non valide: come prima
  const y = fintoRes(); await h(fintoReq('POST', {}, {}), y); assert.equal(y.statusCode, 400);
  const z = fintoRes(); await h(fintoReq('GET', null, {}), z); assert.equal(z.statusCode, 405);
});

test('endpoint di diagnosi: chiave confrontata a tempo costante, intestazione o ?key= come prima, chiave sbagliata o mancante = 401', async () => {
  assert.equal(chiaveUguale('segreto-lungo', 'segreto-lungo'), true);
  for (const [r, a] of [['segreto-lungo', 'segreto-lung'], ['', ''], [undefined, 'x'], ['x', undefined], ['x', '']]) assert.equal(chiaveUguale(r, a), false);
  const env = { ADMIN_SECRET: 'chiave-admin-di-prova' };
  assert.equal(adminAutorizzato(fintoReq('GET', null, { 'x-admin-secret': 'chiave-admin-di-prova' }), env), true);
  assert.equal(adminAutorizzato(fintoReq('GET', null, {}, { key: 'chiave-admin-di-prova' }), env), true, '?key= continua a funzionare');
  assert.equal(adminAutorizzato(fintoReq('GET', null, { 'x-admin-secret': 'sbagliata' }), env), false);
  assert.equal(adminAutorizzato({ method: 'GET', headers: {} }, env), false, 'senza query: nessun errore, non autorizzato');
  assert.equal(adminAutorizzato(fintoReq('GET', null, {}), {}), false, 'ADMIN_SECRET non impostata: mai autorizzato');
  const prima = process.env.ADMIN_SECRET; process.env.ADMIN_SECRET = 'chiave-admin-di-prova';
  try {
    for (const f of ['test-email.js', 'diagnose-missing-emails.js', 'check-webhook-config.js', 'retry-email-from-stripe.js']) {
      const h = (await import('../api/' + f)).default;
      for (const [headers, query] of [[{}, {}], [{ 'x-admin-secret': 'sbagliata' }, {}], [{}, { key: 'sbagliata' }]]) {
        const r = fintoRes(); await catturaLog(() => h(fintoReq('GET', null, headers, query), r));
        assert.equal(r.statusCode, 401, f + ' ' + JSON.stringify([headers, query]));
      }
      const s = fs.readFileSync(path.join(root, 'api', f), 'utf8');
      assert.ok(s.includes('adminAutorizzato(req)') && !/!==\s*process\.env\.ADMIN_SECRET/.test(s), f + ': confronto a tempo costante');
    }
  } finally { if (prima === undefined) delete process.env.ADMIN_SECRET; else process.env.ADMIN_SECRET = prima; }
  // la diagnosi non usa più il GET dei dati temporanei (tolto per la privacy): legge il registro tecnico
  const d = fs.readFileSync(path.join(root, 'api', 'diagnose-missing-emails.js'), 'utf8');
  assert.ok(!/salva-dati-temporanei\?sessionId/.test(d) && d.includes('pgStore.leggiRegistro('));
  // la chiave interna di invia-email-ospite: stesso confronto
  assert.ok(fs.readFileSync(path.join(root, 'api', 'invia-email-ospite.js'), 'utf8').includes('chiaveUguale(secretRicevuto, secretAtteso)'));
});

test('anteprime di Vercel (hanno le chiavi vere): da lì non si registra un check-in, non si crea un pagamento, non si elabora un pagamento; dal sito pubblicato sì', async () => {
  // [VERCEL_ENV, nome aperto, è un'anteprima?]; VERCEL_ENV manca se il progetto non espone le variabili di sistema: allora decide il nome
  const casi = [['production', 'checkin-six-coral.vercel.app', false], ['production', 'checkin-git-main-prova.vercel.app', false], ['preview', 'checkin-abc123-prova.vercel.app', true], ['development', 'localhost', true],
    ['preview', 'checkin-six-coral.vercel.app', true], [undefined, 'checkin-six-coral.vercel.app', false], [undefined, 'checkin-git-prova-prova.vercel.app', true], [undefined, 'checkin.esempio.it', false], [undefined, undefined, false]];
  for (const [VERCEL_ENV, host, attesa] of casi) {
    const env = VERCEL_ENV ? { VERCEL_ENV } : {}, testate = host ? { host } : {}, caso = VERCEL_ENV + ' ' + host;
    assert.equal(anteprima({ headers: testate }, env), attesa, caso);
    let salvati = 0, sessioni = 0, elaborati = 0;
    const store = Object.assign(memStore(), { salvaDatiTemporanei: async () => { salvati++; return 'ok'; } });
    const d = checkinFamiglia();
    let r = fintoRes(); await catturaLog(() => makeSalva({ store, env })(fintoReq('POST', { sessionId: 'temp_1762000000000_abc123', datiPrenotazione: d }, testate), r));
    assert.deepEqual([r.statusCode, salvati], attesa ? [403, 0] : [200, 1], 'salvataggio · ' + caso);
    if (attesa) assert.deepEqual([r.body.codice, r.body.sito], ['anteprima', 'https://checkin-six-coral.vercel.app'], 'la pagina sa che cosa dire all\'ospite e dove mandarlo');
    const stripeFinto = { checkout: { sessions: { create: async () => { sessioni++; return { id: 'cs_test_x', url: 'https://checkout.stripe.invalid/x' }; },
      retrieve: async () => ({ id: 'cs_test_x', status: 'complete', payment_status: 'paid', amount_total: 600, created: Math.floor(Date.now() / 1000), metadata: { dataCheckin: '2026-11-05', appartamento: 'La Columbera - Torre', numeroOspiti: '2', numeroNotti: '2', totale: '6' } }) } } };
    r = fintoRes(); await catturaLog(() => makePagamento(stripeFinto, env)(fintoReq('POST', d, testate), r));
    assert.deepEqual([r.statusCode, sessioni], attesa ? [403, 0] : [200, 1], 'pagamento · ' + caso);
    r = fintoRes(); await catturaLog(() => makeSessione(stripeFinto, { env, elabora: async () => { elaborati++; return { esito: 'completato' }; } })(fintoReq('GET', undefined, testate, { session_id: 'cs_test_x', elabora: '1' }), r));
    assert.deepEqual([r.statusCode, elaborati], attesa ? [403, 0] : [200, 1], 'elaborazione · ' + caso);
    // guardare si può: i dati di un pagamento già fatto, senza elaborarlo
    r = fintoRes(); await catturaLog(() => makeSessione(stripeFinto, { env })(fintoReq('GET', undefined, testate, { session_id: 'cs_test_x' }), r));
    assert.deepEqual([r.statusCode, r.body.numeroOspiti], [200, '2'], 'lettura · ' + caso);
  }
  // anche la ripetizione amministrativa si ferma; la verifica della prenotazione no (legge soltanto il foglio), e il webhook lo protegge la firma di Stripe
  const legge = f => fs.readFileSync(path.join(root, 'api', f), 'utf8');
  assert.match(legge('retry-email-from-stripe.js'), /if \(rifiutaAnteprima\(req, res\)\) return;\n\n  try \{/);
  for (const f of ['verifica-prenotazione.js', 'verifica-dati-alloggiati.js', 'stripeWebhook.js']) assert.ok(!/rifiutaAnteprima/.test(legge(f)), f);
});

test('indirizzi in un posto solo (api/_sito.js): il vecchio (GitHub Pages) resta ammesso per chi aveva il modulo aperto; nessun\'altra funzione ne scrive uno suo', async () => {
  const r = fintoRes(); await catturaLog(() => makeSalva({ store: memStore(), env: {} })(fintoReq('OPTIONS', undefined, { origin: 'https://spaceestate.github.io' }), r));
  assert.deepEqual([r.statusCode, r.headers['access-control-allow-origin'], r.headers['access-control-allow-methods'], r.headers['access-control-allow-headers']], [200, 'https://spaceestate.github.io', 'POST, OPTIONS', 'Content-Type, Accept']);
  assert.equal(SITO, 'https://checkin-six-coral.vercel.app');
  for (const f of fs.readdirSync(path.join(root, 'api')).filter(f => f.endsWith('.js') && f !== '_sito.js')) {
    const testo = fs.readFileSync(path.join(root, 'api', f), 'utf8');
    assert.ok(!/github\.io/.test(testo), f + ': vecchio indirizzo');
    assert.ok(!/process\.env\.VERCEL_URL/.test(testo), f + ': l\'indirizzo della singola pubblicazione non risponde se si accende la protezione di Vercel');
  }
});

test('Vercel Hobby: al massimo 12 funzioni nella cartella api/ (file senza "_")', () => {
  const funzioni = fs.readdirSync(path.join(root, 'api')).filter(f => f.endsWith('.js') && !f.startsWith('_'));
  assert.ok(funzioni.length <= 12, funzioni.length + ' funzioni: ' + funzioni.join(', '));
  const cron = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')).crons.map(c => c.path.replace(/^\/api\//, '') + '.js');
  assert.ok(cron.every(c => funzioni.includes(c)), 'il cron punta a una funzione esistente');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')).regions, ['fra1'], 'funzioni a Francoforte, come il database Neon');
});

test('vecchio endpoint PDF rimosso; nessun servizio esterno per il PDF (né modulo, né Browserless); foglio Google solo da _sheet-checkin.js', () => {
  assert.equal(fs.existsSync(path.join(root, 'api', 'genera-pdf-email.js')), false);
  assert.equal(fs.existsSync(path.join(root, 'api', '_pdf-riepilogo.js')), false, '14/11/2026: il PDF di riepilogo non si crea più');
  const api = fs.readdirSync(path.join(root, 'api')).filter(f => f.endsWith('.js')).map(f => [f, fs.readFileSync(path.join(root, 'api', f), 'utf8')]);
  for (const [f, s] of api) {
    const codice = s.replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/browserless|genera-pdf-email['"`]|_pdf-riepilogo|generaPdf/i.test(codice), f + ': riferimento a Browserless, al PDF di riepilogo o al vecchio endpoint');
    if (!['verifica-prenotazione.js', '_sheet-checkin.js'].includes(f)) assert.ok(!/google-spreadsheet|addRows?\(/.test(s), f + ': scrittura su Google Sheets');
  }
  const wh = fs.readFileSync(path.join(root, 'api', 'stripeWebhook.js'), 'utf8');
  assert.ok(!/saveToGoogleSheets/.test(wh));
});

test('il TXT non viene mai presentato come inviato o accettato', () => {
  const testi = ['_elabora-checkin.js', '_email-gestore.js', '_drive.js', 'admin-alloggiati.js', 'retry-email-from-stripe.js'].map(f => fs.readFileSync(path.join(root, 'api', f), 'utf8')).join('\n');
  assert.ok(!/txt_stato:\s*'(inviato|accettato|ricevuta)/.test(testi));
  assert.ok(!/['"](inviato|accettato)['"]/.test(testi));
});
