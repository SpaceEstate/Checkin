// api/_sito.js — indirizzi del check-in e blocco delle anteprime, in un posto solo.
//
// Il check-in sta su Vercel: le pagine chiamano il proprio server (/api/…) e per questo non serve nessun permesso tra siti diversi (CORS).
export const SITO = 'https://checkin-six-coral.vercel.app';

// Vecchio indirizzo (GitHub Pages), oggi solo pagine di rimando. Resta ammesso per gli ospiti che avevano il modulo aperto lì al momento
// del passaggio a Vercel: devono poter finire il check-in e tornare dal pagamento (il rimando conserva la sessione).
const VECCHIA_ORIGINE = 'https://spaceestate.github.io';

export function permessi(res, metodi, testate = 'Content-Type') {
  res.setHeader('Access-Control-Allow-Origin', VECCHIA_ORIGINE);
  res.setHeader('Access-Control-Allow-Methods', metodi);
  res.setHeader('Access-Control-Allow-Headers', testate);
}

const nomeSito = req => { const h = String((req && req.headers && req.headers.host) || '').toLowerCase(); return /^[a-z0-9.-]+$/.test(h) ? h : ''; };

// Dopo il pagamento (o l'annullamento) Stripe riporta l'ospite all'indirizzo ricevuto dal browser: quello da cui è partito. Si accettano solo
// indirizzi del check-in, altrimenti chiunque potrebbe creare una sessione che rimanda a un sito qualsiasi: quello ufficiale, quello a cui
// è arrivata questa stessa richiesta (gli altri nomi che Vercel dà al sito pubblicato) e il vecchio.
export function urlAmmesso(u, req) {
  if (typeof u !== 'string' || u.length > 2000) return false;
  const qui = nomeSito(req);
  return [SITO + '/', VECCHIA_ORIGINE + '/Checkin/', ...(qui ? ['https://' + qui + '/'] : [])].some(p => u.startsWith(p));
}

// Le anteprime che Vercel crea per ogni modifica usano le chiavi vere: Stripe, database, foglio, email. Da lì si può guardare il modulo e
// cercare una prenotazione, ma non registrare un check-in né creare un pagamento.
// VERCEL_ENV vale «production» per il sito pubblicato e «preview» per le anteprime. Se il progetto non la espone decide il nome aperto: è
// un'anteprima ogni *.vercel.app diverso da quello ufficiale.
export function anteprima(req, env = process.env) {
  if (env.VERCEL_ENV) return env.VERCEL_ENV !== 'production';
  const qui = nomeSito(req);
  return qui.endsWith('.vercel.app') && 'https://' + qui !== SITO;
}
export function rifiutaAnteprima(req, res, env = process.env) {
  if (!anteprima(req, env)) return false;
  res.status(403).json({ error: 'Anteprima del sito: da qui non si registrano check-in né pagamenti', codice: 'anteprima', sito: SITO });
  return true;
}
