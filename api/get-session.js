import Stripe from "stripe";
import { eSessioneCheckin } from "./_sessione-checkin.js";
import { permessi, rifiutaAnteprima } from "./_sito.js";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// Testi guest-facing in IT/EN/DE. Il valore di "appartamento" (e quindi
// "nome": Torre/Corte, nomi propri) resta sempre quello italiano: qui si
// traduce solo la descrizione mostrata all'ospite sulla pagina di successo.
const TESTI = {
  it: {
    fallback: 'Codice non disponibile, contatta il proprietario',
    corte: 'Appartamento con 1 camera da letto',
    torre: 'Appartamento con 2 camere da letto'
  },
  en: {
    fallback: 'Code not available, please contact the owner',
    corte: 'Apartment with 1 bedroom',
    torre: 'Apartment with 2 bedrooms'
  },
  de: {
    fallback: 'Code nicht verfügbar, bitte kontaktieren Sie den Eigentümer',
    corte: 'Wohnung mit 1 Schlafzimmer',
    torre: 'Wohnung mit 2 Schlafzimmern'
  }
};

function testiLingua(lang) {
  return TESTI[lang] || TESTI.it;
}

// Codici cassetta: letti SOLO qui, lato server, e restituiti solo dopo aver
// verificato che il pagamento sia "paid" (vedi sotto). Prima erano scritti in
// chiaro nel frontend pubblico — chiunque poteva leggerli senza pagare.
function determinaCodiciCassetta(appartamento, lang) {
  const T = testiLingua(lang);
  const fallback = [{ codice: null, nome: 'N/A', descrizione: T.fallback }];
  if (!appartamento) return fallback;

  const appartamentoLower = appartamento.toLowerCase();
  const codici = [];

  if (appartamentoLower.includes('corte')) {
    codici.push({
      codice: process.env.CODICE_CASSETTA_CORTE || null,
      nome: 'Corte',
      descrizione: T.corte
    });
  }

  if (appartamentoLower.includes('torre')) {
    codici.push({
      codice: process.env.CODICE_CASSETTA_TORRE || null,
      nome: 'Torre',
      descrizione: T.torre
    });
  }

  return codici.length > 0 ? codici : fallback;
}

// Elaborazione del check-in (la stessa del webhook). Caricata solo quando serve: get-session resta leggero per le chiamate normali.
async function elaboraProduzione(session) {
  const { elaboraCheckin } = await import("./_elabora-checkin.js");
  const { dipendenzeProduzione } = await import("./stripeWebhook.js");
  return elaboraCheckin(session, dipendenzeProduzione("gs_" + Date.now()));
}

// La pagina di successo chiede l'elaborazione a ogni apertura (?elabora=1). È una rete di sicurezza per i primi giorni: Stripe ritenta
// il webhook per circa tre giorni. Oltre GIORNI_RIELABORAZIONE dalla creazione della sessione non si elabora più nulla: il registro
// tecnico si cancella dopo 30 giorni (_pulizia.js) e, riaprendo la pagina più tardi, l'elaborazione ripartiva da capo e l'ospite
// riceveva di nuovo l'email di benvenuto.
export const GIORNI_RIELABORAZIONE = 7;

