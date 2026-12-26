# Pubblicazione del check-in

## Una sola fonte

Tutto ciò che l'ospite riceve sta in `public/`. A ogni pubblicazione Vercel esegue `node build.mjs`, che costruisce la cartella `dist/` e mette in rete
quella (`vercel.json`). `dist/` non è nel repository. Per vederla: `node build.mjs`.

Fino al 25/12/2026 la copia per Vercel nasceva da un elenco scritto a mano (`build.sh`) e da file doppi, alla radice e in `public/`: per
questo dal 15 al 24/09/2026 `i18n.js` c'era su GitHub e mancava su Vercel.

## Che cosa fa `build.mjs`

| Regola | A che cosa serve |
|---|---|
| Stili e script di una pagina finiscono dentro la pagina | Chi la apre riceve una versione intera con una richiesta sola. Pagina nuova con script vecchio, o il contrario, non può succedere |
| I file scaricati a parte (caratteri, immagini, elenco dei comuni, moduli e librerie della scansione) escono in `v/<impronta>/…`; l'impronta dipende dal contenuto | File cambiato = indirizzo nuovo. Il browser li tiene per un anno senza ricontrollarli. Non serve più scrivere `?v=` a mano |
| Le librerie della scansione (14 MB) hanno un'impronta loro | Un ritocco ai moduli della scansione non le fa riscaricare |
| Se una pagina, uno stile o uno script nomina un file che non c'è, si ferma con un errore | Vercel non pubblica: resta in rete la versione di prima |
| Commenti e rientri di stili e script non si pubblicano | Un terzo di peso in meno; gli appunti di lavoro restano nel progetto |
| Il resto di `public/` esce allo stesso indirizzo | Le foto della cassetta (le usa l'email), le icone |

Nelle pagine, negli stili e negli script i file si nominano con il loro indirizzo semplice (`img/brand/logo.png`, `elenchi/comuni.js`): quello con
l'impronta lo scrive `build.mjs`.

## Cache

- **Pagine:** Vercel le fa ricontrollare a ogni apertura. Se non è cambiato nulla la risposta è vuota, altrimenti arriva la versione nuova, intera.
- **`v/…`:** un anno, senza ricontrolli (regola in `vercel.json`).

## Aggiornamenti mentre qualcuno sta compilando

- **Chi apre il check-in dopo la pubblicazione** ha tutto della versione nuova.
- **Chi ha già la pagina aperta** continua con la sua versione fino al pagamento, anche se mette il telefono in tasca e riprende dopo. Nulla si
  ricarica da solo, quindi non perde ciò che ha scritto. Il codice della scansione, l'elenco dei comuni (circa 120 KB) e i due caratteri più
  marcati dei titoli (130 KB, servono dai nomi degli appartamenti in poi) si scaricano appena la pagina è aperta e il telefono è libero
  (`preparaFile` in `checkin.js`): più avanti la pagina non chiede file della versione di prima, che in rete non ci sono più. Nei passi dopo il
  primo, poi, sono già pronti.
- **Librerie della lettura** (circa 4,5 MB): si scaricano solo alla prima foto. Hanno un'impronta loro, quindi un aggiornamento qualsiasi non le
  sposta. Se cambiano proprio loro mentre qualcuno compila, quella foto non si legge: resta allegata e si scrive a mano.

## Indirizzi

L'indirizzo ufficiale è `https://checkin-six-coral.vercel.app`, scritto in un posto solo (`api/_sito.js`). Le pagine chiamano il proprio server e dopo il
pagamento si torna all'indirizzo da cui si è partiti, purché sia del check-in: quello ufficiale, un altro nome che Vercel dà al sito pubblicato
o, per chi aveva il modulo aperto prima del passaggio, il vecchio.

**Anteprime.** Per ogni modifica Vercel crea un'anteprima (`checkin-….vercel.app`) con le stesse chiavi del sito vero. Da un'anteprima si può guardare
il modulo e cercare una prenotazione, ma il server rifiuta (403, codice `anteprima`) il salvataggio di un check-in, la creazione di un pagamento
e l'elaborazione dopo il pagamento. Riconosce un'anteprima da `VERCEL_ENV` o, se il progetto non la espone, dal nome aperto. Le anteprime create
prima del 25/12/2026 non hanno questo blocco: si chiudono con la protezione di Vercel (Settings → Deployment Protection → Standard Protection, che
lascia aperto l'indirizzo ufficiale).

## Vecchi link

`https://spaceestate.github.io/Checkin/…` era l'indirizzo del check-in fino al dicembre 2026. `index.html`, `successo-pagamento.html` e `404.html` alla
radice del progetto sono la stessa pagina di rimando: portano a `https://checkin-six-coral.vercel.app/` con tutto ciò che segue «?» e «#».

## Prove

`tests/pubblicazione.test.mjs`: una sola fonte; copia completa; costruzione che si ferma togliendo, uno per volta, ogni file usato; impronte;
regole di cache; codice alleggerito identico pezzo per pezzo secondo un analizzatore vero; pagine di rimando. `tests/browser/percorso.browser.cjs`: tre pubblicazioni di fila mentre un
ospite compila e un altro apre il sito; nessuna versione mescolata, nessun dato perso, nessun file chiesto che non c'è più. Il server di prova
(`tests/browser/server-prova.cjs`) serve la copia costruita con le regole di cache di `vercel.json`: le prove nel browser vedono ciò che vedono gli ospiti.
