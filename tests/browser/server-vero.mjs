// tests/browser/server-vero.mjs — le funzioni VERE del server (cartella api/) per le prove del percorso completo nel browser, con Stripe,
// database, foglio ed email FINTI, in memoria. Nessuna rete, nessun servizio reale, nessun addebito.
// Servono le librerie di api/ (npm ci): si usa sulla copia di prova, vedi CLAUDE.md.
import '../setup-env.mjs';
import { makeHandler as pagamento } from '../../api/crea-pagamento-stripe.js';
import { makeHandler as sessione } from '../../api/get-session.js';
import { makeHandler as salva } from '../../api/salva-dati-temporanei.js';
import { elaboraCheckin } from '../../api/_elabora-checkin.js';
import { memStore, fintoReq, fintoRes, catturaLog, ENV_DRIVE } from '../helpers.mjs';

export const PAGINA_STRIPE = 'https://checkout.stripe.com/c/pay/';

// env: variabili del server in più (per esempio VERCEL_ENV); nellaPagina: con la chiave pubblicabile si paga nel modulo, senza sulla pagina di Stripe
export function serverVero({ env = {}, nellaPagina = false } = {}) {
  const ENV = Object.assign({ STRIPE_SECRET_KEY: 'sk_test_prova', VERCEL_ENV: 'production' },
    nellaPagina ? { STRIPE_PUBLISHABLE_KEY: 'pk_test_prova' } : {}, env);
  process.env.CODICE_CASSETTA_TORRE = '0001'; process.env.CODICE_CASSETTA_CORTE = '0002';      // codici inventati
  const store = memStore(Date.now), sessioni = new Map(), foglio = [], emailOspite = [], emailGestore = [];
  const stripe = { checkout: { sessions: {
    create: async p => {
      const id = 'cs_test_prova' + (sessioni.size + 1);
      sessioni.set(id, { id, richiesta: p, pagata: false });
      return p.ui_mode ? { id, client_secret: id + '_secret', url: null } : { id, url: PAGINA_STRIPE + id };
    },
    retrieve: async id => {
      const s = sessioni.get(id);
      if (!s) throw Object.assign(new Error('non esiste'), { code: 'resource_missing' });
      return { id, status: s.pagata ? 'complete' : 'open', payment_status: s.pagata ? 'paid' : 'unpaid', amount_total: s.richiesta.line_items[0].price_data.unit_amount,
        created: Math.floor(Date.now() / 1000), metadata: s.richiesta.metadata, customer_details: { email: 'ospite@esempio.invalid' } };
    }
  } } };
  const dipendenze = { store, env: Object.assign({ EMAIL_PROPRIETARIO: 'gestore@esempio.invalid', EMAIL_USER: 'mittente@esempio.invalid', EMAIL_PASSWORD: 'x', SHEET_ID: 'FOGLIO_FINTO' }, ENV_DRIVE, ENV), now: Date.now, log() {}, salvaSuSheet: async righe => { foglio.push(...righe); },
    inviaEmailOspite: async p => { emailOspite.push(p); return { success: true }; }, inviaEmailGestore: async p => { emailGestore.push(p); } };
  const funzioni = {
    'crea-pagamento-stripe': pagamento(stripe, ENV, { cercaNumero: async () => '', numeroNelFoglio: async () => true }),
    'get-session': sessione(stripe, { env: ENV, elabora: s => elaboraCheckin(s, dipendenze) }),
    'salva-dati-temporanei': salva({ store, env: ENV })
  };
  return { sessioni, foglio, emailOspite, emailGestore, salvataggi: store.sessioni, registri: store.registri,
    paga: id => { sessioni.get(id).pagata = true; },
    // risposta di una funzione vera a una chiamata della pagina; undefined = non è tra queste (risponde server-prova.cjs)
    async risposta(nome, corpo, indirizzo) {
      if (!funzioni[nome]) return undefined;
      const u = new URL(indirizzo), res = fintoRes();
      await catturaLog(() => funzioni[nome](fintoReq(nome === 'get-session' ? 'GET' : 'POST', corpo, { host: u.host }, Object.fromEntries(u.searchParams)), res));
      return { __status: res.statusCode, __body: res.body };
    } };
}

// La pagina di Stripe finta: due collegamenti, «Paga» e «Torna indietro», agli indirizzi ricevuti dal server.
export function paginaStripeFinta(server, id) {
  const p = server.sessioni.get(id).richiesta, esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return `<!doctype html><meta charset="utf-8"><title>Stripe finto</title><p>${p.line_items[0].price_data.unit_amount} centesimi, ${p.locale}</p>
<a id="paga" href="${esc(p.success_url.replace('{CHECKOUT_SESSION_ID}', id))}">Paga</a> <a id="annulla" href="${esc(p.cancel_url)}">Torna indietro</a>`;
}