// `stripe` è un parametro per poterlo sostituire nei test (nessuna chiamata reale a Stripe); deps.now idem (l'ora)
async function gestisciRichiesta(stripe, req, res, deps = {}) {
  // CORS Headers
  permessi(res, "GET, OPTIONS");
  
  // Gestione preflight
  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }
  
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Metodo non consentito" });
  }

  try {
    const { session_id, lang, elabora } = req.query;
    const linguaRichiesta = ['it', 'en', 'de'].includes(lang) ? lang : 'it';
    
    console.log("📡 Richiesta dati sessione:", session_id, "lingua:", linguaRichiesta);

    if (!session_id) {
      return res.status(400).json({ error: "session_id mancante" });
    }

    // Da un'anteprima si guardano i dati, ma il check-in non si elabora (foglio, email)
    if (elabora === '1' && rifiutaAnteprima(req, res, deps.env)) return;

    // Verifica se è una sessione di test
    if (session_id.startsWith('test_session_')) {
      console.log("🧪 Sessione di test rilevata");
      
      // Ritorna dati fittizi per test
      const testData = {
        id: session_id,
        dataCheckin: new Date().toISOString().split('T')[0],
        appartamento: "Appartamento Test",
        numeroOspiti: "2",
        numeroNotti: "3", 
        totale: "9.00",
        status: "complete",
        codiciCassetta: determinaCodiciCassetta("Appartamento Test", linguaRichiesta)
      };
      
      return res.status(200).json(testData);
    }

    // Recupera la sessione da Stripe
    const session = await stripe.checkout.sessions.retrieve(session_id);
    
    console.log("✅ Sessione Stripe recuperata:", {
      id: session.id,
      status: session.status,
      payment_status: session.payment_status
    });

    // Verifica che il pagamento sia completato
    if (session.payment_status !== 'paid') {
      return res.status(400).json({ 
        error: "Pagamento non completato",
        status: session.payment_status 
      });
    }

    // Rete di sicurezza del webhook: la pagina di successo chiama anche con ?elabora=1. Se il webhook di Stripe non fosse arrivato
    // (non registrato, segreto sbagliato, ritardo) il check-in viene elaborato comunque. È la STESSA elaborazione del webhook ed è
    // idempotente (lease + stato di ogni passo nel registro): se il webhook l'ha già fatta o la sta facendo non cambia nulla.
    if (elabora === '1') {
      if (!eSessioneCheckin(session)) return res.status(400).json({ error: "Sessione non valida" });
      if (session.created > 0 && (deps.now || Date.now)() - session.created * 1000 > GIORNI_RIELABORAZIONE * 86400e3) {
        return res.status(200).json({ elaborazione: 'non_necessaria' });
      }
      try {
        const r = await (deps.elabora || elaboraProduzione)(session);
        return res.status(200).json({ elaborazione: r && r.esito || 'sconosciuto' });
      } catch (e) {
        // niente errori alla pagina: l'ospite ha già pagato e vede i suoi codici; il webhook di Stripe ritenterà
        console.error("❌ Elaborazione dalla pagina di successo non riuscita:", e && (e.code || e.name) || 'errore');
        return res.status(200).json({ elaborazione: 'errore' });
      }
    }

    // Estrai i dati dai metadata
    const metadata = session.metadata || {};
    
    const sessionData = {
      id: session.id,
      dataCheckin: metadata.dataCheckin,
      appartamento: metadata.appartamento,
      numeroOspiti: metadata.numeroOspiti,
      numeroNotti: metadata.numeroNotti,
      tipoGruppo: metadata.tipoGruppo,
      totale: metadata.totale,
      status: session.status,
      payment_status: session.payment_status,
      amount_total: (session.amount_total / 100).toFixed(2),
      // Calcolati qui, dopo la verifica payment_status === 'paid' sopra:
      // non arrivano mai al client prima che il pagamento sia confermato.
      codiciCassetta: determinaCodiciCassetta(metadata.appartamento, linguaRichiesta)
      // Rimossi "responsabile" e "altriOspiti" (adeguamento GDPR): i dati anagrafici non sono più nei metadati
      // Stripe e la pagina di successo non li usava.
    };

    console.log("📤 Invio dati sessione processati");

    return res.status(200).json(sessionData);

  } catch (error) {
    console.error("❌ Errore nel recupero sessione:", error && (error.type || error.code || error.name) || 'errore');
    
    // Gestisci errori specifici di Stripe
    if (error && error.code === 'resource_missing') {
      return res.status(404).json({ 
        error: "Sessione non trovata",
        message: "La sessione di pagamento non esiste o è scaduta"
      });
    }
    
    // Il dettaglio dell'errore resta nei log del server: i messaggi di Stripe possono contenere parti della chiave
    return res.status(500).json({ 
      error: "Errore interno del server"
    });
  }
}

export const makeHandler = (client, deps) => (req, res) => gestisciRichiesta(client, req, res, deps);
export default makeHandler(stripe);
