# Regole di lavoro – Check-in La Columbera

Questo file vale per chiunque modifichi il repository (persone e assistenti). Il progetto gemello è il sito **La Columbera** (`SpaceEstate/LaColumbera`): stesso foglio Prenotazioni, account Stripe **diversi** (vedi «Collegamenti con La Columbera»); ha un file con le stesse regole.

## 9. Preservare il codice e non introdurre regressioni

È fondamentale preservare il funzionamento attuale di entrambi i siti.

- Non riscrivere da zero file, funzioni o intere sezioni di codice che già funzionano correttamente.
- Non modificare funzionalità, flussi operativi o interfacce che non presentano problemi e che non richiedono interventi.
- Non eliminare, sostituire o semplificare codice senza averne prima compreso le dipendenze e le conseguenze.
- Non modificare API, nomi di variabili d'ambiente, configurazioni, database, webhook o integrazioni senza una motivazione tecnica precisa.
- Prima di ogni modifica, verificare quali altri componenti potrebbero essere interessati (anche nell'altro sito: vedi «Collegamenti con La Columbera»).
- Mantenere la compatibilità con l'architettura e le integrazioni esistenti.
- Evitare modifiche che possano compromettere prenotazioni, pagamenti Stripe, check-in, sincronizzazioni o dati già presenti.
- Non introdurre nuove dipendenze se non sono strettamente necessarie.
- Non modificare configurazioni di produzione, credenziali o variabili d'ambiente.
- Non effettuare deploy in produzione senza l'autorizzazione del titolare.

Ogni modifica deve essere circoscritta, motivata e accompagnata dai test necessari.

Prima di modificare una parte critica, verificare che il comportamento attuale sia documentato o coperto da test, così da poterlo preservare (tabella qui sotto). Se non lo è, scrivere prima la prova del comportamento attuale, poi la modifica.

Se non si è sicuri che una modifica sia sicura o possa introdurre regressioni, **non procedere autonomamente**: descrivere il problema e proporre la soluzione.

Priorità assoluta: migliorare sicurezza, privacy, affidabilità e prestazioni senza compromettere ciò che attualmente funziona.

Al termine di ogni intervento verificare che:

- i test precedenti continuino a passare (stessi numeri della baseline, più quelli nuovi);
- i flussi non modificati continuino a funzionare;
- non siano state introdotte regressioni;
- le modifiche siano limitate a quanto strettamente necessario.

Un test cambiato o tolto va dichiarato e motivato nel messaggio di commit; un test non si salta né si indebolisce per farlo passare.

## Parti critiche: dove stanno e chi le prova

| Parte | Codice | Prove | Documento |
|---|---|---|---|
| Pagamento dell'imposta (creazione, webhook, pagina di esito; regola dell'imposta: dai 14 anni, al massimo 10 notti, dal 14/11/2026) | `api/crea-pagamento-stripe.js`, `api/_imposta-soggiorno.js`, `api/stripeWebhook.js`, `api/get-session.js`, `checkin.js` (`calcolaTotale`), `successo-pagamento.html` | `tests/pagamenti.test.mjs`, `tests/endpoint.test.mjs`, `tests/browser/modulo.browser.cjs` (pagina di esito) | `docs/pagamento.md` |
| Elaborazione dopo il pagamento (foglio con testi a prova di formula, email al gestore con i dati nel testo e le immagini in allegato, nuovi tentativi). Dal 14/11/2026 nessun PDF di riepilogo e nessun servizio esterno | `api/_elabora-checkin.js`, `api/_sheet-checkin.js`, `api/_email-gestore.js` | `tests/flusso.test.mjs` | `docs/gdpr/checkin-modifiche.md` |
| Dati temporanei, registro, pulizia (Neon PostgreSQL) | `api/_db.js`, `api/salva-dati-temporanei.js`, `api/_pulizia.js` | `tests/db.test.mjs` (con `TEST_DATABASE_URL`) | `docs/gdpr/checkin-modifiche.md` |
| Verifica del numero di prenotazione (senza le annullate), ricontrollo del numero nel pagamento e abbinamento (foglio Prenotazioni) | `api/verifica-prenotazione.js`, `api/crea-pagamento-stripe.js` | `tests/pagamenti.test.mjs`, `tests/endpoint.test.mjs` | `docs/pagamento.md` |
| Email all'ospite dopo il pagamento (aspetto, indirizzi e link di Maps, codice della cassetta) | `api/invia-email-ospite.js` | `tests/email-ospite.test.mjs` | `docs/pagamento.md` |
| Alloggiati Web (TXT e servizio) | `api/_alloggiati*.js`, `api/_checkin-alloggiati.js`, `api/admin-alloggiati.js` | `tests/alloggiati.test.mjs` | – |
| Informativa e link | `index.html`, `successo-pagamento.html` | `tests/informativa.test.mjs` | `docs/gdpr/` |
| Copia del sito per Vercel, cache, aggiornamenti mentre qualcuno compila, pagine di rimando dei vecchi link | `build.mjs`, `vercel.json`, `index.html` alla radice, `preparaFile` in `checkin.js` | `tests/pubblicazione.test.mjs`, `tests/browser/percorso.browser.cjs` (tre pubblicazioni di fila) | `docs/pubblicazione.md` |
| Indirizzo ufficiale, indirizzi ammessi per il ritorno dal pagamento, anteprime di Vercel che non registrano nulla; percorso completo dal primo passo alla pagina finale | `api/_sito.js`, `API_BASE_URL` e `creaLinkPagamentoConSessionId` in `checkin.js` | `tests/endpoint.test.mjs`, `tests/pagamenti.test.mjs`, `tests/browser/percorso.browser.cjs` | `docs/pubblicazione.md` |
| Passi del modulo (numero di ospiti che cambia, verifica della prenotazione e «Torna indietro», campo data digitabile, lingue e testi; tasto e gesto «indietro» passo per passo, uscita per sbaglio, tocchi ripetuti, rete assente e server lento) | `checkin.js`, `i18n.js` | `tests/browser/modulo.browser.cjs`, `tests/browser/gesti.browser.cjs` | `docs/modulo.md` |
| Scansione facoltativa dei documenti (lettura nel browser, flag `SCANSIONE_DOCUMENTI`: attiva dal 07/11/2026, `'spenta'` per lo spegnimento d'emergenza) | `scansione/*.js`, `scansione/vendor/` (librerie, impronte in `impronte.sha256`), sezione «SCANSIONE DEL DOCUMENTO» di `checkin.js` | `tests/scansione.test.mjs`, `tests/browser/scansione.browser.cjs`, `tests/browser/percorso.browser.cjs` (riquadro del documento fermo anche con la rete lenta o assente) | `docs/scansione-documenti.md` |
| Campi con elenco scrivibili, comune con l'elenco dei comuni (provincia compilata), fotocamera con il riquadro del documento (il tasto «indietro» chiude solo la fotocamera), ✕ che toglie un file caricato (per tutti, anche con la scansione spenta) | `campi-elenco.js`, `fotocamera.js`, `elenchi/` (comuni, generatore, licenza), `openCamera`, `fotoDalRiquadro` e `togliFileDocumento` in `checkin.js` | `tests/scansione.test.mjs`, `tests/browser/scansione.browser.cjs` | `docs/campi-elenco.md` |

Il sito ha **una sola fonte**, la cartella `public/`: i nomi dei file qui sopra (`checkin.js`, `i18n.js`, `scansione/`…) sono lì dentro. A ogni pubblicazione Vercel esegue `build.mjs`, che costruisce `dist/` (non nel repository): pagine con stili e script già dentro, file scaricati a parte con un'impronta nell'indirizzo. Nessun elenco da aggiornare e nessuna versione `?v=` da scrivere a mano; se manca un file usato, la pubblicazione si ferma e resta in rete quella di prima. Le tre pagine alla radice (`index.html`, `successo-pagamento.html`, `404.html`, identiche) sono i rimandi per i vecchi link `spaceestate.github.io/Checkin/…`. Tutto in `docs/pubblicazione.md`.

## Collegamenti con La Columbera

Una modifica a uno di questi punti va verificata anche nel repository LaColumbera.

- **Account Stripe diversi** (05/11/2026: il check-in con le chiavi reali, il sito ancora con quelle di prova; il titolare userà lo stesso account per entrambi quando il sito sarà ultimato). I pagamenti del check-in portano nei metadati `dataCheckin` e `numeroPrenotazione`: il sito li legge (`api/_checkin.js` di LaColumbera, con un secondo webhook registrato su questo account) per mostrare «Check-in completato» nell'area clienti. Il webhook di questo progetto ignora i pagamenti del sito. Nomi e significato dei metadati non vanno cambiati da una parte sola.
- **Foglio Prenotazioni.** È il registro delle prenotazioni del sito: qui si legge soltanto (`SHEET_ID_PRENOTAZIONI`, in `api/verifica-prenotazione.js`, usato anche da `api/crea-pagamento-stripe.js`). I dati del check-in si scrivono in un altro foglio (`SHEET_ID`, `api/_sheet-checkin.js`); `tests/endpoint.test.mjs` controlla che nessun altro file scriva su Google Sheets.
- **Alloggiati Web.** Il tracciato è un porting di `api/_alloggiati.js` di LaColumbera. Il repository LaColumbera è privato e le prove su GitHub non possono scaricarlo: `tests/fixtures/lacolumbera/` contiene la copia dell'originale (e dei pochi altri pezzi confrontati: funzioni del servizio, regole e colori delle email, link di Maps) e le prove confrontano il porting con quella, sempre. Con `LACOLUMBERA_DIR` controllano anche che la copia sia ancora uguale all'originale. Se in LaColumbera cambia uno di questi pezzi: `LACOLUMBERA_DIR=/percorso/di/LaColumbera node tests/fixtures/lacolumbera/estrai.mjs` e la stessa modifica va riportata qui.
- **Informativa completa.** La `privacy.html` di LaColumbera descrive anche il check-in: che cosa riceve il gestore e in che forma (immagine del documento e riepilogo nel testo dell'email), i fornitori coinvolti (dal 14/11/2026 nessun servizio esterno per il riepilogo) e la regola dell'imposta di soggiorno (dai 14 anni, al massimo 10 notti). Se uno di questi fatti cambia qui, va aggiornata lì: la prova I6 di LaColumbera ne fissa i punti principali.

## Come verificare (nessuna rete, nessun servizio reale)

Le stesse prove partono da sole su GitHub a ogni push e a ogni pull request (`.github/workflows/prove.yml`, scheda «Actions»): una spunta rossa vuol dire che qualcosa si è rotto e va sistemato prima di unire o pubblicare.

Per non lasciare `api/node_modules` nel repository, le prove si eseguono su una copia:

```bash
cp -r . /tmp/ck && cd /tmp/ck/api && npm ci && npm test      # npm ci installa esattamente le versioni di api/package-lock.json
```

Facoltativi, per non saltare nessuna prova:

- `LACOLUMBERA_DIR=/percorso/di/LaColumbera`: controllo che la copia in `tests/fixtures/lacolumbera/` (con cui si confronta il tracciato Alloggiati) sia ancora uguale all'originale.
- `TEST_DATABASE_URL=postgres://…`: un database PostgreSQL **di prova locale, mai quello di produzione**. `api/_db.js` si collega solo con SSL (`ssl: 'require'`), quindi il server di prova deve avere SSL attivo (basta un certificato autofirmato: `ssl=on`, `server.crt`, `server.key`).

### Prove della scansione nel browser

Chromium vero, OCR vero con i file del sito, documenti **sintetici** (`tests/browser/documenti-sintetici/`, rigenerabili con `node tests/browser/genera-documenti.cjs`), API finte. Su GitHub girano nel job «scansione». Playwright si installa fuori dal repository:

```bash
npm install --prefix /tmp/pw playwright@1.63.0 && /tmp/pw/node_modules/.bin/playwright install --with-deps chromium
NODE_PATH=/tmp/pw/node_modules node --test tests/browser/scansione.browser.cjs     # registro di rete e tempi in tests/browser/risultati/ (escluso da git)
NODE_PATH=/tmp/pw/node_modules node --test tests/browser/modulo.browser.cjs        # il resto del modulo: passi, verifica, date, elenchi, lingue, pagina di esito
NODE_PATH=/tmp/pw/node_modules node --test tests/browser/gesti.browser.cjs         # «indietro», tocchi ripetuti, rete assente, server lento, uscita e ritorno
NODE_PATH=/tmp/pw/node_modules node --test tests/browser/percorso.browser.cjs      # dall'inizio alla fine con le funzioni vere di api/: solo sulla copia, dopo npm ci
```

`tests/browser/modulo.browser.cjs` (dal 13/11/2026) prova nel browser il modulo oltre la scansione; ogni prova riproduce un difetto trovato nell'analisi di quel giorno. Le correzioni del 13/11/2026 stanno tutte fuori dalle 24 funzioni del percorso storico elencate in `tests/scansione-dom.mjs` (`FUNZIONI_INVARIATE`), che restano confrontate parola per parola con quelle di prima; dal 25/12/2026 le modifiche volute a una di quelle funzioni sono elencate una per una, con il motivo, in `MODIFICHE_DICHIARATE` (`tests/scansione.test.mjs`).

Per provare il flusso da ospite senza dati veri: `node tests/browser/server-prova.cjs 8765 attiva` e aprire `http://127.0.0.1:8765/` (prenotazione `PROVA1`). Nel repository non vanno mai immagini di documenti reali (`.gitignore`).

## Baseline (25/12/2026, lavoro per il progetto privato: vedi i messaggi dei commit)

| Prova | Risultato |
|---|---|
| `npm test` senza variabili | 124 ok, 0 falliti, 3 saltati (quelli del database) |
| con `TEST_DATABASE_URL` (PostgreSQL 16 locale con SSL), con o senza `LACOLUMBERA_DIR` | 127 ok, 0 falliti, 0 saltati |
| `tests/browser/scansione.browser.cjs` (Chromium, Playwright 1.63.0) | 30 ok, 0 falliti, 0 saltati |
| `tests/browser/modulo.browser.cjs` (Chromium, Playwright 1.63.0) | 16 ok, 0 falliti, 0 saltati |
| `tests/browser/gesti.browser.cjs` (Chromium, Playwright 1.63.0) | 17 ok, 0 falliti, 0 saltati |
| `tests/browser/percorso.browser.cjs` (Chromium, Playwright 1.63.0, librerie di `api/`) | 6 ok, 0 falliti, 0 saltati |

Prima del lettore che arriva lentamente (commit `26645c7`): stessi numeri, 29 + 16 + 17 + 6 prove nel browser. Prima del limite di tempo della lettura che conta solo la pagina attiva (commit `31f8331`): stessi numeri, 28 + 16 + 17 + 6 prove nel browser. Prima dei nomi del riepilogo come li ha scritti l'ospite (commit `ccb1c8c`): stessi numeri, 28 + 15 + 17 + 6 prove nel browser. Prima del pagamento scaduto con il telefono in tasca (commit `fda1298`): stessi numeri, 28 + 15 + 16 + 6 prove nel browser. Prima degli elenchi sopra la tastiera del telefono (commit `eda40ab`): stessi numeri, 28 + 15 + 15 + 6 prove nel browser. Prima dei passi degli ospiti pronti prima del tocco (commit `1be16b2`): stessi numeri, 28 + 15 + 14 + 6 prove nel browser. Prima della pagina finale con «Riprova» e senza salti (commit `f27d6da`): stessi numeri, 28 + 15 + 13 + 6 prove nel browser. Prima dell'apertura senza spostamenti e dei caratteri leggeri (commit `0ec8242`): stessi numeri, 28 + 15 + 11 + 6 prove nel browser. Prima dei telefoni stretti, della tacca e della rotazione (commit `b1907ab`): stessi numeri, 28 + 15 + 9 + 6 prove nel browser. Prima del cambio di passo con il titolo sempre visibile (commit `d246d9d`): stessi numeri, 28 + 15 + 8 + 6 prove nel browser. Prima dell'«indietro» passo per passo (commit `a19442c`): stessi numeri, 28 + 15 + 4 + 6 prove nel browser. Prima di una sola preparazione del pagamento (commit `8a5ab71`): stessi numeri, 28 + 15 + 1 + 6 prove nel browser. Prima della verifica con una sola ricerca (commit `5d3ad66`): stessi numeri, 28 + 15 + 6 prove nel browser. Prima delle foto sul telefono senza memoria (commit `d602e93`): stessi numeri, 28 + 14 + 6 prove nel browser. Prima della fotocamera con i tocchi veloci (commit `8657633`): stessi numeri, 26 + 14 + 6 prove nel browser. Prima delle foto sostituite e dell'«Annulla» che tiene ciò che ha scritto l'ospite (commit `030e83c`): stessi numeri, 22 + 14 + 6 prove nel browser. Prima dei file preparati all'apertura (commit `0509fc4`): stessi numeri, 22 + 14 + 5 prove nel browser. Prima del riquadro del documento fermo in cima al passo (commit `e066c51`): stessi numeri, 22 + 14 + 4 prove nel browser. Prima della pagina che chiama il proprio server (commit `bd70f9e`): stessi numeri, 22 + 14 prove nel browser. Prima dell'indirizzo unico e del blocco delle anteprime (commit `32dcc9d`): 122 ok e 3 saltati, 125 ok con il database; stesse prove nel browser. Prima della fonte unica (commit `027a01a`): 115 ok e 3 saltati, 118 ok con il database; stesse prove nel browser. Prima del confronto con la copia di LaColumbera (commit `18160e1`): 114 ok e 4 saltati, 118 ok con le variabili; 22 + 14 prove nel browser. Prima dell'imposta dai 14 anni (commit `647fc38`): 113 ok e 4 saltati, 117 ok con le variabili; 22 + 13 prove nel browser. Prima del 14/11/2026 (commit `66c21d5`): 111 ok e 4 saltati, 115 ok con le variabili; 22 + 10 prove nel browser. Prima delle correzioni dopo l'analisi del modulo (commit `e18c25f`): 110 ok e 4 saltati, 114 ok con le variabili; 22 prove nel browser, tutte della scansione. Prima del tasto «indietro» con la fotocamera aperta (commit `e3ea279`): stessi numeri, 21 prove nel browser. Prima della scansione attiva (commit `e45dc48`): stessi numeri. Prima del PDF vero della patente (commit `d19fc5a`): 109 ok e 4 saltati, 113 ok con le variabili; 21 prove nel browser. Prima dei PDF della patente e delle scansioni A4 (commit `100ea30`): 107 ok e 4 saltati, 111 ok con le variabili; 20 prove nel browser. Prima della ✕ dei file caricati (commit `96e6068`): 106 ok e 4 saltati, 110 ok con le variabili; 18 prove nel browser. Prima dei PDF e dei soli formati JPG, PNG e PDF (commit `80f284c`): 105 ok e 4 saltati, 109 ok con le variabili; 17 prove nel browser. Prima della patente con i numeri dei campi letti male (commit `0debd39`): 104 ok e 4 saltati, 108 ok con le variabili; 17 prove nel browser. Prima del luogo di nascita con le parentesi lette male (commit `964e75e`): 103 ok e 4 saltati, 107 ok con le variabili; 16 prove nel browser. Prima del numero nel formato della CIE nella MRZ (commit `7f09a86`): 102 ok e 4 saltati, 106 ok con le variabili; 16 prove nel browser. Prima del numero della CIE confermato dalla MRZ (commit `80be203`): 101 ok e 4 saltati, 105 ok con le variabili; 16 prove nel browser. Prima della fotocamera più nitida e delle foto piccole ingrandite (commit `52c7c43`): 100 ok e 4 saltati, 104 ok con le variabili; 15 prove nel browser. Prima dei campi con elenco (commit `58454b5`): 96 ok e 4 saltati, 100 ok con le variabili; 14 prove nel browser. Prima della lettura per zone (commit `f61c70b`): 90 ok e 4 saltati, 94 ok con le variabili; 13 prove nel browser. Prima della scansione dei documenti (commit `aca8d57`): 69 ok e 4 saltati; 73 ok con le variabili. Prima dei nomi ufficiali dei paesi (commit `36f8683`): 68 ok e 4 saltati; 72 ok con le variabili. Prima della correzione degli Stati (commit `b152d3e`): 67 ok e 4 saltati; 71 ok con le variabili. Prima del selettore della lingua con bandiere disegnate (commit `262b272`): 66 ok e 4 saltati; 70 ok con le variabili. Prima del PDF di riepilogo nello stile del sito (commit `1586d31`): 65 ok e 4 saltati; 69 ok con le variabili. Prima dell'email nel pagamento nella pagina (commit `ae993ac`): 63 ok e 4 saltati; 67 ok con le variabili. Prima della prova del pagamento nella pagina lato browser (commit `cb17045`): 62 ok e 4 saltati; 66 ok con le variabili. Prima delle scritte in oro (commit `853a5ee`): 61 ok e 4 saltati; 65 ok con le variabili. Prima delle regole per Gmail (commit `c37476d`): 60 ok e 4 saltati; 64 ok con le variabili. Prima della nuova email all'ospite (commit `63e4da8`): 50 ok e 3 saltati; 53 ok con le variabili.

Quando un intervento aggiunge prove, aggiornare questa tabella nello stesso commit.
