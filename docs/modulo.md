# Il modulo passo per passo: «indietro», attese, rete assente

Dal 25/12/2026. Regola: chi compila non perde quello che ha scritto e di pagamento ne parte uno solo, qualunque cosa tocchi. Sul telefono
dell'ospite non si salva nessun dato: ciò che ha scritto vive nella pagina aperta.

## Apertura

- **Niente si sposta.** Le bandiere le mette `i18n.js` quando arriva: il loro posto è già riservato (`.language-selector`), e il logo dichiara le sue
  misure. Finché i caratteri del sito non sono arrivati si usano quelli del telefono portati alle stesse larghezze (`fonts.css`, «ripieghi»).
- **Chi ha scelto inglese o tedesco non vede mai la pagina in italiano**: due righe in testa alle pagine riconoscono la lingua prima di mostrare il
  testo (`html.da-tradurre`), che compare già tradotto. Se gli script non arrivano, dopo 3 secondi compare comunque, in italiano.
- **Il primo passo è già lì**: la dissolvenza di mezzo secondo resta solo nel passaggio da un passo all'altro (`.subito`).
- **Caratteri e logo leggeri**, gli stessi file di La Columbera: Fraunces 73 KB invece di 150, Pinyon Script 27 invece di 39, logo 23 invece di 62.
- Fino a 460 px di larghezza i tasti delle lingue mostrano la sigla (IT, EN, DE). Prima solo fino a 400: sui telefoni da 412-440 px, i più comuni,
  andavano su due righe e nella pagina finale uscivano dal riquadro bianco.

## Il tasto (e il gesto) «indietro»

Prima usciva dal check-in da qualunque passo e si perdeva tutto. Ora ogni passo è una voce della cronologia del browser (stesso indirizzo,
nessun dato): `segnaVoce` in `checkin.js`, chiamata da `mostraStepCorrente`.

- «Indietro» del telefono, gesto dell'iPhone, freccia del browser e pulsante «Indietro» della pagina fanno la stessa cosa: un passo indietro,
  con tutto quello che c'è scritto. Dal primo passo si esce, come sempre.
- «Avanti» del browser equivale al pulsante «Avanti»: stessi controlli; se manca un dato si resta dove si è.
- Con la fotocamera, una domanda o il riquadro del pagamento aperti, «indietro» chiude solo quelli. Mentre la banca risponde non fa nulla.
- La domanda di «Torna indietro» (prenotazione verificata) si chiude anche con un tocco fuori, ma non con il secondo tocco di un doppio tocco:
  prima compariva e spariva subito.
- Pagina ricaricata a metà: il modulo riparte dal primo passo e «indietro» esce al primo tocco.
- Dopo un pagamento riuscito, «indietro» dalla pagina finale apre un modulo vuoto: lo stesso check-in non si paga due volte.
- Tornando dalla pagina di Stripe con «indietro» il riepilogo è di nuovo pronto, con i dati, se il browser ha tenuto la pagina in memoria.

## Uscire o ricaricare per sbaglio

Se c'è almeno un dato di un ospite scritto, il browser chiede conferma prima di ricaricare, chiudere o cambiare pagina (`primaDiUscire`), e
tirando giù la pagina non la si ricarica (`html.dati-scritti` in `checkin.css`). Andando a pagare non si chiede nulla. **L'iPhone non mostra
questa domanda** (limite di Safari): lì protegge solo il gesto «indietro», che torna di un passo.

## Il cambio di passo

- Il passo nuovo si vede subito dall'inizio, con la barra di avanzamento sopra (`mostraStepCorrente`). Prima il titolo finiva 30 px fuori dallo
  schermo a ogni passo e lo scorrimento durava mezzo secondo: un tocco nel frattempo lo fermava a metà.
- Per 0,4 secondi il passo nuovo non si può toccare (`.appena-aperto`): il secondo tocco di un doppio tocco su «Avanti» apriva la fotocamera o un
  campo.
- **I passi degli ospiti sono pronti prima del tocco** (`preparaStepOspiti`): si creano uno alla volta, appena si sa quanti ospiti sono, mentre si
  compila il primo passo. Prima si creavano tutti al tocco su «Avanti», e gli elenchi dei paesi si traducevano due volte: su un telefono lento
  (CPU 4 volte più lenta), con nove ospiti, «Ospite 1» si apriva in 0,47 secondi e il riepilogo in 0,32; ora in 0,14 e 0,18.
- «Passo 1 di 3» è scritto in `index.html` e c'è dal primo istante. Prima l'etichetta compariva solo al secondo passo e spostava tutto di una riga.

## Telefoni stretti, tacca e rotazione

- **Campi mai sotto i 16 px**: con una misura più piccola l'iPhone ingrandisce la pagina a ogni tocco su un campo, e l'ospite deve rimpicciolirla.
- A 320-360 px i riquadri «Fronte» e «Retro» restano nella loro cornice (prima ne uscivano, soprattutto in tedesco) e i titoli del riepilogo non
  si spezzano a metà parola.
- **Tastiera aperta**: le caselle con elenco (paesi, documento, comune…) salgono in cima allo schermo con la loro etichetta, così le voci stanno tra
  la casella e la tastiera (`gestisciKeyboardVirtuale`). Prima andavano al centro e la tastiera copriva quasi tutte le voci. Gli altri campi vanno al
  centro, come sempre. Gli ultimi campi del passo salgono solo fin dove arriva la pagina.
- La barra di avanzamento e gli avvisi stanno sotto la tacca, anche col telefono girato. Prima, dopo una rotazione, il margine in fondo alla pagina
  spariva e i pulsanti finivano sotto la barra dell'iPhone.

## Attese e rete assente

| Che cosa | Al massimo | Poi |
|---|---|---|
| Verifica della prenotazione (`ATTESA_VERIFICA`) | 20 secondi | messaggio, il numero resta scritto, si riprova o si compila a mano |
| Salvataggio dei dati prima del pagamento | 45 secondi | messaggio, si riprova |
| Creazione del pagamento (`ATTESA_PAGAMENTO`) | 30 secondi | messaggio, si riprova |

Senza rete il messaggio lo dice («Connessione assente…», nelle tre lingue). Prima verifica e pagamento aspettavano per sempre. Per la pagina
finale vedi `docs/pagamento.md`, «Pagina di esito».

- **Una richiesta alla volta.** Invio premuto più volte fa una sola ricerca. Chi durante la ricerca sceglie «Non ho il numero» non viene più
  riportato indietro da una risposta tardiva.
- **Una preparazione alla volta** (`preparazione`), dal tocco su «Continua al pagamento» ai campi della carta. Prima, togliendo e rimettendo la
  spunta dell'informativa o cambiando lingua, il pulsante si riattivava e partivano due salvataggi e due pagamenti. Tornando ai dati la
  preparazione si ferma: prima il pagamento si apriva lo stesso, con i dati vecchi, in un passo che non si vedeva più.

## Prove

`tests/browser/gesti.browser.cjs` (Chromium): diciassette prove, ognuna fallisce con il codice di prima. Il ritorno dalla memoria del browser usa il
Chromium intero, perché quello ridotto di Playwright non tiene le pagine in memoria. **Non provato su un iPhone vero.**
