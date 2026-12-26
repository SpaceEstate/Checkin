// === CONFIGURAZIONE GLOBALE ===
let currentStep = 0; // Inizia da 0 (verifica prenotazione)
let numeroOspiti = 0;
let numeroNotti = 0;
let dataCheckin = ''; 
let stepGenerated = false;
window.datiPrecompilati = false; // Flag globale per dati pre-compilati
// Numero della prenotazione verificata, com'è scritto nel foglio (vuoto se l'ospite salta la verifica). Va nei metadati del pagamento:
// il sito di La Columbera ci riconosce il check-in fatto per quella prenotazione (area clienti: riquadro «Check-in completato» e codice della cassetta).
let numeroPrenotazioneVerificato = '';
 
const API_BASE_URL = '/api';      // il server che ha dato la pagina: indirizzo ufficiale, anteprima o prova che sia

// === SELEZIONE APPARTAMENTO (checkbox al posto del vecchio <select multiple>) ===
// NOTA: questa sezione prima conteneva anche aggiornaAppartamentiSelezionati()
// (mai chiamata da nessuna parte del file) e una PRIMA versione di validaStep1
// che veniva sempre sovrascritta dalla seconda dichiarazione più sotto nel file
// (in JS l'ultima "function nome(){}" con lo stesso nome vince sempre) — erano
// quindi entrambe morte al 100%. Rimosse.
function getAppartamentiSelezionati() {
  return Array.from(document.querySelectorAll('.apartment-chip input[type="checkbox"]:checked'))
    .map(cb => cb.value);
}

// === Numero massimo ospiti per appartamento/i selezionato/i ===
// Torre: max 5 · Corte: max 4 · entrambi: max 9
function getMaxOspitiPerSelezione() {
  const appartamenti = getAppartamentiSelezionati();
  const haTorre = appartamenti.some(a => a.toLowerCase().includes('torre'));
  const haCorte = appartamenti.some(a => a.toLowerCase().includes('corte'));

  if (haTorre && haCorte) return 9;
  if (haTorre) return 5;
  if (haCorte) return 4;
  return 9; // nessun appartamento ancora selezionato: nessun limite finché non sceglie
}

function aggiornaMaxOspiti() {
  const select = document.getElementById('numero-ospiti');
  if (!select) return;

  const max = getMaxOspitiPerSelezione();
  let valoreResettato = false;

  Array.from(select.options).forEach(opt => {
    if (!opt.value) return; // "Seleziona numero"
    const val = parseInt(opt.value, 10);
    const troppiOspiti = val > max;
    opt.disabled = troppiOspiti;
    opt.hidden = troppiOspiti;
  });

  if (select.value && parseInt(select.value, 10) > max) {
    select.value = '';
    valoreResettato = true;
  }

  if (valoreResettato && typeof showNotification === 'function') {
    showNotification(t('notif.maxOspiti', { max }), 'info');
  }
}

// === MODIFICA: precompilaDatiPrenotazione ===
function precompilaDatiPrenotazione(dati) {
  console.log('📝 Pre-compilazione dati:', dati);
  
  // Data check-in
  const dataInput = document.getElementById('data-checkin');
  if (dataInput && dati.dataCheckin) {
    dataInput.value = dati.dataCheckin;
    // CAUSA REALE (trovata leggendo creaCustomDateInput() più sotto nel
    // file): su desktop, e su mobile senza supporto nativo, il campo
    // visibile in pagina non è mai l'<input type="date"> nativo, ma un
    // <input type="text"> digitabile dentro un wrapper creato da
    // potenziaTuosDateInput(); il nativo resta nel DOM solo reso
    // invisibile, e il testo digitabile si aggiorna SOLO tramite un
    // listener sull'evento "change" del nativo (vedi originalInput
    // .addEventListener('change', ...) più sotto). Scrivere dataInput.value
    // via script non genera da solo quell'evento: per questo il campo
    // visibile restava sempre vuoto, indipendentemente da qualunque bug di
    // rendering Chrome sugli <input type="date"> — non era quello il
    // problema. Il fix è semplicemente dispatchare l'evento mancante.
    dataInput.dispatchEvent(new Event('change', { bubbles: true }));

    if (dataInput.value) {
      dataInput.style.backgroundColor = '#f1e9d9';
      // Blocco del campo pre-verificato: se esiste il wrapper custom si
      // blocca il testo digitabile (un <input type="text"> normale:
      // readOnly qui è affidabile, nessun bug nativo dei date-input) e il
      // bottone calendario. Sul percorso mobile con date-input nativo
      // supportato (senza wrapper, vedi miglioraDateInputNativo) il campo
      // resta invece modificabile, per non riesumare lo stesso bug sul
      // controllo nativo.
      const wrapper = dataInput.closest('.date-input-wrapper');
      const textInput = wrapper?.querySelector('.date-text-input');
      const pickerBtn = wrapper?.querySelector('.date-picker-btn');
      if (textInput) {
        textInput.readOnly = true;
        textInput.style.backgroundColor = '#f1e9d9';
        textInput.style.cursor = 'not-allowed';
      }
      if (pickerBtn) {
        pickerBtn.disabled = true;
        pickerBtn.style.opacity = '0.5';
        pickerBtn.style.cursor = 'not-allowed';
      }
    } else {
      console.warn('⚠️ Data check-in non valida ricevuta dal server, campo lasciato modificabile:', dati.dataCheckin);
    }
  }
  
  // Appartamenti pre-verificati: selezione + blocco delle checkbox corrispondenti
  const appartamentoCheckboxes = document.querySelectorAll('.apartment-chip input[type="checkbox"]');
  if (appartamentoCheckboxes.length && dati.appartamento) {
    // Gestione formati multipli: " + " oppure ","
    let appartamenti;
    if (dati.appartamento.includes(' + ')) {
      appartamenti = dati.appartamento.split(' + ');
    } else if (dati.appartamento.includes(',')) {
      appartamenti = dati.appartamento.split(',');
    } else {
      appartamenti = [dati.appartamento];
    }
    appartamenti = appartamenti.map(a => a.trim());

    // Deseleziona tutto prima
    appartamentoCheckboxes.forEach(cb => { cb.checked = false; });

    // Seleziona le checkbox corrispondenti (match flessibile su "corte"/"torre")
    appartamenti.forEach(app => {
      const appLower = app.trim().toLowerCase();
      appartamentoCheckboxes.forEach(cb => {
        const valueLower = cb.value.toLowerCase();
        if (appLower.includes('corte') && valueLower.includes('corte')) cb.checked = true;
        if (appLower.includes('torre') && valueLower.includes('torre')) cb.checked = true;
      });
    });

    // Blocca la selezione: prenotazione già verificata, l'ospite non deve poterla cambiare
    appartamentoCheckboxes.forEach(cb => { cb.disabled = true; });
  }
  
  // Numero ospiti
  const ospitiSelect = document.getElementById('numero-ospiti');
  if (ospitiSelect && dati.numeroOspiti) {
    ospitiSelect.value = dati.numeroOspiti.toString();
    ospitiSelect.disabled = true;
    ospitiSelect.style.backgroundColor = '#f1e9d9';
    ospitiSelect.style.cursor = 'not-allowed';
    ospitiSelect.dispatchEvent(new Event('change'));
  }
  
  // Numero notti
  const nottiInput = document.getElementById('numero-notti');
  if (nottiInput && dati.numeroNotti) {
    nottiInput.value = dati.numeroNotti;
    nottiInput.readOnly = true;
    nottiInput.style.backgroundColor = '#f1e9d9';
    nottiInput.style.cursor = 'not-allowed';
  }
  
  // Tipo gruppo rimane modificabile
  const tipoGruppoSelect = document.getElementById('tipo-gruppo');
  if (tipoGruppoSelect) {
    tipoGruppoSelect.value = '';
    tipoGruppoSelect.disabled = false;
  }
  
  const stepHeader = document.querySelector('#step-1 .step-subtitle');
  if (stepHeader) {
    const sottoChiave = dati.numeroOspiti > 1 ? 'verify.selectGroupType' : 'verify.reviewAndProceed';
    stepHeader.innerHTML = `
      <span style="color: #27ae60; font-weight: 600;" data-i18n="verify.confirmed">✓ Dati prenotazione verificati</span><br>
      <span style="font-size: 0.9rem; color: #6c5f55;" data-i18n="${sottoChiave}">
        ${t(sottoChiave)}
      </span>
    `;
    applicaTraduzioni(stepHeader);
  }
  
  console.log('✅ Dati pre-compilati con successo');
}
// (I codici cassetta NON vengono più calcolati né tenuti qui: prima erano
// hardcoded in chiaro in questo file pubblico, scaricabile da chiunque anche
// senza aver pagato. Ora arrivano solo dal backend, dopo verifica del
// pagamento — vedi api/get-session.js)
// === ARRAY DATI ===
const stati = ["Afghanistan", "Albania", "Algeria", "Andorra", "Angola", "Antigua e Barbuda", "Arabia Saudita", "Argentina", "Armenia", "Australia", "Austria", "Azerbaigian", "Bahamas", "Bahrain", "Bangladesh", "Barbados", "Belgio", "Belize", "Benin", "Bhutan", "Bielorussia", "Birmania", "Bolivia", "Bosnia ed Erzegovina", "Botswana", "Brasile", "Brunei", "Bulgaria", "Burkina Faso", "Burundi", "Cambogia", "Camerun", "Canada", "Capo Verde", "Ciad", "Cile", "Cina", "Cipro", "Comore", "Corea del Nord", "Corea del Sud", "Costa d'Avorio", "Costa Rica", "Croazia", "Cuba", "Danimarca", "Dominica", "Ecuador", "Egitto", "El Salvador", "Emirati Arabi Uniti", "Eritrea", "Estonia", "Etiopia", "Figi", "Filippine", "Finlandia", "Francia", "Gabon", "Gambia", "Georgia", "Germania", "Ghana", "Giamaica", "Giappone", "Gibuti", "Giordania", "Grecia", "Grenada", "Guatemala", "Guinea", "Guinea-Bissau", "Guinea Equatoriale", "Guyana", "Haiti", "Honduras", "India", "Indonesia", "Iran", "Iraq", "Irlanda", "Islanda", "Israele", "Italia", "Kazakistan", "Kenya", "Kirghizistan", "Kiribati", "Kuwait", "Laos", "Lesotho", "Lettonia", "Libano", "Liberia", "Libia", "Liechtenstein", "Lituania", "Lussemburgo", "Macedonia del Nord", "Madagascar", "Malawi", "Malaysia", "Maldive", "Mali", "Malta", "Marocco", "Isole Marshall", "Mauritania", "Mauritius", "Messico", "Micronesia", "Moldavia", "Monaco", "Mongolia", "Montenegro", "Mozambico", "Namibia", "Nauru", "Nepal", "Nicaragua", "Niger", "Nigeria", "Norvegia", "Nuova Zelanda", "Oman", "Paesi Bassi", "Pakistan", "Palau", "Panama", "Papua Nuova Guinea", "Paraguay", "Peru", "Polonia", "Portogallo", "Qatar", "Regno Unito", "Repubblica Ceca", "Repubblica Centrafricana", "Repubblica del Congo", "Repubblica Democratica del Congo", "Repubblica Dominicana", "Romania", "Ruanda", "Russia", "Saint Kitts e Nevis", "Saint Lucia", "Saint Vincent e Grenadine", "Samoa", "San Marino", "São Tomé e Príncipe", "Senegal", "Serbia", "Seychelles", "Sierra Leone", "Singapore", "Siria", "Slovacchia", "Slovenia", "Somalia", "Spagna", "Sri Lanka", "Stati Uniti", "Sudafrica", "Sudan", "Sudan del Sud", "Suriname", "Svezia", "Svizzera", "Swaziland", "Tagikistan", "Tanzania", "Thailandia", "Timor Est", "Togo", "Tonga", "Trinidad e Tobago", "Tunisia", "Turchia", "Turkmenistan", "Tuvalu", "Ucraina", "Uganda", "Ungheria", "Uruguay", "Uzbekistan", "Vanuatu", "Vaticano", "Venezuela", "Vietnam", "Yemen", "Zambia", "Zimbabwe"];

const tipiDocumento = ["PASSAPORTO ORDINARIO", "CARTA DI IDENTITA'", "CARTA IDENTITA' ELETTRONICA", "PATENTE DI GUIDA", "PASSAPORTO DIPLOMATICO", "PASSAPORTO DI SERVIZIO"];

const province = ["AG", "AL", "AN", "AO", "AR", "AP", "AT", "AV", "BA", "BT", "BL", "BN", "BG", "BI", "BO", "BZ", "BS", "BR", "CA", "CL", "CB", "CI", "CE", "CT", "CZ", "CH", "CO", "CS", "CR", "KR", "CN", "EN", "FM", "FE", "FI", "FG", "FC", "FR", "GE", "GO", "GR", "IM", "IS", "SP", "AQ", "LT", "LE", "LC", "LI", "LO", "LU", "MC", "MN", "MS", "MT", "ME", "MI", "MO", "MB", "NA", "NO", "NU", "OT", "OR", "PD", "PA", "PR", "PV", "PG", "PU", "PE", "PC", "PI", "PT", "PN", "PZ", "PO", "RG", "RA", "RC", "RE", "RI", "RN", "RM", "RO", "SA", "VS", "SS", "SU", "SV", "SI", "SR", "SO", "TA", "TE", "TR", "TO", "OG", "TP", "TN", "TV", "TS", "UD", "VA", "VE", "VB", "VC", "VR", "VV", "VI", "VT"];

function mostraStepCorrente() {
  document.querySelectorAll('.step').forEach(step => step.classList.remove('active', 'subito'));
  let stepToShow;
  if (currentStep === 99) {
    stepToShow = document.getElementById('step-final');
  } else {
    stepToShow = document.getElementById(`step-${currentStep}`);
  }
  if (stepToShow) {
    stepToShow.classList.add('active');
    // Il passo nuovo si vede dall'inizio, sotto la barra di avanzamento. Si scorre alla barra e non al passo, che comparendo sale di 30 px
    // (fadeInUp): il titolo finiva fuori dallo schermo. Subito e non un po' alla volta: un tocco fermava lo scorrimento a metà del passo.
    document.getElementById('progress-wrapper').scrollIntoView({ block: 'start' });
    // Per un attimo il passo nuovo non si può toccare: il secondo tocco di un doppio tocco su «Avanti» premeva ciò che era arrivato lì sotto
    // (apriva la fotocamera o un campo).
    stepToShow.classList.add('appena-aperto');
    requestAnimationFrame(() => setTimeout(() => stepToShow.classList.remove('appena-aperto'), 400));
    // Il fuoco passa al titolo del passo nuovo: il pulsante appena premuto sparisce con il passo vecchio e il fuoco finiva su <body>, quindi
    // chi usa la tastiera o un lettore di schermo ripartiva dall'inizio della pagina. Senza scorrimento (c'è già quello qui sopra).
    const titolo = stepToShow.querySelector('.step-title');
    if (titolo) {
      if (!titolo.hasAttribute('tabindex')) titolo.setAttribute('tabindex', '-1');
      try { titolo.focus({ preventScroll: true }); } catch (e) { /* senza fuoco: com'era */ }
    }
    // il codice della scansione non era arrivato (rete assente): si riprova aprendo il passo dell'ospite
    if (scansioneMancante && currentStep >= 2 && currentStep !== 99) avviaScansione(currentStep - 1);
  }
  if (currentStep !== 99) fermaPreparazione();
  if (stepGenerated) proteggiDatiScritti();
  segnaVoce();
  aggiornaProgressBar();
}

// === «INDIETRO» DEL TELEFONO E DEL BROWSER ===
// Una voce della cronologia per ogni passo (stesso indirizzo, nessun dato dell'ospite): il tasto o il gesto «indietro» torna al passo di prima,
// con tutto quello che c'è scritto. Prima faceva uscire dal check-in e si perdeva tutto. Dal primo passo si esce, come sempre. Il riquadro
// del pagamento ha la sua voce, come la fotocamera (fotocamera.js).
const PASSO_PAGAMENTO = 100;
const passiDelleVoci = [0];      // il passo di ogni voce di questa visita: la prima è la verifica della prenotazione
let voce = 0;                    // la voce in cui siamo
let viaggio = 0;                 // spostamento chiesto da segnaVoce: fino a questo momento si aspetta il suo arrivo
try { history.scrollRestoration = 'manual'; } catch (e) { /* browser vecchio */ }      // dove si vede il passo lo decide mostraStepCorrente

// Porta la cronologia a quello che si vede: un passo più avanti è una voce in più, uno già aperto è un ritorno alla sua voce.
function segnaVoce() {
  const passo = pagamentoNellaPagina ? PASSO_PAGAMENTO : currentStep;
  if (passo === passiDelleVoci[voce]) return;
  const giaAperto = voce ? passiDelleVoci.lastIndexOf(passo, voce - 1) : -1;
  const conFotocamera = window.FotocameraDocumento && window.FotocameraDocumento.cediVoce() ? 1 : 0;      // dopo l'ultimo scatto la sua voce resta un secondo
  if (giaAperto >= 0) { vaiAllaVoce(giaAperto, conFotocamera); return; }
  const nuova = passo > passiDelleVoci[voce];
  if (nuova) voce++;
  passiDelleVoci.length = voce;
  passiDelleVoci.push(passo);
  try { history[nuova && !conFotocamera ? 'pushState' : 'replaceState']({ passo, voce }, ''); } catch (e) { /* senza cronologia: il modulo funziona lo stesso */ }
}
function vaiAllaVoce(n, inPiu = 0) {
  const quante = n - voce - inPiu;
  voce = n;
  viaggio = performance.now() + 1000;
  history.go(quante);
}

window.addEventListener('popstate', () => {
  const stato = history.state || {};
  if (stato.fotocameraDocumento) return;
  const arrivo = stato.voce || 0;
  if (performance.now() < viaggio) { if (arrivo === voce) viaggio = 0; return; }
  if (arrivo === voce) return;                       // si è chiusa la fotocamera
  const partenza = voce, passo = passiDelleVoci[arrivo];
  voce = arrivo;
  if (arrivo > partenza) {
    // «avanti» del browser: come il pulsante «Avanti», con gli stessi controlli. Se non si può, si torna alla voce di prima (segnaVoce)
    if (passo < PASSO_PAGAMENTO) { if (currentStep === 0) { currentStep = 1; mostraStepCorrente(); } else prossimoStep(); }
    segnaVoce();
    return;
  }
  // una domanda aperta: «indietro» chiude la domanda; mentre la banca risponde non si torna indietro
  const domanda = document.querySelector('.confirm-overlay .btn-secondary');
  if (domanda) domanda.click();
  if (domanda || (pagamentoNellaPagina && pagamentoNellaPagina.inCorso)) { vaiAllaVoce(partenza); return; }
  const altro = passo !== currentStep;
  currentStep = passo;
  if (pagamentoNellaPagina) chiudiPagamentoNellaPagina();
  if (altro) mostraStepCorrente();
});

// Pagina ricaricata a metà: il modulo riparte dal primo passo, e con lui la cronologia (le voci dei passi di prima non servono più).
if (history.state && (history.state.voce || history.state.fotocameraDocumento)) history.go(-(history.state.voce || 0) - (history.state.fotocameraDocumento ? 1 : 0));

// Con i dati degli ospiti scritti: il browser chiede conferma prima di uscire o ricaricare (l'iPhone non lo fa), e tirando giù la pagina
// non la si ricarica (checkin.css, «dati-scritti»). Andando a pagare non si chiede nulla.
const datiScritti = () => Array.from(document.querySelectorAll('#checkin-form [name^="ospite"]')).some(c => (c.type === 'file' ? c.files.length > 0 : !!c.value.trim()));
function primaDiUscire(e) {
  if (preparazione || (pagamentoNellaPagina && pagamentoNellaPagina.inCorso) || !datiScritti()) return;
  e.preventDefault();
  e.returnValue = '';
}
function proteggiDatiScritti() {      // dal primo passo degli ospiti in poi
  document.documentElement.classList.add('dati-scritti');
  window.addEventListener('beforeunload', primaDiUscire);
}

// Passi totali: verifica (1) + info generali (1) + un passo per ospite + riepilogo (1).
// Prima dello step 1, numeroOspiti non è ancora noto: si usa un totale provvisorio di 3
// che si aggiusta automaticamente appena il numero di ospiti viene scelto.
function aggiornaProgressBar() {
  const progressFill = document.getElementById('progress-fill');
  const progressLabel = document.getElementById('progress-label');
  if (!progressFill || !progressLabel) return;

  const totalSteps = (numeroOspiti > 0 ? numeroOspiti : 0) + 3;
  const currentIndex = currentStep === 99 ? totalSteps : Math.min(currentStep + 1, totalSteps);

  const percent = Math.round((currentIndex / totalSteps) * 100);
  progressFill.style.width = `${percent}%`;
  progressLabel.setAttribute('data-i18n-key', 'progress.label');
  progressLabel.setAttribute('data-i18n-params', JSON.stringify({ current: currentIndex, total: totalSteps }));
  progressLabel.textContent = t('progress.label', { current: currentIndex, total: totalSteps });
}

// === FUNZIONI UTILITÀ ===
async function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}



function calcolaEta(dataNascita) {
  if (!dataNascita) return 0;
  const nascita = new Date(dataNascita);
  const oggi = new Date();
  if (isNaN(nascita.getTime())) return 0;
  let eta = oggi.getFullYear() - nascita.getFullYear();
  const meseCompleanno = oggi.getMonth() - nascita.getMonth();
  if (meseCompleanno < 0 || (meseCompleanno === 0 && oggi.getDate() < nascita.getDate())) {
    eta--;
  }
  return Math.max(0, eta);
}

// Regola dell'imposta di soggiorno (14/11/2026, conferma del titolare; imposta provinciale del Trentino): 1,50 € a notte per ogni ospite di
// almeno 14 anni (i minori di 14 anni sono esenti), per al massimo 10 notti. Stessa regola del server (api/_imposta-soggiorno.js): una prova
// (tests/pagamenti.test.mjs) controlla che i valori coincidano. Prima: dai 4 anni, senza tetto di notti.
const TASSA_PER_NOTTE = 1.50, ETA_MINIMA_IMPOSTA = 14, NOTTI_MASSIME_IMPOSTA = 10;

function calcolaTotale() {
  let ospitiSoggetti = 0;
  
  for (let i = 1; i <= numeroOspiti; i++) {
    const nascitaInput = document.querySelector(`input[name="ospite${i}_nascita"]`);
    if (nascitaInput && nascitaInput.value) {
      const eta = calcolaEta(nascitaInput.value);
      if (eta >= ETA_MINIMA_IMPOSTA) ospitiSoggetti++;
    }
  }
  
  return Math.round((ospitiSoggetti * Math.min(numeroNotti, NOTTI_MASSIME_IMPOSTA) * TASSA_PER_NOTTE) * 100) / 100;
}

function formatDataItaliana(dataISO) {
  // Nome storico invariato per non toccare gli altri punti di chiamata;
  // il formato ora segue la lingua selezionata dall'ospite (vedi i18n.js).
  if (!dataISO) return 'N/A';
  // «AAAA-MM-GG» è un giorno, non un istante: va letto come mezzanotte di qui. new Date('2026-12-20') è la mezzanotte UTC e, a ovest
  // di Greenwich (un ospite che compila dall'America), il riepilogo mostrava il giorno prima («sabato 19» per il 20 dicembre).
  const data = /^\d{4}-\d{2}-\d{2}$/.test(dataISO) ? new Date(dataISO + 'T00:00:00') : new Date(dataISO);
  if (isNaN(data.getTime())) return 'N/A';
  return data.toLocaleDateString(localeCorrente(), {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
}

function showNotification(message, type = 'info') {
  document.querySelectorAll('.notification').forEach(n => n.remove());
  
  const notification = document.createElement('div');
  notification.className = `notification ${type}`;
  // letta anche dai lettori di schermo (prima compariva solo a video)
  notification.setAttribute('role', type === 'error' ? 'alert' : 'status');
  notification.textContent = message;
  notification.style.cssText = `
    position: fixed; top: max(20px, env(safe-area-inset-top)); right: max(20px, env(safe-area-inset-right)); padding: 14px 22px;
    border-radius: 14px; color: #fffdf7; font-weight: 600; font-size: .92rem; line-height: 1.45; z-index: 10000;
    box-shadow: 0 24px 50px -24px rgba(30,25,23,.55); animation: slideIn 0.3s ease-out;
    max-width: min(360px, calc(100vw - 40px)); word-wrap: break-word;
    ${type === 'error' ? 'background-color: #aa3333;' : ''}
    ${type === 'success' ? 'background-color: #7a2e39;' : ''}
    ${type === 'info' ? 'background-color: #2e2825;' : ''}
  `;
  
  if (!document.querySelector('#notification-styles')) {
    const style = document.createElement('style');
    style.id = 'notification-styles';
    style.textContent = `@keyframes slideIn { from { transform: translateX(100%); opacity: 0; } to { transform: translateX(0); opacity: 1; } }`;
    document.head.appendChild(style);
  }
  
  document.body.appendChild(notification);
  // 4 secondi per i messaggi brevi, di più per quelli lunghi (al più 12): prima anche gli errori con le istruzioni («il file è troppo
  // grande…», «il comune non risulta…») sparivano dopo 4 secondi, prima di poterli leggere
  const durata = Math.min(12000, Math.max(4000, 1500 + String(message == null ? '' : message).length * 55));
  setTimeout(() => { if (notification.parentNode) notification.remove(); }, durata);
}

// Modale di conferma personalizzata, al posto del confirm() nativo del
// browser (incoerente tra i browser mobile, in particolare quelli in-app
// come Gmail/Booking/Airbnb). Ritorna una Promise<boolean>.
function showConfirm(message, { confermaLabel = t('confirm.conferma'), annullaLabel = t('confirm.annulla') } = {}) {
  return new Promise(resolve => {
    document.querySelectorAll('.confirm-overlay .btn-secondary').forEach(el => el.click());      // una domanda ancora aperta vale «Annulla»

    const overlay = document.createElement('div');
    overlay.className = 'confirm-overlay';

    const box = document.createElement('div');
    box.className = 'confirm-box';

    const text = document.createElement('p');
    text.className = 'confirm-message';
    text.textContent = message;

    const actions = document.createElement('div');
    actions.className = 'button-group';

    const btnAnnulla = document.createElement('button');
    btnAnnulla.type = 'button';
    btnAnnulla.className = 'btn btn-secondary';
    btnAnnulla.textContent = annullaLabel;

    const btnConferma = document.createElement('button');
    btnConferma.type = 'button';
    btnConferma.className = 'btn btn-primary';
    btnConferma.textContent = confermaLabel;

    function chiudi(risultato) {
      overlay.remove();
      document.removeEventListener('keydown', onKeydown);
      resolve(risultato);
    }
    function onKeydown(e) {
      if (e.key === 'Escape') chiudi(false);
    }

    btnAnnulla.addEventListener('click', () => chiudi(false));
    btnConferma.addEventListener('click', () => chiudi(true));
    // un tocco fuori la chiude; non il secondo tocco di un doppio tocco sul pulsante che l'ha aperta: spariva prima di poterla leggere
    const aperta = performance.now();
    overlay.addEventListener('click', e => { if (e.target === overlay && performance.now() - aperta > 400) chiudi(false); });
    document.addEventListener('keydown', onKeydown);

    actions.appendChild(btnAnnulla);
    actions.appendChild(btnConferma);
    box.appendChild(text);
    box.appendChild(actions);
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    btnConferma.focus();
  });
}

// === GESTIONE TOGGLE ===
window.toggleComuneProvincia = function(ospiteNum) {
  const luogoNascitaSelect = document.querySelector(`select[name="ospite${ospiteNum}_luogo_nascita"]`);
  const comuneProvinciaWrapper = document.getElementById(`comune-provincia-wrapper-${ospiteNum}`);
  if (!luogoNascitaSelect || !comuneProvinciaWrapper) return;
  const luogoNascita = luogoNascitaSelect.value;
  const comuneInput = document.querySelector(`input[name="ospite${ospiteNum}_comune"]`);
  const provinciaSelect = document.querySelector(`select[name="ospite${ospiteNum}_provincia"]`);
  if (luogoNascita === "Italia") {
    comuneProvinciaWrapper.style.display = "block";
    if (comuneInput) comuneInput.required = true;
    if (provinciaSelect) provinciaSelect.required = true;
  } else {
    comuneProvinciaWrapper.style.display = "none";
    if (comuneInput) { comuneInput.required = false; comuneInput.value = ""; }
    if (provinciaSelect) { provinciaSelect.required = false; provinciaSelect.value = ""; }
  }
}

// === GESTIONE VERIFICA PRENOTAZIONE ===

// Una ricerca alla volta (con Invio ripetuto ne partivano altre), per al massimo 20 secondi (se il server non rispondeva, il pulsante restava su
// «Verifica in corso…» per sempre). La ferma chi intanto sceglie di compilare a mano: prima la risposta tardiva lo riportava al primo passo e
// riscriveva quello che aveva già scritto.
const ATTESA_VERIFICA = 20000;
let verifica = null;
function fermaVerifica() {
  if (verifica) verifica.abort();
  verifica = null;
}

// Funzione per verificare la prenotazione
window.verificaPrenotazione = async function() {
  if (verifica) return;
  const input = document.getElementById('numero-prenotazione');
  const numeroPrenotazione = input?.value?.trim();
  
  if (!numeroPrenotazione) {
    showNotification(t('notif.numeroMancante'), 'error');
    input?.focus();
    return;
  }
  
  const btn = document.querySelector('#step-0 .btn-primary');
  const originalText = btn?.innerHTML || t('step0.verifyBtn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = t('step0.verifyingBtn');
  }
  const questa = verifica = new AbortController(), scadenza = setTimeout(() => questa.abort(), ATTESA_VERIFICA);
  
  try {
    showNotification(t('notif.ricercaInCorso'), 'info');
    
    const response = await fetch(`${API_BASE_URL}/verifica-prenotazione`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ numeroPrenotazione }),
      signal: questa.signal
    });

    // Errore del server (non «numero non trovato», 404, né «troppi tentativi», 429): è un errore, non un numero sbagliato.
    // Prima anche questo caso diceva «Numero di prenotazione non trovato».
    if (response.status >= 500) throw new Error('verifica non riuscita (HTTP ' + response.status + ')');

    const result = await response.json();
    if (verifica !== questa) return;
    
    if (result.found && result.dati) {
      showNotification(t('notif.prenotazioneTrovata'), 'success');
      window.datiPrecompilati = true;
      numeroPrenotazioneVerificato = String(result.dati.numeroPrenotazione || numeroPrenotazione).trim();
      currentStep = 1;
      mostraStepCorrente();
      // precompilaDatiPrenotazione va chiamata dopo mostraStepCorrente(),
      // cioè a step visibile: buona norma per i controlli nativi, anche se
      // il vero bug della data (vedi commenti nella funzione) era legato a
      // readOnly e non alla visibilità.
      requestAnimationFrame(() => {
        sbloccaDatiPrenotazione();        // blocchi di una verifica precedente (ospite tornato indietro): si riparte puliti
        precompilaDatiPrenotazione(result.dati);
        completaBlocchiPrenotazione();    // quello che non si è potuto precompilare resta da compilare
        console.log('✅ [FIX] campo data-checkin dopo la precompilazione:', document.getElementById('data-checkin')?.value);
      });
    } else {
      // RESTA SULLA SCHERMATA - NON VA AVANTI
      showNotification(t('notif.prenotazioneNonTrovata'), 'error');
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = originalText;
      }
      input?.focus();
    }
  } catch (error) {
    if (verifica !== questa) return;
    console.error('Errore verifica prenotazione:', error);
    showNotification(senzaRete() || t('notif.erroreVerifica'), 'error');
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalText;
    }
    input?.focus();
  } finally {
    clearTimeout(scadenza);
    if (verifica === questa) verifica = null;
    // Il pulsante torna sempre com'era, anche dopo una verifica riuscita: il primo passo non si vede più, ma l'ospite può tornarci
    // con «Torna indietro». Prima restava disattivato con «Verifica in corso…» e la prenotazione non si poteva più verificare.
    if (btn) {
      btn.disabled = false;
      btn.textContent = t('step0.verifyBtn');
    }
  }
}

// Toglie i blocchi messi da precompilaDatiPrenotazione (data, appartamenti, ospiti, notti, sottotitolo «verificati»): i valori restano
// scritti, ma si possono cambiare. Serve a chi, dopo una verifica, torna indietro e sceglie «Non ho il numero di prenotazione»
// (prima i campi restavano bloccati anche compilando a mano) e prima di precompilare una seconda prenotazione.
function sbloccaDatiPrenotazione() {
  const dataInput = document.getElementById('data-checkin');
  if (dataInput) {
    dataInput.style.backgroundColor = '';
    const wrapper = dataInput.closest('.date-input-wrapper');
    const textInput = wrapper?.querySelector('.date-text-input');
    const pickerBtn = wrapper?.querySelector('.date-picker-btn');
    if (textInput) { textInput.readOnly = false; textInput.style.backgroundColor = ''; textInput.style.cursor = ''; }
    if (pickerBtn) { pickerBtn.disabled = false; pickerBtn.style.opacity = ''; pickerBtn.style.cursor = ''; }
  }
  document.querySelectorAll('.apartment-chip input[type="checkbox"]').forEach(cb => { cb.disabled = false; });
  const ospitiSelect = document.getElementById('numero-ospiti');
  if (ospitiSelect) { ospitiSelect.disabled = false; ospitiSelect.style.backgroundColor = ''; ospitiSelect.style.cursor = ''; }
  const nottiInput = document.getElementById('numero-notti');
  if (nottiInput) { nottiInput.readOnly = false; nottiInput.style.backgroundColor = ''; nottiInput.style.cursor = ''; }
  const sottotitolo = document.querySelector('#step-1 .step-subtitle');
  if (sottotitolo) sottotitolo.textContent = t(sottotitolo.getAttribute('data-i18n') || 'step1.subtitle');
}

// Dopo la precompilazione: un dato che non si è potuto precompilare resta da scegliere. Se nel foglio l'appartamento è scritto in un
// modo che non si riconosce (né «Torre» né «Corte»), o gli ospiti sono più di quelli del menu, quel campo prima restava bloccato e
// vuoto: l'ospite non poteva andare avanti. Senza appartamento riconosciuto si sblocca anche il numero di ospiti, che ne dipende.
function completaBlocchiPrenotazione() {
  const caselle = Array.from(document.querySelectorAll('.apartment-chip input[type="checkbox"]'));
  const nessunAppartamento = caselle.length > 0 && !caselle.some(cb => cb.checked);
  if (nessunAppartamento) caselle.forEach(cb => { cb.disabled = false; });
  const ospitiSelect = document.getElementById('numero-ospiti');
  if (ospitiSelect && ospitiSelect.disabled && (!ospitiSelect.value || nessunAppartamento)) {
    ospitiSelect.disabled = false;
    ospitiSelect.style.backgroundColor = '';
    ospitiSelect.style.cursor = '';
  }
}

// Funzione per saltare la verifica
window.saltaVerifica = function() {
  fermaVerifica();
  // Dopo una verifica riuscita e «Torna indietro»: chi sceglie di compilare a mano deve poter cambiare i dati
  if (window.datiPrecompilati) { sbloccaDatiPrenotazione(); aggiornaMaxOspiti(); }
  window.datiPrecompilati = false;
  numeroPrenotazioneVerificato = '';
  currentStep = 1;
  mostraStepCorrente();
  showNotification(t('notif.compilaManualmente'), 'info');
}

// Funzione per tornare alla verifica
window.tornaAVerifica = async function() {
  if (window.datiPrecompilati) {
    // Se i dati erano pre-compilati, chiedi conferma
    const confermato = await showConfirm(
      t('confirm.tornaVerifica')
    );
    if (confermato) {
      currentStep = 0;
      mostraStepCorrente();
    }
  } else {
    currentStep = 0;
    mostraStepCorrente();
  }
}


// === NAVIGAZIONE STEP ===
window.prossimoStep = function() {
  console.log(`🚀 prossimoStep - currentStep: ${currentStep}`);
  
  if (currentStep === 1) {
    if (!validaStep1()) return;
    if (!stepGenerated) {
      generaStepOspiti();
      stepGenerated = true;
    }
    currentStep = 2;
  } else if (currentStep >= 2 && currentStep <= numeroOspiti + 1) {
    const ospiteCorrente = currentStep - 1;
    console.log(`✅ Validazione ospite ${ospiteCorrente}...`);
    
    if (!validaStepOspite(ospiteCorrente)) return;
    
    if (currentStep === numeroOspiti + 1) {
      console.log('📋 === ULTIMO OSPITE - VAI AL RIEPILOGO ===');
      console.log(`Dati: ospiti=${numeroOspiti}, notti=${numeroNotti}, dataCheckin=${dataCheckin}`);
      
      // Verifica che l'elemento esista prima di chiamare preparaRiepilogo
      const summaryContent = document.getElementById('summary-content');
      if (!summaryContent) {
        console.error('❌ ERRORE CRITICO: #summary-content non trovato!');
        showNotification(t('notif.erroreRiepilogoCaricamento'), 'error');
        return;
      }
      
      preparaRiepilogo();
      currentStep = 99;
      
      // Verifica che il riepilogo sia stato effettivamente creato
      setTimeout(() => {
        if (summaryContent.children.length === 0) {
          console.error('❌ RIEPILOGO VUOTO DOPO preparaRiepilogo()!');
          showNotification(t('notif.erroreRiepilogoVisualizzazione'), 'error');
        } else {
          console.log('✅ Riepilogo visualizzato con successo:', summaryContent.children.length, 'sezioni');
        }
      }, 100);
    } else {
      currentStep++;
    }
  }
  
  mostraStepCorrente();
}

// === AGGIUNGI QUESTA FUNZIONE DI VERIFICA ALL'INIZIALIZZAZIONE ===


window.indietroStep = function() {
  if (currentStep === 99) {
    currentStep = numeroOspiti + 1;
  } else if (currentStep > 1) {
    currentStep--;
  }
  mostraStepCorrente();
}


// === VALIDAZIONE ===
function validaStep1() {
  const dataCheckinInput = document.getElementById("data-checkin");
  const numOspitiSelect = document.getElementById("numero-ospiti");
  const numNottiInput = document.getElementById("numero-notti");
  
  if (!dataCheckinInput?.value) {
    showNotification(t('valid.dataRichiesta'), "error");
    dataCheckinInput?.focus();
    return false;
  }

  // giorno locale (mezzanotte di qui), come «oggi» qui sotto: new Date('AAAA-MM-GG') è la mezzanotte UTC e, a ovest di Greenwich,
  // la data di oggi risultava «nel passato»
  const dataScelta = new Date(dataCheckinInput.value + 'T00:00:00');
  const oggi = new Date();
  oggi.setHours(0, 0, 0, 0);
  
  if (!window.datiPrecompilati && dataScelta < oggi) {
    showNotification(t('valid.dataPassato'), "error");
    dataCheckinInput?.focus();
    return false;
  }

  const appartamentiSelezionati = getAppartamentiSelezionati();
  if (appartamentiSelezionati.length === 0) {
    showNotification(t('valid.appartamentoRichiesto'), "error");
    document.getElementById('appartamento-group')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return false;
  }

  if (!numOspitiSelect?.value) {
    showNotification(t('valid.ospitiRichiesti'), "error");
    numOspitiSelect?.focus();
    return false;
  }

  const notti = parseInt(numNottiInput?.value) || 0;
  if (notti < 1) {
    showNotification(t('valid.nottiNonValide'), "error");
    numNottiInput?.focus();
    return false;
  }

  dataCheckin = dataCheckinInput.value;
  numeroOspiti = parseInt(numOspitiSelect.value);
  numeroNotti = notti;

  if (numeroOspiti > 1) {
    const tipoGruppoSelect = document.getElementById("tipo-gruppo");
    if (!tipoGruppoSelect?.value) {
      showNotification(t('valid.tipoGruppoRichiesto'), "error");
      tipoGruppoSelect?.focus();
      return false;
    }
  }

  // Passi degli ospiti già creati e numero di ospiti cambiato tornando a questo passo: si creano i passi che mancano (quelli già
  // compilati restano) e si aggiorna il pulsante dell'ultimo ospite. Prima, passando da 2 a 3 ospiti, dopo il secondo ospite la
  // pagina restava vuota, senza pulsanti.
  if (stepGenerated) generaStepOspiti();

  return true;
}


function validaStepOspite(numOspite) {
  const requiredFields = [
    { name: `ospite${numOspite}_cognome`, label: t('field.cognome') },
    { name: `ospite${numOspite}_nome`, label: t('field.nome') },
    { name: `ospite${numOspite}_genere`, label: t('field.genere') },
    { name: `ospite${numOspite}_nascita`, label: t('field.dataNascita') },
    { name: `ospite${numOspite}_cittadinanza`, label: t('field.cittadinanza') },
    { name: `ospite${numOspite}_luogo_nascita`, label: t('field.luogoNascita') }
  ];

  // ✅ CAMPI DOCUMENTO SOLO PER OSPITE 1
  if (numOspite === 1) {
    requiredFields.push(
      { name: `ospite1_tipo_documento`, label: t('field.tipoDocumento') },
      { name: `ospite1_numero_documento`, label: t('field.numeroDocumento') },
      { name: `ospite1_luogo_rilascio`, label: t('field.luogoRilascio') }
    );
  }

  for (const field of requiredFields) {
    const input = document.querySelector(`[name="${field.name}"]`);
    if (!input?.value?.trim()) {
      showNotification(t('valid.campoObbligatorio', { campo: field.label, n: numOspite }), 'error');
      input?.focus();
      return false;
    }
  }

  const luogoNascita = document.querySelector(`[name="ospite${numOspite}_luogo_nascita"]`)?.value;
  if (luogoNascita === "Italia") {
    const comune = document.querySelector(`input[name="ospite${numOspite}_comune"]`)?.value?.trim();
    const provincia = document.querySelector(`select[name="ospite${numOspite}_provincia"]`)?.value;
    if (!comune || !provincia) {
      showNotification(t('valid.comuneProvinciaObbligatori'), 'error');
      return false;
    }
  }

  // ✅ VALIDAZIONE MAGGIORENNE E DOCUMENTO SOLO PER OSPITE 1
  if (numOspite === 1) {
    const nascita = document.querySelector(`input[name="ospite1_nascita"]`)?.value;
    if (nascita) {
      const eta = calcolaEta(nascita);
      if (eta < 18) {
        showNotification(t('valid.maggiorenne'), "error");
        return false;
      }
    }
    
    // Servono entrambi i lati: si segnala il primo mancante e lo si porta
    // a schermo, così l'ospite vede subito dove intervenire.
    const mancanti = latiMancanti(1);
    if (mancanti.length > 0) {
      showNotification(t('valid.latoMancante', { lato: nomeLato(mancanti[0]) }), 'error');
      document.getElementById(`upload-side-1-${mancanti[0]}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }
  }

  return true;
}
/**
 * Valida che tutti i dati della prenotazione siano completi
 */
function validaPrenotazioneCompleta() {
  console.log('🔍 Validazione prenotazione completa...');
  
  // Verifica dati base prenotazione
  if (!dataCheckin) {
    showNotification(t('valid.dataMancante'), 'error');
    return false;
  }
  
  if (getAppartamentiSelezionati().length === 0) {
    showNotification(t('valid.appartamentoMancante'), 'error');
    return false;
  }
  
  if (!numeroOspiti || numeroOspiti < 1) {
    showNotification(t('valid.ospitiNonValidi'), 'error');
    return false;
  }
  
  // Verifica che tutti gli ospiti abbiano i dati obbligatori
  for (let i = 1; i <= numeroOspiti; i++) {
    const cognome = document.querySelector(`input[name="ospite${i}_cognome"]`)?.value?.trim();
    const nome = document.querySelector(`input[name="ospite${i}_nome"]`)?.value?.trim();
    const nascita = document.querySelector(`input[name="ospite${i}_nascita"]`)?.value;
    const genere = document.querySelector(`select[name="ospite${i}_genere"]`)?.value;
    const cittadinanza = document.querySelector(`select[name="ospite${i}_cittadinanza"]`)?.value;
    const luogoNascita = document.querySelector(`select[name="ospite${i}_luogo_nascita"]`)?.value;
    
    if (!cognome || !nome) {
      showNotification(t('valid.nomeCognomeMancante', { n: i }), 'error');
      return false;
    }
    
    if (!nascita) {
      showNotification(t('valid.dataNascitaMancante', { nome, cognome }), 'error');
      return false;
    }
    
    if (!genere) {
      showNotification(t('valid.genereMancante', { nome, cognome }), 'error');
      return false;
    }
    
    if (!cittadinanza) {
      showNotification(t('valid.cittadinanzaMancante', { nome, cognome }), 'error');
      return false;
    }
    
    if (!luogoNascita) {
      showNotification(t('valid.luogoNascitaMancante', { nome, cognome }), 'error');
      return false;
    }
    
    // Verifica comune/provincia se nato in Italia
    if (luogoNascita === 'Italia') {
      const comune = document.querySelector(`input[name="ospite${i}_comune"]`)?.value?.trim();
      const provincia = document.querySelector(`select[name="ospite${i}_provincia"]`)?.value;
      
      if (!comune || !provincia) {
        showNotification(t('valid.comuneProvinciaMancanti', { nome, cognome }), 'error');
        return false;
      }
    }
    
    // ✅ VERIFICA DOCUMENTI AGGIUNTIVI SOLO PER OSPITE 1
    if (i === 1) {
      const tipoDocumento = document.querySelector(`select[name="ospite1_tipo_documento"]`)?.value;
      const numeroDocumento = document.querySelector(`input[name="ospite1_numero_documento"]`)?.value?.trim();
      const luogoRilascio = document.querySelector(`select[name="ospite1_luogo_rilascio"]`)?.value;
      
      if (!tipoDocumento || !numeroDocumento || !luogoRilascio) {
        showNotification(t('valid.documentoIncompleto'), 'error');
        return false;
      }
      
      // ✅ VERIFICA FILE CARICATI (FRONTE + RETRO) SOLO PER OSPITE 1
      const latiDaCaricare = latiMancanti(1);
      if (latiDaCaricare.length > 0) {
        showNotification(t('valid.latoMancanteResponsabile', { lato: nomeLato(latiDaCaricare[0]) }), 'error');
        return false;
      }
    }
  }
  
  console.log('✅ Validazione completata con successo');
  return true;
}

// === DOCUMENTO RESPONSABILE: FRONTE + RETRO ===
// Il responsabile deve fornire SEMPRE due file distinti: fronte e retro del
// documento. Vale sia per l'upload da dispositivo sia per le foto scattate
// dalla fotocamera (due scatti separati, uno per lato). Ogni lato ha il
// proprio input file: `ospite1_documento_fronte` e `ospite1_documento_retro`.
const LATI_DOCUMENTO = ['fronte', 'retro'];

// Unica eccezione all'obbligo dei due file: il passaporto non ha un retro da
// fotografare, la pagina con i dati e la foto è una sola. Il confronto è per
// sottostringa in maiuscolo, così copre tutte le voci dell'elenco
// (PASSAPORTO ORDINARIO / DIPLOMATICO / DI SERVIZIO). Per aggiungere altri
// documenti senza retro basta estendere questo array.
const DOCUMENTI_SENZA_RETRO = ['PASSAPORTO'];

function inputDocumento(ospiteNum, lato) {
  return document.getElementById(`ospite${ospiteNum}_documento_${lato}`);
}

function tipoDocumentoSelezionato(ospiteNum) {
  return document.querySelector(`select[name="ospite${ospiteNum}_tipo_documento"]`)?.value || '';
}

function retroObbligatorio(ospiteNum) {
  const tipo = tipoDocumentoSelezionato(ospiteNum).toUpperCase();
  return !DOCUMENTI_SENZA_RETRO.some(senzaRetro => tipo.includes(senzaRetro));
}

// Lati effettivamente richiesti per il documento scelto.
function latiRichiesti(ospiteNum) {
  return retroObbligatorio(ospiteNum) ? LATI_DOCUMENTO : ['fronte'];
}

// Nome del lato nella lingua scelta dall'ospite (usato nelle notifiche e
// nei messaggi di errore, dove non basta l'attributo data-i18n).
function nomeLato(lato) {
  return t(lato === 'fronte' ? 'guest.latoFronte' : 'guest.latoRetro');
}

// Lati ancora da caricare, nell'ordine fronte -> retro.
function latiMancanti(ospiteNum) {
  return latiRichiesti(ospiteNum).filter(lato => !inputDocumento(ospiteNum, lato)?.files?.length);
}

// Messaggio di "caricamento completato": cambia se il retro non serve.
function chiaveCompletamento(ospiteNum) {
  return latiRichiesti(ospiteNum).length === 1 ? 'guest.documentoCompleto' : 'guest.documentiCompleti';
}

// Aggiorna la label del singolo riquadro (nome file o testo tradotto).
function aggiornaLabelUpload(ospiteNum, lato) {
  const input = inputDocumento(ospiteNum, lato);
  if (!input) return;
  const label = document.querySelector(`label[for="${input.id}"]`) || input.previousElementSibling;
  const riquadro = document.getElementById(`upload-side-${ospiteNum}-${lato}`);
  const file = input.files?.[0];

  if (file) {
    // Il nome del file non è una stringa traducibile: si toglie data-i18n,
    // altrimenti al cambio lingua applicaTraduzioni() riscriverebbe
    // "Scegli file" sopra un file in realtà già allegato.
    if (label) {
      label.removeAttribute('data-i18n');
      label.textContent = `✅ ${accorciaNomeFile(file.name)}`;
      label.classList.add('has-file');
    }
    riquadro?.classList.add('completo');
  } else {
    if (label) {
      label.setAttribute('data-i18n', 'guest.scegliFile');
      label.textContent = t('guest.scegliFile');
      label.classList.remove('has-file');
    }
    riquadro?.classList.remove('completo');
  }
}

// Contatore "X di 2 file caricati" sotto al titolo della sezione documento.
function aggiornaStatoDocumenti(ospiteNum) {
  const stato = document.getElementById(`upload-status-${ospiteNum}`);
  if (!stato) return;
  const richiesti = latiRichiesti(ospiteNum);
  const caricati = richiesti.length - latiMancanti(ospiteNum).length;
  const completo = caricati === richiesti.length;
  const chiave = completo ? chiaveCompletamento(ospiteNum) : 'guest.statoDocumenti';
  const params = { n: caricati, tot: richiesti.length };
  // data-i18n-key/params: così il contatore si ritraduce da solo se
  // l'ospite cambia lingua a documento già caricato.
  stato.setAttribute('data-i18n-key', chiave);
  stato.setAttribute('data-i18n-params', JSON.stringify(params));
  stato.textContent = t(chiave, params);
  stato.classList.toggle('completo', completo);
}

// Notifica unica dopo ogni caricamento: conferma il lato appena caricato e,
// se manca ancora l'altro, dice subito quale.
function notificaLatoCaricato(ospiteNum, lato) {
  const mancanti = latiMancanti(ospiteNum);
  if (mancanti.length === 0) {
    showNotification(t(chiaveCompletamento(ospiteNum) === 'guest.documentoCompleto'
      ? 'notif.documentoCompleto'
      : 'notif.documentiCompleti'), 'success');
  } else {
    showNotification(t('notif.latoCaricatoProsegui', {
      lato: nomeLato(lato),
      mancante: nomeLato(mancanti[0])
    }), 'info');
  }
}

// Con il passaporto il retro diventa facoltativo: il riquadro resta a schermo
// (se l'ospite vuole può comunque allegare una seconda pagina) ma perde
// l'asterisco, cambia il testo di aiuto e non blocca più la validazione.
// Richiamata all'onchange del tipo documento e dopo la creazione dello step.
window.aggiornaObbligoRetro = function(ospiteNum) {
  const riquadro = document.getElementById(`upload-side-${ospiteNum}-retro`);
  if (!riquadro) return;

  const obbligatorio = retroObbligatorio(ospiteNum);
  riquadro.classList.toggle('facoltativo', !obbligatorio);

  const asterisco = riquadro.querySelector('.required-mark');
  if (asterisco) asterisco.style.display = obbligatorio ? '' : 'none';

  const badge = riquadro.querySelector('.upload-side-badge');
  if (badge) badge.style.display = obbligatorio ? 'none' : '';

  const hint = riquadro.querySelector('.upload-side-hint');
  if (hint) {
    // Si aggiorna anche data-i18n, così il testo resta corretto se l'ospite
    // cambia lingua dopo aver scelto il tipo di documento.
    const chiave = obbligatorio ? 'guest.latoRetroHint' : 'guest.latoRetroPassaporto';
    hint.setAttribute('data-i18n', chiave);
    hint.textContent = t(chiave);
  }

  aggiornaStatoDocumenti(ospiteNum);
}

// Markup di un riquadro di upload (uno per lato).
function bloccoUploadLato(ospiteNum, lato) {
  const isFronte = lato === 'fronte';
  const keyTitolo = isFronte ? 'guest.latoFronte' : 'guest.latoRetro';
  const keyHint = isFronte ? 'guest.latoFronteHint' : 'guest.latoRetroHint';
  const keyFoto = isFronte ? 'guest.fotografaFronte' : 'guest.fotografaRetro';
  const inputId = `ospite${ospiteNum}_documento_${lato}`;
  const suffisso = `${ospiteNum}-${lato}`;

  return `
            <div class="upload-side" id="upload-side-${suffisso}">
              <button type="button" class="upload-side-togli" onclick="togliFileDocumento(${ospiteNum}, '${lato}', event)"><svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/></svg><span class="testo-nascosto" data-i18n="guest.togliFile">${t('guest.togliFile')}</span></button>
              <div class="upload-side-header">
                <span class="upload-side-step">${isFronte ? '1' : '2'}</span>
                <span class="upload-side-title" data-i18n="${keyTitolo}">${t(keyTitolo)}</span>
                <span class="required-mark">*</span>
                ${isFronte ? '' : `<span class="upload-side-badge" data-i18n="guest.facoltativo" style="display: none;">${t('guest.facoltativo')}</span>`}
              </div>
              <p class="upload-side-hint" data-i18n="${keyHint}">${t(keyHint)}</p>
              <div class="upload-group">
                <label for="${inputId}" class="upload-label" data-i18n="guest.scegliFile">${t('guest.scegliFile')}</label>
                <input type="file" id="${inputId}" name="${inputId}"
                       class="upload-input" accept="image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf"
                       onchange="handleFileUpload(this, ${ospiteNum}, '${lato}')">
              </div>
              <div class="camera-group">
                <button type="button" class="camera-btn" onclick="openCamera(${ospiteNum}, '${lato}')" data-i18n="${keyFoto}">${t(keyFoto)}</button>
              </div>
              <div id="camera-preview-${suffisso}" class="camera-preview" style="display: none;">
                <video id="camera-video-${suffisso}" autoplay playsinline></video>
                <canvas id="camera-canvas-${suffisso}" style="display: none;"></canvas>
                <div class="camera-controls">
                  <button type="button" class="capture-btn" onclick="capturePhoto(${ospiteNum}, '${lato}')" data-i18n="guest.scatta">${t('guest.scatta')}</button>
                  <button type="button" class="close-camera-btn" onclick="closeCamera(${ospiteNum}, '${lato}')" data-i18n="guest.chiudi">${t('guest.chiudi')}</button>
                </div>
              </div>
            </div>`;
}

// === SCANSIONE DEL DOCUMENTO (facoltativa) ===
// Lettura automatica dei dati dal documento, tutta nel browser dell'ospite: docs/scansione-documenti.md.
//  'spenta' → il modulo è identico a prima: nessun pulsante, nessun file in più, nessuna richiesta.
//  'prova'  → compare solo aprendo il check-in con «#scansione=prova» in fondo all'indirizzo (per provarla in produzione
//             senza che gli ospiti la vedano).
//  'attiva' → compare a tutti.
// Spegnimento d'emergenza: rimettere 'spenta'. Il codice della scansione (scansione/) si scarica dopo l'apertura della pagina (preparaFile);
// le librerie dell'OCR (circa 4,5 MB) solo alla prima foto da leggere.
const SCANSIONE_DOCUMENTI = 'attiva';   // 07/11/2026: 'attiva', decisione del titolare dopo le prove ('prova' dal 05/11/2026)
// letto subito: dopo il caricamento daAreaClienti() toglie il frammento «#…» dall'indirizzo
const scansioneInProva = /(?:^#|&)scansione=prova(?:&|$)/.test(window.location.hash || '');

function scansioneDisponibile() {
  if (!(SCANSIONE_DOCUMENTI === 'attiva' || (SCANSIONE_DOCUMENTI === 'prova' && scansioneInProva))) return false;
  try {
    // WebAssembly e Worker servono al motore di lettura; senza (browser molto vecchi) si compila solo a mano, come prima
    return typeof WebAssembly === 'object' && typeof Worker === 'function' && 'noModule' in HTMLScriptElement.prototype;
  } catch (e) { return false; }
}

// Scansione in cima al passo di ogni ospite: le foto del documento (da fotografare o caricare) e, sotto, i campi che si compilano
// da soli. Nessuna scelta «a mano / scansione»: i campi restano sempre lì da scrivere (richiesta del titolare, 06/11/2026).
// Con la scansione spenta: stringa vuota, il passo è quello di prima.
// sezioneDocumento: il riquadro «Documento di identità» del responsabile, che nasce già qui in cima. Prima nasceva in fondo al passo e lo
// portava su il codice della scansione, appena arrivava: l'ospite lo vedeva saltare di mille pixel sotto le dita. Le due righe sotto il
// riquadro diranno com'è andata la lettura del fronte e del retro (il posto è già preso, così i campi non si spostano). Per gli altri
// ospiti il blocco compare quando c'è qualcosa da mostrare (avviaScansione): non si vede mai un riquadro vuoto.
function bloccoScansione(i, sezioneDocumento) {
  if (!scansioneDisponibile()) return '';
  if (!sezioneDocumento) return `<div class="scan-doc" id="scan-doc-${i}" hidden>
        <div class="scan-pannello" id="scan-pannello-${i}"></div>
      </div>
      `;
  return `<div class="scan-doc" id="scan-doc-${i}">
        <div class="scan-pannello scan-responsabile" id="scan-pannello-${i}">
        ${sezioneDocumento}<p class="scan-lato-stato" data-stato-lato="1" data-prefisso="guest.latoFronte">&nbsp;</p>
        <p class="scan-lato-stato" data-stato-lato="2" data-prefisso="guest.latoRetro">&nbsp;</p>
        </div>
      </div>
      `;
}

// Codice della scansione: si scarica una volta sola. Prima i tre file, insieme (il primo chiede gli altri due: uno dopo l'altro, su una rete
// lenta, erano due attese), poi import() li trova già nella memoria del browser. Così, se la rete manca, si può riprovare: di un import()
// fallito, invece, molti iPhone si ricordano fino alla ricarica della pagina e non chiedono più quel file (WebKit, bug 319492).
let moduloScansione = null, scansioneInArrivo = null, scansioneMancante = false;
function caricaScansione() {
  if (!scansioneInArrivo) {
    const file = ['./scansione/scansione-documento.js', './scansione/lettura-documento.js', './scansione/immagine.js'];
    scansioneInArrivo = Promise.all(file.map(async f => { const r = await fetch(f); if (!r.ok) throw new Error('HTTP ' + r.status); await r.arrayBuffer(); }))
      .then(() => import('./scansione/scansione-documento.js'))
      .then(m => (moduloScansione = m), e => { scansioneInArrivo = null; throw e; });
  }
  return scansioneInArrivo;
}

// Ogni passo di un ospite la avvia una volta: alla creazione del passo o, se il codice non era arrivato, quando lo si apre o torna la rete.
const scansioniAvviate = new Set();
async function avviaScansione(n) {
  const blocco = document.getElementById(`scan-doc-${n}`);
  if (!blocco || scansioniAvviate.has(n)) return;
  try {
    if (!moduloScansione) await caricaScansione();      // se è già qui (preparaFile) non si aspetta: il passo compare già completo
    if (scansioniAvviate.has(n)) return;
    scansioniAvviate.add(n);
    moduloScansione.apri(n, {
      t, applicaTraduzioni, onCambioLingua, traduciPaese, traduciDocumento, stati, province, inputDocumento,
      numeroOspiti: () => numeroOspiti,
      // una lettura finita quando l'ospite è già al riepilogo: il riepilogo mostra i dati che partiranno
      compilato: () => { if (currentStep === 99) preparaRiepilogo(); }
    });
    // se il codice arriva mentre l'ospite sta già scrivendo (la rete è tornata adesso) il blocco compare sopra i campi: quello in uso resta fermo
    const campo = blocco.hidden && blocco.parentNode.contains(document.activeElement) ? document.activeElement : null, prima = campo && campo.getBoundingClientRect().top;
    blocco.hidden = false;
    if (campo) window.scrollBy(0, campo.getBoundingClientRect().top - prima);
  } catch (e) {
    // il modulo non si scarica (rete, browser): niente scansione, si compila a mano come prima e il riquadro del documento resta dov'è, con
    // il file e la fotocamera di sempre; il check-in non si blocca
    if (!scansioneMancante) { scansioneMancante = true; showNotification(t('scan.nonDisponibile'), 'error'); }
  }
}

// Un lavoro che può aspettare: si fa quando il telefono è libero (dove il browser non lo sa dire, come su molti iPhone, dopo «altrimenti» ms)
const quandoLibero = (f, altrimenti) => (window.requestIdleCallback ? window.requestIdleCallback(f, { timeout: 5000 }) : setTimeout(f, altrimenti));

// File che servono dai passi degli ospiti in poi: il codice della scansione e l'elenco dei comuni (circa 120 KB in tutto). Si scaricano appena
// la pagina è aperta e il telefono non ha altro da fare: al passo «Ospite 1» sono già qui, senza attese, e una pagina rimasta aperta mentre il
// sito si aggiorna non chiede più file della versione di prima, che in rete non ci sono più. Se non arrivano si riprova a quel passo.
function preparaFile() {
  if (scansioneDisponibile()) caricaScansione().then(preparaStepOspiti, () => {});
  if (window.ElencoComuni) window.ElencoComuni.carica();
}
window.addEventListener('load', () => quandoLibero(preparaFile, 1000));
window.addEventListener('online', () => { if (scansioneMancante && currentStep >= 2) avviaScansione(currentStep - 1); });

// === GENERAZIONE STEP OSPITI ===
// Si preparano appena l'ospite sceglie quanti sono (o lo dice la prenotazione), uno alla volta e quando il telefono non ha altro da fare: al tocco
// su «Avanti» sono già pronti. Prima si creavano tutti in quel momento e con nove ospiti un telefono lento restava fermo mezzo secondo. È solo
// un anticipo: ciò che manca lo crea, come sempre, il tocco su «Avanti» (prossimoStep, validaStep1).
function preparaStepOspiti() {
  const ospiti = parseInt(document.getElementById('numero-ospiti').value, 10) || 0;
  if (!ospiti || document.getElementById(`step-${ospiti + 1}`) || (scansioneDisponibile() && !moduloScansione)) return;
  generaStepOspiti(ospiti, 1);
  quandoLibero(preparaStepOspiti, 50);
}

function generaStepOspiti(ospiti = numeroOspiti, quanti = ospiti) {
  const form = document.getElementById('checkin-form');
  const stepFinal = document.getElementById('step-final');
  if (!form || !stepFinal) return;
  
  for (let i = 1; i <= ospiti && quanti > 0; i++) {
    if (document.getElementById(`step-${i + 1}`)) continue;      // passo già creato: resta com'è, con i dati già scritti
    quanti--;
    const stepDiv = document.createElement('div');
    stepDiv.className = 'step';
    stepDiv.id = `step-${i + 1}`;
    
    // ✅ CAMPI DOCUMENTO SOLO PER OSPITE 1 (sezioneDocumento: il riquadro con le foto; con la scansione sta in cima al passo, vedi bloccoScansione)
    let campiDocumento = '', sezioneDocumento = '';
    
    // Opzioni Paese/documento: il value inviato al backend resta SEMPRE il
    // nome italiano (coerente con Google Sheets, PDF proprietario, Stripe);
    // data-i18n-country/doctype permette a applicaTraduzioni() di aggiornare
    // solo l'etichetta visibile se l'ospite cambia lingua più avanti.
    const opzioniStati = stati.map(stato =>
      `<option value="${stato}" data-i18n-country="${stato}">${traduciPaese(stato)}</option>`
    ).join('');
    const opzioniProvince = province.map(prov => `<option value="${prov}">${prov}</option>`).join('');

    if (i === 1) {
      const opzioniDocumenti = tipiDocumento.map(tipo =>
        `<option value="${tipo}" data-i18n-doctype="${tipo}">${traduciDocumento(tipo)}</option>`
      ).join('');

      campiDocumento = `
        <div class="form-group">
          <label class="form-label" for="ospite1_tipo_documento" data-i18n="guest.tipoDocumento">Tipo documento *</label>
          <select id="ospite1_tipo_documento" name="ospite1_tipo_documento" class="form-select" required
                  onchange="aggiornaObbligoRetro(1)">
            <option value="" data-i18n="guest.selezionaTipoDocumento">Seleziona tipo documento</option>
            ${opzioniDocumenti}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="ospite1_numero_documento" data-i18n="guest.numeroDocumento">Numero documento *</label>
          <input type="text" id="ospite1_numero_documento" name="ospite1_numero_documento" 
                 class="form-input" required placeholder="Es. AA1234567" maxlength="20" pattern="[A-Za-z0-9]+">
        </div>
        <div class="form-group">
          <label class="form-label" for="ospite1_luogo_rilascio" data-i18n="guest.luogoRilascio">Luogo rilascio documento *</label>
          <select id="ospite1_luogo_rilascio" name="ospite1_luogo_rilascio" class="form-select" required>
            <option value="" data-i18n="guest.selezionaLuogoRilascio">Seleziona luogo rilascio</option>
            ${opzioniStati}
          </select>
        </div>
        `;
      sezioneDocumento = `<div class="document-section${scansioneDisponibile() ? ' scan-documento-in-alto' : ''}" style="grid-column: 1 / -1;">
          <h3 class="document-title" data-i18n="guest.documentoTitolo">📄 Documento di identità</h3>
          <p class="document-subtitle" data-i18n="guest.documentoSottotitolo">Servono due file: il fronte e il retro del documento (foto o PDF). Con il passaporto basta la pagina con i dati.</p>
          <p class="document-subtitle identity-hint" data-i18n="guest.documentoAvvisoIdentita">${t('guest.documentoAvvisoIdentita')}</p>
          <p class="upload-status" id="upload-status-1" data-i18n-key="guest.statoDocumenti" data-i18n-params='{"n":0}'>${t('guest.statoDocumenti', { n: 0 })}</p>
          <div class="document-upload">
${bloccoUploadLato(1, 'fronte')}
${bloccoUploadLato(1, 'retro')}
          </div>
        </div>
      `;
      if (!scansioneDisponibile()) campiDocumento += sezioneDocumento;
    }

    const titoloOspite = t('guest.title', { n: i }) + (i === 1 ? t('guest.responsabileTag') : '');

    stepDiv.innerHTML = `
      <div class="step-header">
        <h2 class="step-title" data-i18n-key="guest.title" data-i18n-params='${JSON.stringify({ n: i })}'${i === 1 ? ' data-i18n-suffix="guest.responsabileTag"' : ''}>${titoloOspite}</h2>
        <p class="step-subtitle" data-i18n="guest.subtitle">Inserisci i dati dell'ospite</p>
      </div>
      ${bloccoScansione(i, sezioneDocumento)}<div class="form-grid">
        <div class="form-group">
          <label class="form-label" for="ospite${i}_cognome" data-i18n="guest.cognome">Cognome *</label>
          <input type="text" id="ospite${i}_cognome" name="ospite${i}_cognome" class="form-input" required maxlength="50">
        </div>
        <div class="form-group">
          <label class="form-label" for="ospite${i}_nome" data-i18n="guest.nome">Nome *</label>
          <input type="text" id="ospite${i}_nome" name="ospite${i}_nome" class="form-input" required maxlength="50">
        </div>
        <div class="form-group">
          <label class="form-label" for="ospite${i}_genere" data-i18n="guest.genere">Genere *</label>
          <select id="ospite${i}_genere" name="ospite${i}_genere" class="form-select" required>
            <option value="" data-i18n="guest.selezionaGenere">Seleziona genere</option>
            <option value="M" data-i18n="guest.maschio">Maschio</option>
            <option value="F" data-i18n="guest.femmina">Femmina</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="ospite${i}_nascita" data-i18n="guest.dataNascita">Data di nascita *</label>
          <input type="date" id="ospite${i}_nascita" name="ospite${i}_nascita" 
                 class="form-input" required max="${new Date().toISOString().split('T')[0]}" min="1900-01-01">
        </div>
        <div class="form-group">
          <label class="form-label" for="ospite${i}_cittadinanza" data-i18n="guest.cittadinanza">Cittadinanza *</label>
          <select id="ospite${i}_cittadinanza" name="ospite${i}_cittadinanza" class="form-select" required>
            <option value="" data-i18n="guest.selezionaCittadinanza">Seleziona cittadinanza</option>
            ${opzioniStati}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="ospite${i}_luogo_nascita" data-i18n="guest.luogoNascita">Luogo di nascita *</label>
          <select id="ospite${i}_luogo_nascita" name="ospite${i}_luogo_nascita" 
                  class="form-select" required onchange="toggleComuneProvincia(${i})">
            <option value="" data-i18n="guest.selezionaLuogoNascita">Seleziona luogo nascita</option>
            ${opzioniStati}
          </select>
        </div>
        <div id="comune-provincia-wrapper-${i}" style="display: none;" class="form-group full-width">
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="ospite${i}_comune" data-i18n="guest.comune">Comune *</label>
              <input type="text" id="ospite${i}_comune" name="ospite${i}_comune" 
                     class="form-input" placeholder="Es. Napoli" data-i18n-placeholder="guest.comunePlaceholder" maxlength="50">
            </div>
            <div class="form-group">
              <label class="form-label" for="ospite${i}_provincia" data-i18n="guest.provincia">Provincia *</label>
              <select id="ospite${i}_provincia" name="ospite${i}_provincia" class="form-select">
                <option value="" data-i18n="guest.selezionaProvincia">Seleziona provincia</option>
                ${opzioniProvince}
              </select>
            </div>
          </div>
        </div>
        ${campiDocumento}
      </div>
      
      <div class="button-group">
        <button type="button" class="btn btn-secondary" onclick="indietroStep()" data-i18n="guest.backBtn">← Indietro</button>
        <button type="button" class="btn btn-primary" onclick="prossimoStep()" data-i18n="${i === ospiti ? 'guest.nextBtnSummary' : 'guest.nextBtnMore'}">
          ${i === ospiti ? t('guest.nextBtnSummary') : t('guest.nextBtnMore')}
        </button>
      </div>
    `;
    // segnaposto del numero del documento nella lingua dell'ospite (nel markup è scritto in italiano: «Es.»)
    stepDiv.querySelector('#ospite1_numero_documento')?.setAttribute('data-i18n-placeholder', 'guest.numeroDocumentoPlaceholder');
    form.insertBefore(stepDiv, stepFinal);
    applicaTraduzioni(stepDiv);
    // campi con elenco scrivibili e comune con l'elenco dei comuni (campi-elenco.js): le select restano quelle di sempre
    if (typeof window.potenziaCampiElenco === 'function') window.potenziaCampiElenco(stepDiv);
    if (i === 1) aggiornaObbligoRetro(1);
    if (scansioneDisponibile()) avviaScansione(i);
  }
  aggiornaPulsantiOspiti(ospiti);
}

// Il pulsante «avanti» dei passi degli ospiti: «Vai al riepilogo» sull'ultimo, «Prossimo ospite» sugli altri. Il numero di ospiti
// può cambiare tornando al passo 1: prima il testo restava quello del momento in cui il passo era stato creato.
function aggiornaPulsantiOspiti(ospiti) {
  for (let i = 1; ; i++) {
    const btn = document.querySelector(`#step-${i + 1} .button-group .btn-primary`);
    if (!btn) break;
    const chiave = i === ospiti ? 'guest.nextBtnSummary' : 'guest.nextBtnMore';
    if (btn.getAttribute('data-i18n') !== chiave) {
      btn.setAttribute('data-i18n', chiave);
      btn.textContent = t(chiave);
    }
  }
}

// === RIEPILOGO ===
// Si rifà da capo arrivando all'ultimo passo, cambiando lingua e se la scansione compila un dato.
function preparaRiepilogo() {
  console.log('📋 === PREPARAZIONE RIEPILOGO ===');
  
  const totale = calcolaTotale();
  const summaryContent = document.getElementById('summary-content');
  
  if (!summaryContent) {
    console.error('❌ Elemento summary-content non trovato!');
    return;
  }
  
  console.log('✅ Container riepilogo trovato');
  console.log(`💰 Totale calcolato: €${totale.toFixed(2)}`);
  
  summaryContent.innerHTML = '';
  
  const fragment = document.createDocumentFragment();
  
  // === SEZIONE DETTAGLI SOGGIORNO ===
  const dettagliSection = document.createElement('div');
  dettagliSection.className = 'summary-section';
  
  const appartamenti = getAppartamentiSelezionati();
  const appartamentoDisplay = appartamenti.length === 1 
    ? nomeAppartamentoTradotto(appartamenti[0])
    : appartamenti.map(a => nomeAppartamentoTradotto(a)).join('<br>➕ ');
  
  const dataFormatted = formatDataItaliana(dataCheckin);
  
  console.log('📍 Dettagli:', { dataCheckin, appartamenti, numeroOspiti, numeroNotti });
  
  dettagliSection.innerHTML = `
    <h3 style="font-size: 1.5rem; color: #6c5f55; margin-bottom: 20px;" data-i18n="summary.dettagliTitle">📍 Dettagli soggiorno</h3>
    <div class="summary-item">
      <span data-i18n="summary.dataCheckin">Data Check-in:</span>
      <span><strong>${dataFormatted}</strong></span>
    </div>
    <div class="summary-item">
      <span data-i18n="summary.appartamenti">Appartamento/i:</span>
      <span><strong>${appartamentoDisplay}</strong></span>
    </div>
    <div class="summary-item">
      <span data-i18n="summary.numeroOspiti">Numero ospiti:</span>
      <span><strong>${numeroOspiti}</strong></span>
    </div>
    <div class="summary-item">
      <span data-i18n="summary.numeroNotti">Numero notti:</span>
      <span><strong>${numeroNotti}</strong></span>
    </div>
  `;
  fragment.appendChild(dettagliSection);
  
  // === SEZIONE OSPITI ===
  const ospitiSection = document.createElement('div');
  ospitiSection.className = 'summary-section';
  ospitiSection.style.marginTop = '20px';
  
  let ospitiHTML = '<h3 style="font-size: 1.5rem; color: #6c5f55; margin-bottom: 20px;" data-i18n="summary.ospitiTitle">👥 Ospiti</h3>';
  
  // i nomi come li ha scritti l'ospite: copiati dalla riga del passaporto («ROSSI<<ANNA») prima sparivano dal primo «<» in poi
  const comeScritto = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  for (let i = 1; i <= numeroOspiti; i++) {
    const cognome = document.querySelector(`input[name="ospite${i}_cognome"]`)?.value || '';
    const nome = document.querySelector(`input[name="ospite${i}_nome"]`)?.value || '';
    const nascita = document.querySelector(`input[name="ospite${i}_nascita"]`)?.value || '';
    const eta = nascita ? calcolaEta(nascita) : 0;
    const etaChiave = eta >= ETA_MINIMA_IMPOSTA ? 'summary.etaSoggetta' : 'summary.etaEsente';
    
    ospitiHTML += `
      <div class="guest-summary" style="background: white; padding: 15px; border-radius: 10px; margin-bottom: 12px; border: 1px solid #dccfb6;">
        <strong style="color: #6c5f55; font-size: 1.05rem; display: block;">${comeScritto(cognome)} ${comeScritto(nome)}</strong>
        ${i === 1 ? `<span style="color: #7a2e39; font-size: 0.9rem; display: block;" data-i18n="summary.responsabile">(Responsabile)</span>` : ''}
        <span class="age" style="color: #6c5f55; font-size: 0.9rem; display: block; margin-top: 5px;"
              data-i18n-key="${etaChiave}" data-i18n-params='${JSON.stringify({ eta })}'>
          ${t(etaChiave, { eta })}
        </span>
      </div>
    `;
  }
  
  ospitiSection.innerHTML = ospitiHTML;
  fragment.appendChild(ospitiSection);
  
  // === SEZIONE TOTALE ===
  const totaleSection = document.createElement('div');
  totaleSection.className = 'summary-section';
  totaleSection.style.marginTop = '20px';
  totaleSection.innerHTML = `
    <h3 style="font-size: 1.5rem; color: #6c5f55; margin-bottom: 20px;" data-i18n="summary.totaleTitle">💰 Totale tassa di soggiorno</h3>
    <div class="total-amount" style="font-size: 2rem; font-weight: 700; color: #7a2e39; text-align: center; margin: 20px 0; padding: 20px; background: linear-gradient(135deg, rgba(176, 141, 60, 0.1) 0%, rgba(122, 46, 57, 0.1) 100%); border-radius: 12px;">
      €${totale.toFixed(2)}
    </div>
    <small class="tax-note" style="display: block; text-align: center; color: #6c5f55; font-size: 0.85rem; font-style: italic; margin-top: 10px;" data-i18n="summary.totaleNota">
      Tassa di €1,50 per notte per ospiti dai 14 anni in su, fino a un massimo di 10 notti
    </small>
  `;
  fragment.appendChild(totaleSection);
  
  summaryContent.appendChild(fragment);
  
  console.log('✅ Riepilogo inserito nel DOM');
  console.log('📋 === FINE PREPARAZIONE RIEPILOGO ===');
  
  aggiornaBottonePagamento(totale);

  // ✅ FIX: i blocchi appena inseriti (dettagli soggiorno, ospiti, totale,
  // pulsante indietro) hanno gli attributi data-i18n già pronti, ma finché
  // nessuno passa a ritradurre il DOM restano con il testo italiano scritto
  // nel template. Per gli step ospite questo sweep veniva già fatto in
  // generaStepOspiti(); qui mancava, quindi al primo caricamento del
  // riepilogo (non solo al cambio lingua) il testo statico restava in
  // italiano anche con EN/DE selezionato.
  // Solo questo passo: gli altri sono già tradotti, e con nove ospiti rifare anche i loro elenchi dei paesi bloccava il telefono.
  applicaTraduzioni(document.getElementById('step-final'));
}

// === FUNZIONE DI DEBUG ===
// Aggiungi questa funzione per testare il riepilogo
window.testRiepilogo = function() {
  console.log('🧪 Test visualizzazione riepilogo');
  
  // Verifica che l'elemento esista
  const summaryContent = document.getElementById('summary-content');
  console.log('Container riepilogo:', summaryContent);
  
  if (!summaryContent) {
    console.error('❌ #summary-content NON TROVATO nel DOM!');
    console.log('HTML del form:', document.getElementById('checkin-form')?.innerHTML.substring(0, 500));
    return;
  }
  
  // Verifica che i dati siano presenti
  console.log('Dati globali:', {
    currentStep,
    numeroOspiti,
    numeroNotti,
    dataCheckin,
    stepGenerated
  });
  
  // Forza preparazione riepilogo
  console.log('🔄 Forzando preparazione riepilogo...');
  preparaRiepilogo();
  
  // Verifica il contenuto
  console.log('Contenuto summary-content:', summaryContent.innerHTML.substring(0, 500));
}
// SOSTITUISCI TUTTA LA FUNZIONE con questa:
function aggiornaBottonePagamento(totale) {
  if (preparazione) return;      // il pagamento sta partendo (cambio di lingua): il pulsante resta quello, fermo
  const finalStep = document.getElementById('step-final');
  const buttonGroup = finalStep?.querySelector('.button-group');
  if (!buttonGroup) return;
  const importo = totale.toFixed(2);
  buttonGroup.innerHTML = `
    <button type="button" class="btn btn-secondary" onclick="indietroStep()" data-i18n="stepFinal.backBtn">← Indietro</button>
    <button type="button" class="btn btn-primary btn-payment" id="btn-procedi-pagamento" disabled onclick="procediAlPagamento()"
            data-i18n-key="payment.payButton" data-i18n-params='${JSON.stringify({ amount: importo })}'>
      ${t('payment.payButton', { amount: importo })}
    </button>
  `;
  
  // Gestione checkbox privacy
  setTimeout(() => {
    const privacyCheckbox = document.getElementById('privacy-presa-visione');
    const paymentBtn = document.getElementById('btn-procedi-pagamento');
    
    if (privacyCheckbox && paymentBtn) {
      paymentBtn.disabled = !privacyCheckbox.checked;
      
      // La funzione può essere richiamata più volte (es. dopo un cambio
      // lingua, per ritradurre l'importo): l'input privacy invece resta
      // sempre lo stesso elemento del DOM, quindi il listener va agganciato
      // una volta sola, altrimenti si accumulano copie duplicate e la
      // notifica di presa visione comparirebbe più volte.
      if (privacyCheckbox.dataset.listenerAgganciato !== 'true') {
        privacyCheckbox.addEventListener('change', function() {
          const btn = document.getElementById('btn-procedi-pagamento');
          if (btn) btn.disabled = !this.checked;
          if (this.checked) {
            showNotification(t('notif.privacyAccettata'), 'success');
          }
        });
        privacyCheckbox.dataset.listenerAgganciato = 'true';
      }
    }
  }, 100);
}

// === UPLOAD FILE DOCUMENTO ===
// I telefoni generano spesso nomi file molto lunghi (es. screenshot,
// foto della galleria). Senza accorciarli, il testo mandava in overflow
// la label e "spingeva" fuori schermo la colonna accanto nella griglia
// fronte/retro documento.
function accorciaNomeFile(nome, maxLen = 22) {
  if (!nome || nome.length <= maxLen) return nome;
  const puntoIdx = nome.lastIndexOf('.');
  const estensione = puntoIdx > 0 ? nome.slice(puntoIdx) : '';
  const base = puntoIdx > 0 ? nome.slice(0, puntoIdx) : nome;
  const maxBase = Math.max(maxLen - estensione.length - 1, 3);
  return base.slice(0, maxBase) + '…' + estensione;
}

window.handleFileUpload = function(input, ospiteNum, lato) {
  // `lato` arriva dal markup ('fronte' / 'retro'); in fallback lo si deduce
  // dall'id dell'input (ospite1_documento_fronte -> fronte).
  const latoEffettivo = lato || input?.id?.split('_').pop();
  const file = input.files?.[0];

  if (file) {
    // Il limite qui era fissato a 2 MB, PRIMA che la compressione (più sotto,
    // comprimiImmagineBase64) avesse la possibilità di agire — quella riduce
    // qualunque immagine a ~600 KB ridimensionandola a 1024px. Una foto scattata
    // con un telefono moderno (spesso 4-8 MB) veniva quindi rifiutata anche se
    // la pipeline di compressione l'avrebbe gestita senza problemi. Il limite
    // qui serve solo a scartare file anomali, non foto normali: alzato a 20 MB.
    const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20 MB

    if (file.size > MAX_FILE_SIZE) {
      const fileSizeMB = (file.size / 1024 / 1024).toFixed(2);
      showNotification(t('notif.fileTroppoGrande', { size: fileSizeMB }), 'error');
      input.value = '';
      aggiornaLabelUpload(ospiteNum, latoEffettivo);
      aggiornaStatoDocumenti(ospiteNum);
      return;
    }

    // solo foto JPG e PNG e PDF (06/11/2026, richiesta del titolare; prima anche WebP). Sull'iPhone la galleria consegna le foto in JPG.
    const allowedTypes = ['image/jpeg', 'image/png', 'application/pdf'];
    if (!allowedTypes.includes(file.type)) {
      showNotification(t('notif.formatoNonSupportato'), 'error');
      input.value = '';
      aggiornaLabelUpload(ospiteNum, latoEffettivo);
      aggiornaStatoDocumenti(ospiteNum);
      return;
    }
  }

  aggiornaLabelUpload(ospiteNum, latoEffettivo);
  aggiornaStatoDocumenti(ospiteNum);

  if (file) notificaLatoCaricato(ospiteNum, latoEffettivo);
}

// PDF troppo grande (14/11/2026): un PDF non si comprime, e oltre LIMITE_PDF_KB l'invio dei dati lo rifiuta («il file del documento è troppo
// grande anche dopo compressione»). Prima lo si scopriva solo premendo «Continua al pagamento», dopo aver compilato tutti i passi. Ora il
// PDF si rifiuta alla scelta, con il limite scritto, come gli altri file non adatti (stesso aggiornamento del riquadro). Il controllo sta
// qui, prima di handleFileUpload (ascolto in fase di cattura sulla pagina): il file troppo grande non arriva a quella funzione.
const LIMITE_PDF_KB = 900;      // lo stesso limite di raccogliDatiPrenotazioneConCompressione (900 KB dopo la compressione)
document.addEventListener('change', function(e) {
  const input = e.target;
  if (!input || !input.classList || !input.classList.contains('upload-input') || input.type !== 'file') return;
  const m = /^ospite(\d+)_documento_(fronte|retro)$/.exec(input.id || '');
  if (m) nuovaScelta(m[1], m[2]);
  const file = input.files && input.files[0];
  if (!file || file.type !== 'application/pdf' || file.size <= LIMITE_PDF_KB * 1024) return;
  e.stopImmediatePropagation();
  const dimensioneKB = Math.round(file.size / 1024);
  input.value = '';
  if (m) { aggiornaLabelUpload(parseInt(m[1], 10), m[2]); aggiornaStatoDocumenti(parseInt(m[1], 10)); }
  showNotification(t('notif.pdfTroppoGrande', { size: dimensioneKB, max: LIMITE_PDF_KB }), 'error');
}, true);

// Su ogni lato vale l'ultima cosa fatta dall'ospite: file scelto, scatto o ✕ hanno un numero progressivo. Uno scatto diventa un file dopo un
// momento (su un telefono lento anche qualche secondo): se intanto è successo altro, si scarta invece di prendere il posto della scelta nuova.
const ultimaScelta = {};
function nuovaScelta(ospiteNum, lato) {
  const chiave = `${ospiteNum}-${lato}`;
  return (ultimaScelta[chiave] = (ultimaScelta[chiave] || 0) + 1);
}

// La ✕ in alto a destra di un lato caricato (06/11/2026, richiesta del titolare): toglie il file sbagliato senza doverne scegliere
// un altro. Il riquadro torna com'era prima del caricamento (etichetta, contatore dei file); la ✕ si vede solo con un file
// (classe «completo», checkin.css). Con la scansione accesa si tolgono anche i dati letti da quel lato (scansione-documento.js).
window.togliFileDocumento = function(ospiteNum, lato, evento) {
  const input = inputDocumento(ospiteNum, lato);
  if (!input) return;
  nuovaScelta(ospiteNum, lato);
  input.value = '';
  aggiornaLabelUpload(ospiteNum, lato);
  aggiornaStatoDocumenti(ospiteNum);
  // da tastiera (click con detail 0) la ✕ sparisce: il fuoco passa al campo file dello stesso lato
  if (evento && evento.detail === 0) input.focus();
};

console.log('✅ Documento responsabile: fronte + retro obbligatori (solo fronte per il passaporto) - supporto fino a 9 ospiti');

// === GESTIONE FOTOCAMERA ===
let currentStream = null;
// Una sola fotocamera aperta per volta: se l'ospite passa dal fronte al retro
// senza chiudere la precedente, lo stream della prima va fermato (altrimenti
// resta la spia della camera accesa e su alcuni Android il secondo
// getUserMedia fallisce).
let cameraApertaKey = null;

function chiaveCamera(ospiteNum, lato) {
  return `${ospiteNum}-${lato}`;
}

window.openCamera = async function(ospiteNum, lato) {
  const latoEffettivo = lato || 'fronte';
  const chiave = chiaveCamera(ospiteNum, latoEffettivo);

  // Telefono: fotocamera a tutto schermo con il riquadro del documento (fotocamera.js). La foto è ritagliata sul documento e
  // arriva nel riquadro di caricamento come quella di prima (stesso nome, stesso campo file). Altrimenti: anteprima nel riquadro.
  if (window.FotocameraDocumento && window.FotocameraDocumento.disponibile()) {
    if (cameraApertaKey) { const [numPrecedente, latoPrecedente] = cameraApertaKey.split('-'); closeCamera(numPrecedente, latoPrecedente); }
    window.FotocameraDocumento.apri({
      titolo: t(latoEffettivo === 'fronte' ? 'guest.fotografaFronte' : 'guest.fotografaRetro'),
      onFoto: tela => fotoDalRiquadro(ospiteNum, latoEffettivo, tela),
      onErrore: err => showNotification(t('notif.fotocameraErrore', { msg: (err && err.message) || '' }), 'error')
    });
    return;
  }

  if (cameraApertaKey && cameraApertaKey !== chiave) {
    const [numPrecedente, latoPrecedente] = cameraApertaKey.split('-');
    closeCamera(numPrecedente, latoPrecedente);
  }

  const preview = document.getElementById(`camera-preview-${chiave}`);
  const video = document.getElementById(`camera-video-${chiave}`);
  if (!preview || !video) return;

  try {
    const constraints = { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } };
    currentStream = await navigator.mediaDevices.getUserMedia(constraints);
    video.srcObject = currentStream;
    preview.style.display = 'block';
    cameraApertaKey = chiave;
    preview.scrollIntoView({ behavior: 'smooth', block: 'center' });
    showNotification(t('notif.fotocameraAttivata'), 'info');
  } catch (err) {
    try {
      const fallbackConstraints = { video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } };
      currentStream = await navigator.mediaDevices.getUserMedia(fallbackConstraints);
      video.srcObject = currentStream;
      preview.style.display = 'block';
      cameraApertaKey = chiave;
      showNotification(t('notif.fotocameraFrontale'), 'info');
    } catch (fallbackErr) {
      showNotification(t('notif.fotocameraErrore', { msg: fallbackErr.message }), 'error');
    }
  }
}

// Foto della fotocamera con il riquadro: come capturePhoto (stesso nome di file, stesso campo, stessi aggiornamenti), ma dalla tela
// già ritagliata sul documento; lato lungo 1600 px, JPEG di qualità 0,85 (resta sotto 1 MB come le foto di prima).
async function fotoDalRiquadro(ospiteNum, lato, tela) {
  const scelta = nuovaScelta(ospiteNum, lato);
  const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
  // lato lungo 2000 px (quello su cui lavora la lettura del documento); all'invio la foto si comprime come quelle caricate
  // (comprimiImmagineBase64), e vale lo stesso limite dei file caricati (20 MB)
  const file = await window.FotocameraDocumento.inFile(tela, `documento_ospite_${ospiteNum}_${timestamp}.jpg`, 2000).catch(() => null);
  tela.width = 0; tela.height = 0;
  if (scelta !== ultimaScelta[`${ospiteNum}-${lato}`]) return;
  if (!file) { showNotification(t('notif.erroreCattura'), 'error'); return; }
  if (file.size > 20 * 1024 * 1024) { showNotification(t('notif.fotoTroppoPesante'), 'error'); return; }
  const fileInput = inputDocumento(ospiteNum, lato);
  if (fileInput) {
    const dt = new DataTransfer();
    dt.items.add(file);
    fileInput.files = dt.files;
    aggiornaLabelUpload(ospiteNum, lato);
    aggiornaStatoDocumenti(ospiteNum);
  }
  notificaLatoCaricato(ospiteNum, lato);
  // manca ancora un lato: si fotografa subito anche quello (due scatti di fila, come prima), se intanto l'ospite non ha già aperto lui la
  // fotocamera (si chiudeva e riapriva), caricato quel lato o cambiato passo
  const [altro] = latiMancanti(ospiteNum);
  if (altro) setTimeout(() => {
    if (!window.FotocameraDocumento.aperta() && latiMancanti(ospiteNum).includes(altro) && currentStep === ospiteNum + 1) openCamera(ospiteNum, altro);
  }, 500);
}

window.capturePhoto = function(ospiteNum, lato) {
  const latoEffettivo = lato || 'fronte';
  const chiave = chiaveCamera(ospiteNum, latoEffettivo);
  const video = document.getElementById(`camera-video-${chiave}`);
  const canvas = document.getElementById(`camera-canvas-${chiave}`);
  if (!video || !canvas) return;

  const ctx = canvas.getContext('2d');

  // ✅ RIDUZIONE RISOLUZIONE AUTOMATICA per rispettare limite 1 MB
  const maxWidth = 1280;
  const maxHeight = 720;

  let width = video.videoWidth;
  let height = video.videoHeight;

  if (width > maxWidth || height > maxHeight) {
    if (width > height) {
      height = (height / width) * maxWidth;
      width = maxWidth;
    } else {
      width = (width / height) * maxHeight;
      height = maxHeight;
    }
  }

  canvas.width = width;
  canvas.height = height;
  ctx.drawImage(video, 0, 0, width, height);

  // ✅ COMPRESSIONE AGGRESSIVA: qualità 0.7
  canvas.toBlob((blob) => {
    if (!blob) {
      showNotification(t('notif.erroreCattura'), 'error');
      return;
    }

    if (blob.size > 1 * 1024 * 1024) {
      showNotification(t('notif.fotoTroppoPesante'), 'error');
      return;
    }

    const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
    // Il lato NON va nel nome file qui: viene aggiunto come prefisso in fase
    // di raccolta dati (fronte_... / retro_...), così foto e file caricati
    // arrivano al proprietario con la stessa convenzione di nome.
    const fileName = `documento_ospite_${ospiteNum}_${timestamp}.jpg`;
    const file = new File([blob], fileName, { type: 'image/jpeg' });
    const fileInput = inputDocumento(ospiteNum, latoEffettivo);

    if (fileInput) {
      const dt = new DataTransfer();
      dt.items.add(file);
      fileInput.files = dt.files;
      aggiornaLabelUpload(ospiteNum, latoEffettivo);
      aggiornaStatoDocumenti(ospiteNum);
    }

    closeCamera(ospiteNum, latoEffettivo);
    notificaLatoCaricato(ospiteNum, latoEffettivo);

    // Se manca ancora un lato, si apre direttamente la fotocamera per
    // quello: l'ospite che sta fotografando deve fare due scatti.
    const mancanti = latiMancanti(ospiteNum);
    if (mancanti.length > 0) {
      setTimeout(() => openCamera(ospiteNum, mancanti[0]), 600);
    }
  }, 'image/jpeg', 0.7);
}

window.closeCamera = function(ospiteNum, lato) {
  const latoEffettivo = lato || 'fronte';
  const chiave = chiaveCamera(ospiteNum, latoEffettivo);
  const preview = document.getElementById(`camera-preview-${chiave}`);
  if (currentStream) {
    currentStream.getTracks().forEach(track => track.stop());
    currentStream = null;
  }
  if (preview) preview.style.display = 'none';
  if (cameraApertaKey === chiave) cameraApertaKey = null;
}

// === PAGAMENTO ===
// Dal tocco su «Continua al pagamento» ai campi della carta passano alcuni secondi (foto, salvataggio, Stripe). In quel tempo la preparazione è una
// sola: prima bastava togliere e rimettere la spunta dell'informativa, o cambiare lingua, per riattivare il pulsante e farne partire un'altra.
// Chi torna ai dati la ferma: prima il pagamento si apriva lo stesso, con i dati di prima, in un passo che non si vedeva più.
let preparazione = null;
function iniziaPreparazione() {
  if (moduloScansione) moduloScansione.interrompi(false);      // una lettura ancora in corso non cambia più i dati che stanno partendo
  document.getElementById('privacy-presa-visione').disabled = true;
  return (preparazione = {});
}
function fermaPreparazione() {
  if (!preparazione) return;
  preparazione = null;
  const privacy = document.getElementById('privacy-presa-visione');
  privacy.disabled = false;
  const pulsante = document.querySelector('.btn-payment');
  if (pulsante) { pulsante.disabled = !privacy.checked; pulsante.innerHTML = t('payment.payButton', { amount: calcolaTotale().toFixed(2) }); }
}
const senzaRete = () => (navigator.onLine === false ? t('notif.senzaRete') : '');

// La pagina torna com'era dalla memoria del browser («indietro» dopo essere usciti). Dalla pagina di Stripe: il riepilogo si sblocca (il pulsante
// restava su «Creazione pagamento…»). Dopo un pagamento riuscito: si riparte da capo, come quando il browser non ha tenuto la pagina, così lo
// stesso check-in non si paga due volte.
window.addEventListener('pageshow', e => {
  if (!e.persisted) return;
  if (pagamentoNellaPagina && pagamentoNellaPagina.inCorso) { window.location.reload(); return; }
  if (pagamentoNellaPagina && preparazione) chiudiPagamentoNellaPagina();
  fermaPreparazione();
});

window.procediAlPagamento = async function() {
  const privacyCheckbox = document.getElementById('privacy-presa-visione');
  if (!privacyCheckbox?.checked) {
    showNotification(t('notif.privacyRichiesta'), 'error');
    privacyCheckbox?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  
  if (!validaPrenotazioneCompleta()) return;
  
  if (preparazione) return;
  const questa = iniziaPreparazione();
  const payButton = document.querySelector('.btn-payment');
  if (payButton) {
    payButton.disabled = true;
    payButton.innerHTML = t('payment.preparazioneDati');
  }
  
  try {
    showNotification(t('notif.raccoltaDocumenti'), 'info');
    
    // ✅ Raccogli dati completi
    const datiCompleti = await raccogliDatiPrenotazioneConCompressione();
    if (preparazione !== questa) return;

    // Pre-verifica dei dati per la comunicazione Alloggiati Web (comune di nascita,
    // caratteri ammessi...). Blocca solo per problemi che l'ospite può correggere;
    // se il servizio non risponde si prosegue (i dati vengono riverificati dopo il pagamento).
    if (payButton) payButton.innerHTML = t('payment.verificaDati');
    const problemiAlloggiati = await verificaDatiAlloggiati(datiCompleti);
    if (preparazione !== questa) return;
    if (problemiAlloggiati.length > 0) {
      mostraProblemiAlloggiati(problemiAlloggiati);
      if (payButton) {
        payButton.disabled = false;
        payButton.innerHTML = t('payment.payButton', { amount: calcolaTotale().toFixed(2) });
      }
      return;
    }
    
    // ✅ CRITICAL: Genera tempSessionId PRIMA di salvare
    const tempSessionId = 'temp_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    console.log('🔑 CREATO temp_session_id:', tempSessionId);
    
    // ✅ Verifica dati prima del salvataggio
    console.log('📊 DATI DA SALVARE:', {
      ospiti: datiCompleti.ospiti?.length,
      documenti: datiCompleti.documenti?.length,
      appartamento: datiCompleti.appartamento,
      totale: datiCompleti.totale,
      dataCheckin: datiCompleti.dataCheckin
    });
    
    const payloadSize = JSON.stringify(datiCompleti).length;
    const payloadSizeMB = (payloadSize / 1024 / 1024).toFixed(2);
    
    console.log(`📦 Dimensione payload: ${payloadSizeMB} MB (${payloadSize} bytes)`);
    
    if (payloadSize > 4 * 1024 * 1024) {
      showNotification(t('notif.documentiGrandi'), 'info');
    }
    
    if (payButton) payButton.innerHTML = t('payment.salvataggioDati');
    
    // ✅ Salvataggio con timeout aumentato
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45000);
    
    try {
      const salvataggioResponse = await fetch(`${API_BASE_URL}/salva-dati-temporanei`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({
          sessionId: tempSessionId,  // ✅ USA LO STESSO ID
          datiPrenotazione: datiCompleti
        }),
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      if (!salvataggioResponse.ok) {
        const errorText = await salvataggioResponse.text();
        console.error('❌ Errore HTTP salvataggio:', salvataggioResponse.status, errorText);
        const errHttp = new Error('Salvataggio fallito (HTTP ' + salvataggioResponse.status + ')');
        // da un'anteprima di Vercel il server non registra nulla (api/_sito.js): l'ospite va mandato all'indirizzo ufficiale
        errHttp.code = /"codice":"anteprima"/.test(errorText) ? 'ANTEPRIMA' : 'SALVATAGGIO_FALLITO';
        throw errHttp;
      }
      
      const result = await salvataggioResponse.json();
      console.log('💾 Risposta salvataggio:', result);
      
      if (!result.success) {
        const errSalv = new Error(result.error || 'Salvataggio fallito');
        errSalv.code = 'SALVATAGGIO_FALLITO';
        throw errSalv;
      }
      
      console.log('✅ Dati temporanei salvati');
      
    } catch (fetchError) {
      clearTimeout(timeoutId);
      
      if (fetchError.name === 'AbortError') {
        const errTimeout = new Error('Timeout salvataggio dati (45s)');
        errTimeout.code = 'TIMEOUT_SALVATAGGIO';
        throw errTimeout;
      }
      throw fetchError;
    }
    
    if (preparazione !== questa) return;
    if (payButton) payButton.innerHTML = t('payment.creazionePagamento');
    
    // ✅ Passa tempSessionId a Stripe
    await creaLinkPagamentoConSessionId(datiCompleti, tempSessionId);
    
  } catch (error) {
    if (preparazione !== questa) return;
    fermaPreparazione();
    console.error('💥 Errore nel processo di pagamento:', error);
    console.error('Stack:', error.stack);
    
    if (payButton) {
      payButton.disabled = false;
      payButton.innerHTML = t('payment.payButton', { amount: calcolaTotale().toFixed(2) });
    }
    
    let errorMessage;
    
    switch (error.code) {
      case 'TIMEOUT_SALVATAGGIO':
        errorMessage = t('payment.timeoutSalvataggio');
        break;
      case 'SALVATAGGIO_FALLITO':
        errorMessage = t('payment.salvataggioFallito');
        break;
      case 'ANTEPRIMA':
        errorMessage = t('payment.anteprima');
        break;
      case 'DOCUMENTO_TROPPO_GRANDE': {
        const suggerimento = error.tipoSuggerimento === 'pdf'
          ? t('payment.suggerimentoPdf')
          : t('payment.suggerimentoFoto');
        // Con due file caricati serve dire all'ospite QUALE dei due rifare.
        errorMessage = error.lato
          ? t('payment.latoTroppoGrande', { lato: nomeLato(error.lato), size: error.sizeKB, suggerimento })
          : t('payment.documentoTroppoGrande', { size: error.sizeKB, suggerimento });
        break;
      }
      case 'IMPOSSIBILE_PROCESSARE':
        errorMessage = t('payment.impossibileProcessare');
        break;
      case 'PAYLOAD_TROPPO_GRANDE':
        errorMessage = t('payment.payloadTroppoGrande', { mb: error.payloadMB });
        break;
      default:
        errorMessage = senzaRete() || t('payment.erroreGenerico');
    }
    
    showNotification(errorMessage, 'error');
  }
}

// === PRE-VERIFICA DATI ALLOGGIATI WEB ===
// Invia SOLO i campi anagrafici (mai le immagini) all'endpoint di verifica, che non
// salva nulla. Ritorna l'elenco dei problemi correggibili dall'ospite; [] se è tutto
// a posto oppure se la verifica non è disponibile (timeout, rete, tabelle assenti).
async function verificaDatiAlloggiati(dati) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);
  try {
    const resp = await fetch(`${API_BASE_URL}/verifica-dati-alloggiati`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        dataCheckin: dati.dataCheckin,
        numeroOspiti: dati.numeroOspiti,
        numeroNotti: dati.numeroNotti,
        tipoGruppo: dati.tipoGruppo,
        ospiti: dati.ospiti
      }),
      signal: controller.signal
    });
    if (!resp.ok) return [];
    const esito = await resp.json();
    if (!esito || esito.disponibile !== true || esito.ok === true) return [];
    return Array.isArray(esito.problemi) ? esito.problemi : [];
  } catch (e) {
    console.warn('Pre-verifica Alloggiati non disponibile: si prosegue');
    return [];
  } finally {
    clearTimeout(timeoutId);
  }
}

const ETICHETTA_CAMPO_ALLOGGIATI = {
  cognome: 'field.cognome',
  nome: 'field.nome',
  comune: 'guest.comuneEtichetta',
  numero_documento: 'field.numeroDocumento'
};

// Mostra il primo problema e porta l'ospite al passo e al campo da correggere.
function mostraProblemiAlloggiati(problemi) {
  const p = problemi[0];
  const n = parseInt(p.ospite, 10) || 1;
  const campo = t(ETICHETTA_CAMPO_ALLOGGIATI[p.campo] || 'field.nome');
  let messaggio;
  if (p.codice === 'comune_non_trovato') {
    const sugg = Array.isArray(p.suggerimenti) && p.suggerimenti.length
      ? t('alloggiati.suggerimenti', { elenco: p.suggerimenti.join(', ') })
      : '';
    messaggio = t('alloggiati.comuneNonTrovato', { n }) + sugg;
  } else if (p.codice === 'troppo_lungo') {
    messaggio = t('alloggiati.troppoLungo', { n, campo });
  } else {
    messaggio = t('alloggiati.caratteriNonAmmessi', { n, campo });
  }
  if (problemi.length > 1) messaggio += ' ' + t('alloggiati.altriProblemi', { quanti: problemi.length - 1 });
  currentStep = n + 1;
  mostraStepCorrente();
  const input = document.querySelector(`[name="ospite${n}_${p.campo}"]`);
  if (input) setTimeout(() => input.focus(), 400);
  showNotification(messaggio, 'error');
}

// ✅ NUOVA FUNZIONE: Compressione immagini
async function comprimiImmagineBase64(base64String, maxSizeKB = 150) { // ⬅️ RIDOTTO a 150KB
  return new Promise((resolve, reject) => {
    const matches = base64String.match(/^data:([^;]+);base64,(.+)$/);
    if (!matches) {
      resolve(base64String);
      return;
    }
    
    const mimeType = matches[1];
    const base64Data = matches[2];
    
    if (!mimeType.startsWith('image/')) {
      resolve(base64String);
      return;
    }
    
    const currentSizeKB = (base64Data.length * 0.75) / 1024;
    
    if (currentSizeKB <= maxSizeKB) {
      console.log(`✅ Immagine già sotto ${maxSizeKB}KB (${currentSizeKB.toFixed(2)}KB)`);
      resolve(base64String);
      return;
    }
    
    console.log(`🔄 Compressione immagine: ${currentSizeKB.toFixed(2)}KB → target ${maxSizeKB}KB`);
    
    const img = new Image();
    img.onload = function() { try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      
      // ✅ RIDUZIONE MOLTO AGGRESSIVA
      let width = img.width;
      let height = img.height;
      const maxDimension = 1024; // ⬅️ Ridotto da 1280
      
      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = (height / width) * maxDimension;
          width = maxDimension;
        } else {
          width = (width / height) * maxDimension;
          height = maxDimension;
        }
      }
      
      canvas.width = width;
      canvas.height = height;
      ctx.drawImage(img, 0, 0, width, height);
      
      // ✅ COMPRESSIONE MOLTO AGGRESSIVA
      let quality = 0.6; // ⬅️ Inizia da 0.6 invece di 0.7
      let compressed = canvas.toDataURL('image/jpeg', quality);
      let compressedSizeKB = (compressed.split(',')[1].length * 0.75) / 1024;
      
      while (compressedSizeKB > maxSizeKB && quality > 0.1) {
        quality -= 0.05;
        compressed = canvas.toDataURL('image/jpeg', quality);
        compressedSizeKB = (compressed.split(',')[1].length * 0.75) / 1024;
      }
      
      if (!compressedSizeKB) throw new Error('tela vuota');
      console.log(`✅ Compresso: ${currentSizeKB.toFixed(2)}KB → ${compressedSizeKB.toFixed(2)}KB (qualità ${(quality * 100).toFixed(0)}%)`);
      resolve(compressed);
    } catch (e) { resolve(base64String); } };      // telefono senza memoria per la tela: resta il file originale (chi chiama ne controlla il peso)
    
    img.onerror = () => {
      console.warn('⚠️ Errore caricamento immagine, uso originale');
      resolve(base64String);
    };
    
    img.src = base64String;
  });
}

// ✅ NUOVA FUNZIONE: Raccogli dati con compressione
// ✅ COMPRESSIONE DOCUMENTI CON VALIDAZIONE E STATISTICHE
async function raccogliDatiPrenotazioneConCompressione() {
  const appartamenti = getAppartamentiSelezionati();
  const appartamentoValore = appartamenti.length === 1 
    ? appartamenti[0] 
    : appartamenti.join(' + ');

  console.log('🏠 APPARTAMENTO SELEZIONATO:', appartamentoValore);

  const datiPrenotazione = {
    dataCheckin: dataCheckin,
    appartamento: appartamentoValore, // ✅ CRITICAL
    numeroOspiti: numeroOspiti,
    numeroNotti: numeroNotti,
    tipoGruppo: document.getElementById('tipo-gruppo')?.value || null,
    totale: calcolaTotale(),
    lingua: getLingua(), // Lingua scelta dall'ospite: usata da crea-pagamento-stripe.js
                          // (locale pagina Stripe) e da invia-email-ospite.js (email finale).
                          // Google Sheets, il PDF al proprietario e la Questura ricevono
                          // sempre i dati in italiano, indipendentemente da questo campo.
    ospiti: [],
    documenti: [],
    timestamp: new Date().toISOString()
  };

  // Raccogli dati ospiti
  for (let i = 1; i <= numeroOspiti; i++) {
    const ospite = {
      numero: i,
      cognome: document.querySelector(`input[name="ospite${i}_cognome"]`)?.value?.trim(),
      nome: document.querySelector(`input[name="ospite${i}_nome"]`)?.value?.trim(),
      genere: document.querySelector(`select[name="ospite${i}_genere"]`)?.value,
      nascita: document.querySelector(`input[name="ospite${i}_nascita"]`)?.value,
      eta: 0,
      cittadinanza: document.querySelector(`select[name="ospite${i}_cittadinanza"]`)?.value,
      luogoNascita: document.querySelector(`select[name="ospite${i}_luogo_nascita"]`)?.value
    };
    
    if (ospite.nascita) ospite.eta = calcolaEta(ospite.nascita);
    
    if (ospite.luogoNascita === 'Italia') {
      ospite.comune = document.querySelector(`input[name="ospite${i}_comune"]`)?.value?.trim();
      ospite.provincia = document.querySelector(`select[name="ospite${i}_provincia"]`)?.value;
    }
    
    if (i === 1) {
      ospite.tipoDocumento = document.querySelector(`select[name="ospite1_tipo_documento"]`)?.value;
      ospite.numeroDocumento = document.querySelector(`input[name="ospite1_numero_documento"]`)?.value?.trim();
      ospite.luogoRilascio = document.querySelector(`select[name="ospite1_luogo_rilascio"]`)?.value;
      ospite.isResponsabile = true;
    }
    
    datiPrenotazione.ospiti.push(ospite);
  }
  
  // Raccogli documento responsabile: SEMPRE due file (fronte + retro).
  // L'array `documenti` contiene un elemento per lato, con ospiteNumero = 1 e
  // un campo `lato` che il backend usa per nominare l'allegato dell'email al
  // gestore (api/_email-gestore.js: "documento-fronte.jpg" ecc.).
  showNotification(t('notif.caricamentoDocResponsabile'), 'info');

  let documentiRaccolti = 0;

  for (const lato of LATI_DOCUMENTO) {
    const fileInput = inputDocumento(1, lato);
    const file = fileInput?.files?.[0];
    if (!file) continue;

    try {
      const originalSizeMB = (file.size / 1024 / 1024).toFixed(2);
      console.log(`📸 Documento responsabile (${lato}): ${originalSizeMB} MB (originale)`);

      const base64 = await fileToBase64(file);
      // Con due documenti invece di uno il target per lato scende da 700 a
      // 600 KB e il tetto da 1200 a 900 KB: anche nel caso peggiore (due file
      // al massimo consentito) il payload resta ben sotto il limite di ~4.5 MB
      // che Vercel impone sull'intera richiesta.
      const base64Finale = await comprimiImmagineBase64(base64, 600);
      const sizeKB = (base64Finale.split(',')[1].length * 0.75) / 1024;

      if (sizeKB > 900) {
        const errGrande = new Error(`Documento ${lato} troppo grande anche dopo compressione (${sizeKB.toFixed(0)} KB)`);
        errGrande.code = 'DOCUMENTO_TROPPO_GRANDE';
        errGrande.sizeKB = sizeKB.toFixed(0);
        errGrande.lato = lato;
        errGrande.tipoSuggerimento = file.type === 'application/pdf' ? 'pdf' : 'foto';
        throw errGrande;
      }

      console.log(`✅ Documento responsabile (${lato}) compresso: ${sizeKB.toFixed(2)} KB`);

      datiPrenotazione.documenti.push({
        ospiteNumero: 1,
        lato: lato,
        // Mai il nome originale del file: può contenere nome e cognome dell'ospite.
        nomeFile: `documento_${lato}`,
        tipo: file.type,
        dimensione: base64Finale.split(',')[1].length,
        base64: base64Finale
      });

      documentiRaccolti++;

    } catch (error) {
      console.error(`❌ Errore conversione documento (${lato}):`, error);
      if (error.code === 'DOCUMENTO_TROPPO_GRANDE') {
        throw error;
      }
      const errProc = new Error(`Impossibile processare il documento (${lato})`);
      errProc.code = 'IMPOSSIBILE_PROCESSARE';
      errProc.lato = lato;
      throw errProc;
    }
  }

  // Verifica finale
  const payloadSize = JSON.stringify(datiPrenotazione).length;
  const payloadSizeMB = (payloadSize / 1024 / 1024).toFixed(2);
  
  console.log(`📦 PAYLOAD FINALE:`, {
    size: `${payloadSizeMB} MB`,
    ospiti: datiPrenotazione.ospiti.length,
    documenti: datiPrenotazione.documenti.length,
    appartamento: datiPrenotazione.appartamento,
    totale: datiPrenotazione.totale
  });
  
  if (payloadSize > 4 * 1024 * 1024) {
    const errPayload = new Error(`Payload troppo grande (${payloadSizeMB} MB)`);
    errPayload.code = 'PAYLOAD_TROPPO_GRANDE';
    errPayload.payloadMB = payloadSizeMB;
    throw errPayload;
  }
  
  // Con il passaporto il retro non è richiesto: il confronto va fatto sui lati
  // effettivamente obbligatori, non sempre su due.
  if (documentiRaccolti >= latiRichiesti(1).length) {
    showNotification(t('notif.docResponsabileCaricato'), 'success');
  }
  
  return datiPrenotazione;
}


const ATTESA_PAGAMENTO = 30000;
// Verso la pagina di Stripe: il riepilogo resta fermo finché la pagina cambia (tornando con «indietro» si sblocca: «pageshow»).
function vaiSuStripe(indirizzo) {
  preparazione = preparazione || {};
  window.location.href = indirizzo;
}
// Crea il pagamento sul server: la risposta, o un errore se non arriva in 30 secondi (prima si aspettava per sempre su «Creazione pagamento…»).
// Riprovare è sicuro: di un pagamento la cui risposta non è arrivata l'ospite non ha mai visto la pagina.
async function chiediPagamento(corpo) {
  const controllo = new AbortController(), scadenza = setTimeout(() => controllo.abort(), ATTESA_PAGAMENTO);
  try {
    const risposta = await fetch(`${API_BASE_URL}/crea-pagamento-stripe`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(corpo), signal: controllo.signal });
    if (!risposta.ok) throw new Error('crea-pagamento-stripe: HTTP ' + risposta.status + ' ' + (await risposta.text()).slice(0, 300));
    return await risposta.json();
  } finally { clearTimeout(scadenza); }
}

async function creaLinkPagamentoConSessionId(datiPrenotazione, tempSessionId) {
  const questa = preparazione;
  console.log("💳 Creazione link pagamento Stripe");

  const isLocalhost = window.location.hostname === 'localhost' || 
                     window.location.hostname === '127.0.0.1';

  if (isLocalhost) {
    console.log("🧪 MODALITÀ TEST");
    await new Promise(resolve => setTimeout(resolve, 2000));
    if (preparazione !== questa) return;
    const sessionId = 'test_session_' + Date.now();
    window.location.href = `successo-pagamento.html?session_id=${sessionId}&temp_session=${tempSessionId}&success=true&lang=${getLingua()}`;
    return;
  }

  try {
    // Solo ciò che serve a creare il pagamento (importo ricalcolato dal server in base
    // alle date di nascita, numero di notti, dati del soggiorno). Niente nomi, documenti
    // o immagini: quei dati restano solo nel salvataggio temporaneo (salva-dati-temporanei).
    const datiConMetadata = {
      dataCheckin: datiPrenotazione.dataCheckin,
      appartamento: datiPrenotazione.appartamento,
      numeroOspiti: datiPrenotazione.numeroOspiti,
      numeroNotti: datiPrenotazione.numeroNotti,
      tipoGruppo: datiPrenotazione.tipoGruppo,
      totale: datiPrenotazione.totale,
      lingua: datiPrenotazione.lingua,
      timestamp: datiPrenotazione.timestamp,
      ospiti: (datiPrenotazione.ospiti || []).map(o => ({
        numero: o.numero,
        nascita: o.nascita,
        isResponsabile: o.isResponsabile === true
      })),
      tempSessionId: tempSessionId,
      numeroPrenotazione: numeroPrenotazioneVerificato || undefined,
      // si torna all'indirizzo da cui l'ospite è partito (il server accetta solo quelli del check-in: api/_sito.js)
      successUrl: `${new URL('successo-pagamento.html', window.location.href).href}?session_id={CHECKOUT_SESSION_ID}&temp_session=${tempSessionId}&lang=${getLingua()}`,
      cancelUrl: `${window.location.href}?canceled=true`,
      ui: 'elements' // campi della carta nella pagina, se il server ha la chiave pubblicabile; altrimenti risponde con la pagina di Stripe
    };
    
    const result = await chiediPagamento(datiConMetadata);
    if (preparazione !== questa) return;                   // nel frattempo l'ospite è tornato ai dati
    if (result.clientSecret && result.publishableKey) {
      // se i campi della carta non si caricano nella pagina, si paga sulla pagina di Stripe (stessi dati salvati, stesso importo)
      const paginaStripe = async () => {
        const riquadro = pagamentoNellaPagina, j2 = await chiediPagamento(Object.assign({}, datiConMetadata, { ui: undefined }));
        if (!j2 || !j2.checkoutUrl) throw new Error('pagina Stripe non disponibile');
        if (pagamentoNellaPagina === riquadro) vaiSuStripe(j2.checkoutUrl);
      };
      preparazione = null;
      const aperto = mostraPagamentoNellaPagina(result, tempSessionId, paginaStripe);
      segnaVoce();
      await aperto;
      return;
    }
    if (!result.checkoutUrl) {
      throw new Error("URL di pagamento non ricevuto dal server");
    }

    console.log("🔄 Redirect a Stripe:", result.checkoutUrl);
    vaiSuStripe(result.checkoutUrl);

  } catch (error) {
    console.error("💥 Errore creazione pagamento:", error);
    throw error;
  }
}

// === PAGAMENTO NELLA PAGINA (stessa soluzione del sito di La Columbera) ===
// Dopo «Continua al pagamento» (dati salvati, sessione Stripe creata) compaiono qui i campi della carta di Stripe (Payment Element), con i colori
// e i caratteri del sito. Il check-in si elabora SOLO quando Stripe conferma il pagamento (webhook, o la pagina di successo come rete di
// sicurezza): un pagamento rifiutato o abbandonato non registra nulla. Senza la chiave pubblicabile su Vercel il server risponde con la pagina
// di Stripe, come prima. Stripe.js si carica solo adesso: prima la pagina non si collega a Stripe.
const STRIPE_JS = 'https://js.stripe.com/dahlia/stripe.js';
let stripeJsPromessa = null;
function caricaStripeJs() {
  if (window.Stripe) return Promise.resolve(window.Stripe);
  return stripeJsPromessa || (stripeJsPromessa = new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = STRIPE_JS;
    s.onload = () => window.Stripe ? ok(window.Stripe) : ko(new Error('Stripe.js'));
    s.onerror = () => { stripeJsPromessa = null; ko(new Error('Stripe.js')); };
    document.head.appendChild(s);
  }));
}
// Stesso aspetto dei campi della carta del sito di La Columbera (js/pages.js → ASPETTO)
const ASPETTO_STRIPE = { theme: 'stripe', labels: 'above',
  variables: { colorPrimary: '#7A2E39', colorBackground: '#FAF5EC', colorText: '#1E1917', colorTextSecondary: '#6C5F55', colorTextPlaceholder: '#8A7D72', colorDanger: '#AA3333', iconColor: '#7A2E39',
    fontFamily: "Manrope, 'Helvetica Neue', system-ui, sans-serif", fontSizeBase: '16px', fontWeightNormal: '500', borderRadius: '12px', spacingUnit: '4px', gridRowSpacing: '14px' },
  rules: { '.Input': { border: '1px solid #DCCFB6', boxShadow: 'none', padding: '11px 14px' }, '.Input:focus': { border: '1px solid #7A2E39', boxShadow: '0 0 0 3px rgba(122,46,57,.12)' },
    '.Input--invalid': { border: '1px solid #AA3333', boxShadow: 'none' }, '.Label': { fontSize: '12px', fontWeight: '700', letterSpacing: '.12em', textTransform: 'uppercase', color: '#7A2E39' },
    '.Tab': { border: '1px solid #DCCFB6', backgroundColor: '#FAF5EC', boxShadow: 'none' }, '.Tab:hover': { border: '1px solid #7A2E39' },
    '.Tab--selected': { border: '1px solid #7A2E39', backgroundColor: '#FFFFFF', boxShadow: '0 0 0 3px rgba(122,46,57,.12)' }, '.TabLabel': { fontWeight: '600' }, '.Error': { fontWeight: '600' } } };
// Manrope servito dal check-in stesso (fonts/, con CORS: i campi stanno in un riquadro di Stripe)
const fontiStripe = () => ['400', '500', '600', '700'].map(w => ({ family: 'Manrope', src: 'url(' + new URL('fonts/manrope-latin-wght-normal.woff2', window.location.href).href + ')', weight: w, display: 'swap' }));

let pagamentoNellaPagina = null; // { element, azioni, timer, scade, inCorso }

// Con il telefono bloccato i timer si fermano: la scadenza della sessione di Stripe si guarda anche sull'orologio, tornando sulla pagina e al
// tocco su «Paga». Prima, dopo mezz'ora in tasca, il riquadro restava aperto e ogni tocco su «Paga» dava errore.
function pagamentoScaduto() {
  const p = pagamentoNellaPagina;
  if (!p || p.inCorso || Date.now() < p.scade) return false;
  chiudiPagamentoNellaPagina(t('pay.scaduto'));
  return true;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) pagamentoScaduto(); });

function chiudiPagamentoNellaPagina(messaggio) {
  const p = pagamentoNellaPagina;
  if (p) { clearTimeout(p.timer); try { p.element && p.element.destroy(); } catch (e) { /* già chiuso */ } }
  pagamentoNellaPagina = null;
  const panel = document.getElementById('pay-panel');
  if (panel) panel.hidden = true;
  const el = document.getElementById('pay-element'); if (el) el.innerHTML = '';
  const load = document.getElementById('pay-load'); if (load) load.hidden = false;
  const err = document.getElementById('pay-err'); if (err) err.textContent = '';
  const email = document.getElementById('pay-email'); if (email) email.removeAttribute('aria-invalid');
  const gruppo = document.getElementById('final-buttons'); if (gruppo) gruppo.hidden = false;
  const privacy = document.getElementById('privacy-presa-visione'); if (privacy) privacy.disabled = false;
  const payButton = document.querySelector('.btn-payment');
  if (payButton) { payButton.disabled = !(privacy && privacy.checked); payButton.innerHTML = t('payment.payButton', { amount: calcolaTotale().toFixed(2) }); }
  segnaVoce();
  if (messaggio) showNotification(messaggio, 'info');
}

async function mostraPagamentoNellaPagina(result, tempSessionId, paginaStripe) {
  const importo = (typeof result.totale === 'number' ? result.totale : calcolaTotale()).toFixed(2);
  const panel = document.getElementById('pay-panel'), btn = document.getElementById('btn-paga-ora'), err = document.getElementById('pay-err');
  document.getElementById('pay-amount').textContent = '€' + importo;
  const sub = document.getElementById('pay-due-sub');
  sub.setAttribute('data-i18n-key', 'pay.dueSub'); sub.setAttribute('data-i18n-params', JSON.stringify({ notti: numeroNotti }));
  sub.textContent = t('pay.dueSub', { notti: numeroNotti });
  btn.setAttribute('data-i18n-key', 'pay.button'); btn.setAttribute('data-i18n-params', JSON.stringify({ amount: importo }));
  btn.textContent = t('pay.button', { amount: importo }); btn.disabled = true;
  err.textContent = '';
  // Email dell'ospite per Stripe: le Checkout Sessions «elements» non si confermano senza (sulla pagina di Stripe la chiedeva Stripe stessa) e da
  // lì arriva l'email con le istruzioni per l'arrivo (customer_details.email). Va SOLO a Stripe con updateEmail, non al server del check-in.
  const campoEmail = document.getElementById('pay-email-campo'), inputEmail = document.getElementById('pay-email');
  campoEmail.hidden = false; inputEmail.removeAttribute('aria-invalid');
  // il modulo resta quello: si nasconde solo il pulsante che ha avviato il pagamento (e la presa visione non si cambia più)
  document.getElementById('final-buttons').hidden = true;
  const privacy = document.getElementById('privacy-presa-visione'); if (privacy) privacy.disabled = true;
  panel.hidden = false;
  if (panel.scrollIntoView) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const stato = pagamentoNellaPagina = { element: null, azioni: null, inCorso: false, emailSalvata: '', salvataggio: null, scade: Date.now() + 29 * 60e3,
    // la sessione di Stripe scade dopo 30 minuti: si torna al pulsante «Continua al pagamento» (i dati restano nel modulo)
    timer: setTimeout(() => { if (pagamentoNellaPagina === stato && !stato.inCorso) chiudiPagamentoNellaPagina(t('pay.scaduto')); }, 29 * 60e3) };
  try {
    const Stripe = await caricaStripeJs();
    const ck = Stripe(result.publishableKey, { locale: getLingua() }).initCheckoutElementsSdk({ clientSecret: result.clientSecret, elementsOptions: { appearance: ASPETTO_STRIPE, fonts: fontiStripe() } });
    stato.element = ck.createPaymentElement({ layout: 'tabs' });
    if (stato.element.on) stato.element.on('ready', () => { document.getElementById('pay-load').hidden = true; });
    stato.element.mount('#pay-element');
    const caricate = await ck.loadActions();
    if (caricate.type !== 'success') throw new Error((caricate.error && caricate.error.message) || 'Stripe');
    if (pagamentoNellaPagina !== stato) return; // nel frattempo l'ospite è tornato ai dati
    stato.azioni = caricate.actions;
    const giaNota = stato.azioni.getSession && (stato.azioni.getSession() || {}).email;
    if (giaNota) { stato.emailSalvata = String(giaNota); campoEmail.hidden = true; }
    document.getElementById('pay-load').hidden = true;
    btn.disabled = false;
  } catch (e) {
    // Di solito: chiave pubblicabile di un altro account Stripe (o di prova con la segreta reale), Stripe.js bloccato dal browser o dalla rete.
    // L'ospite non resta bloccato: si passa alla pagina di Stripe con gli stessi dati.
    console.error('Stripe nella pagina:', e && e.message);
    if (pagamentoNellaPagina !== stato) return;
    if (paginaStripe) {
      document.getElementById('pay-load').hidden = true;
      err.textContent = t('pay.versoStripe');
      try { await paginaStripe(); return; } catch (e2) { console.error('pagina Stripe:', e2 && e2.message); }
    }
    chiudiPagamentoNellaPagina(t('pay.erroreCarica'));
    return;
  }

  const emailScritta = () => String(inputEmail.value || '').trim();
  const emailValida = e => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
  // errore sull'email: segno sul campo e messaggio; il cursore torna sul campo solo dopo «Paga» (lasciando il campo non si riporta indietro l'ospite)
  const erroreEmail = (chiave, fuoco) => {
    inputEmail.setAttribute('aria-invalid', 'true'); err.textContent = t(chiave);
    if (fuoco && inputEmail.focus) inputEmail.focus();
  };
  // Salva l'email su Stripe (una volta per indirizzo; se è già in corso per lo stesso indirizzo si aspetta quella): true se Stripe l'ha accettata
  const salvaEmail = e => {
    if (stato.emailSalvata && stato.emailSalvata === e) return Promise.resolve(true);
    if (stato.salvataggio && stato.salvataggio.email === e) return stato.salvataggio.promessa;
    const promessa = Promise.resolve().then(() => stato.azioni.updateEmail(e)).then(r => {
      if (r && r.type === 'success') { stato.emailSalvata = e; return true; }
      return false;
    }, () => false).then(ok => { if (stato.salvataggio && stato.salvataggio.promessa === promessa) stato.salvataggio = null; return ok; });
    stato.salvataggio = { email: e, promessa };
    return promessa;
  };
  inputEmail.oninput = () => {
    if (inputEmail.getAttribute('aria-invalid') === 'true') { inputEmail.removeAttribute('aria-invalid'); if (!stato.inCorso) err.textContent = ''; }
  };
  // lasciando il campo l'email va subito a Stripe: così al tocco di «Paga» la conferma parte senza attese (Apple Pay e Google Pay lo richiedono)
  inputEmail.onchange = async () => {
    if (!stato.azioni || campoEmail.hidden || pagamentoNellaPagina !== stato) return;
    const e = emailScritta();
    if (!e) return;
    if (!emailValida(e)) { erroreEmail('pay.emailNonValida'); return; }
    if (!(await salvaEmail(e)) && pagamentoNellaPagina === stato && emailScritta() === e && !stato.inCorso) erroreEmail('pay.emailNonValida');
  };

  btn.onclick = async () => {
    if (stato.inCorso || !stato.azioni || pagamentoNellaPagina !== stato || pagamentoScaduto()) return;
    const email = campoEmail.hidden ? '' : emailScritta();
    if (!campoEmail.hidden && !emailValida(email)) { erroreEmail(email ? 'pay.emailNonValida' : 'pay.emailManca', true); return; }
    stato.inCorso = true; btn.disabled = true; btn.classList.add('is-loading'); btn.textContent = t('pay.inCorso'); err.textContent = '';
    let r;
    try {
      // email già su Stripe (o nella sessione): la conferma parte subito, dentro il tocco dell'ospite
      if (email && email !== stato.emailSalvata && !(await salvaEmail(email))) r = { type: 'email' };
      else r = await stato.azioni.confirm({ redirect: 'if_required' });
    }
    catch (e) { r = { type: 'error', error: {} }; }
    if (r && r.type === 'email') {
      stato.inCorso = false; btn.disabled = false; btn.classList.remove('is-loading'); btn.textContent = t('pay.button', { amount: importo });
      erroreEmail('pay.emailNonValida', true);
      return;
    }
    if (r && r.type === 'success') {
      clearTimeout(stato.timer);
      // stessa pagina di successo del pagamento sulla pagina di Stripe: stato del pagamento, codici della cassetta, elaborazione di riserva
      window.location.href = `successo-pagamento.html?session_id=${encodeURIComponent(result.sessionId)}&temp_session=${encodeURIComponent(tempSessionId)}&lang=${getLingua()}`;
      return;
    }
    stato.inCorso = false; btn.disabled = false; btn.classList.remove('is-loading'); btn.textContent = t('pay.button', { amount: importo });
    err.textContent = (r && r.error && r.error.message) || t('pay.errore');
    if (err.scrollIntoView) err.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
}

document.addEventListener('click', e => {
  if (e.target && e.target.closest && e.target.closest('#btn-pay-modifica') && pagamentoNellaPagina && !pagamentoNellaPagina.inCorso) chiudiPagamentoNellaPagina();
});

function gestisciRitornoStripe() {
  // «?canceled=true» è aggiunto in fondo all'indirizzo della pagina: se la pagina era stata aperta con altri parametri (un link di un'app,
  // «?fbclid=…») resta dopo un secondo «?» («?fbclid=abc?canceled=true») e URLSearchParams non lo vede. Si riconosce in tutti e due i modi
  // e si toglie lasciando gli altri parametri. Prima, in quel caso, l'avviso «Pagamento annullato» non compariva.
  const ricerca = window.location.search;
  const annullato = /(?:^|[?&])canceled=true(?=&|$)/.test(ricerca);
  
  if (annullato) {
    console.log("👈 Pagamento annullato");
    showNotification(t('notif.pagamentoAnnullato'), 'info');
    const pulita = ricerca.replace(/([?&])canceled=true(&|$)/, (m, apertura, dopo) => (dopo === '&' ? apertura : '')).replace(/[?&]$/, '');
    window.history.replaceState({}, document.title, window.location.pathname + pulita + window.location.hash);
    const payButton = document.querySelector('.btn-payment');
    if (payButton) {
      payButton.disabled = false;
      payButton.innerHTML = t('payment.payButton', { amount: calcolaTotale().toFixed(2) });
    }
  }
}

// Dall'area clienti di La Columbera il link porta "#k=<numero prenotazione>&lang=<it|en|de>": il frammento "#" non arriva a nessun server
// e si toglie subito dall'indirizzo. La lingua è quella scelta nell'area; il numero si verifica da solo e, se la prenotazione c'è, si passa
// direttamente ai dati del soggiorno. Se non si trova, resta il primo passo con il numero già scritto (come se l'ospite l'avesse digitato).
function daAreaClienti() {
  if (!window.location.hash) return;
  const h = new URLSearchParams(window.location.hash.slice(1));
  const codice = (h.get('k') || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40), lingua = (h.get('lang') || '').trim();
  history.replaceState(null, '', window.location.pathname + window.location.search);
  if (lingua && lingua !== getLingua()) impostaLingua(lingua);      // impostaLingua accetta solo it, en, de
  const input = document.getElementById('numero-prenotazione');
  if (!codice || !input) return;
  input.value = codice;
  verificaPrenotazione();
}

// === OTTIMIZZAZIONI MOBILE ===
const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
// su un computer non si fotografa: si carica un file (checkin.css nasconde il pulsante della fotocamera con «dispositivo-pc»)
try { document.documentElement.classList.add(isMobile || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)) ? 'dispositivo-mobile' : 'dispositivo-pc'); } catch (e) { /* pagina senza documento */ }
const isAndroid = /Android/i.test(navigator.userAgent);
const isOldAndroid = isAndroid && /Android [0-5]/.test(navigator.userAgent);

function supportaDateInput() {
  const input = document.createElement('input');
  input.type = 'date';
  input.value = '2024-01-01';
  return input.type === 'date' && input.value === '2024-01-01';
}

// campi data nativi già preparati: potenziaTuosDateInput ripassa tutti i campi a ogni modifica del modulo, e senza questo elenco
// aggiungeva ogni volta gli stessi ascoltatori allo stesso campo (sull'iPhone, decine dopo qualche passo)
const dateNativePronte = new WeakSet();

function miglioraDateInputNativo(input) {
  if (dateNativePronte.has(input)) return;
  dateNativePronte.add(input);

  // Data di nascita fuori dai limiti del campo (dal 1900 a oggi): il calendario del telefono non sempre li fa rispettare, e prima
  // passava anche una data futura (età 0, esente dall'imposta) o un anno come 0001. Il campo si svuota e lo si dice.
  if (/_nascita$/.test(input.name || '')) {
    input.addEventListener('change', function() {
      if (this.value && ((this.max && this.value > this.max) || (this.min && this.value < this.min) || !/^\d{4}-\d{2}-\d{2}$/.test(this.value))) {
        this.value = '';
        showNotification(t('valid.dataNascitaNonValida'), 'error');
      }
    });
  }

  input.addEventListener('change', function() {
    if (this.value) {
      const date = new Date(this.value + 'T00:00:00');
      const formatted = date.toLocaleDateString(localeCorrente(), {
        weekday: 'short',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric'
      });
      this.setAttribute('data-selected', formatted);
    }
  });

  input.addEventListener('focus', function() {
    setTimeout(() => {
      this.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
  });
}

// massima (facoltativa, «AAAA-MM-GG»): l'ultima data ammessa dal campo. La data di nascita non va oltre oggi; la data di arrivo non
// ha un limite: prima l'anno si fermava a quello in corso per tutti i campi, e a fine anno un arrivo a gennaio non si poteva scrivere.
function validaData(giorno, mese, anno, massima) {
  const g = parseInt(giorno);
  const m = parseInt(mese);
  const a = parseInt(anno);

  if (g < 1 || g > 31 || m < 1 || m > 12 || a < 1900 || a > 2100) {
    return false;
  }

  const date = new Date(a, m - 1, g);
  if (!(date.getDate() === g && date.getMonth() === m - 1 && date.getFullYear() === a)) return false;
  return !massima || `${anno}-${mese}-${giorno}` <= massima;
}

function creaCustomDateInput(originalInput) {
  if (originalInput.parentElement.classList.contains('date-input-wrapper')) {
    return;
  }

  const wrapper = document.createElement('div');
  wrapper.className = 'date-input-wrapper mobile-date-input';
  originalInput.parentElement.insertBefore(wrapper, originalInput);

  const textInput = document.createElement('input');
  textInput.type = 'text';
  // segnaposto nella lingua dell'ospite (prima «GG/MM/AAAA» anche in inglese e in tedesco)
  textInput.placeholder = t('date.placeholder');
  textInput.setAttribute('data-i18n-placeholder', 'date.placeholder');
  textInput.className = 'date-text-input form-input';
  textInput.maxLength = '10';
  // la barra va scritta «\/»: i browser recenti leggono il pattern con le regole nuove e «[0-9/]*» era un errore in console
  textInput.pattern = '[0-9\\/]*';
  textInput.inputMode = 'numeric';

  // Il campo nativo resta type="date" (serve al bottone calendario per aprire
  // il picker del browser) ma è reso invisibile e non cliccabile. Copre SOLO
  // l'area del bottone calendario, non il campo di testo: se coprisse anche
  // quello, cliccandoci sopra per scrivere a mano il calendario nativo
  // rimarrebbe ancorato lì e non si chiuderebbe, bloccando la digitazione.
  originalInput.style.cssText = `
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: 60px;
    opacity: 0;
    pointer-events: none;
    border: 0;
    margin: 0;
    padding: 0;
  `;

  textInput.addEventListener('input', function(e) {
    let value = this.value.replace(/\D/g, '');
    
    if (value.length > 0) {
      if (value.length <= 2) {
        this.value = value;
      } else if (value.length <= 4) {
        this.value = value.slice(0, 2) + '/' + value.slice(2);
      } else {
        this.value = value.slice(0, 2) + '/' + value.slice(2, 4) + '/' + value.slice(4, 8);
      }
    }

    if (value.length === 8) {
      const giorno = value.slice(0, 2);
      const mese = value.slice(2, 4);
      const anno = value.slice(4, 8);
      
      if (validaData(giorno, mese, anno, originalInput.max)) {
        originalInput.value = `${anno}-${mese}-${giorno}`;
        originalInput.dispatchEvent(new Event('change', { bubbles: true }));
        textInput.classList.remove('error');
      } else {
        textInput.classList.add('error');
        originalInput.value = '';
        // si dice subito che cosa non va (prima solo il bordo rosso): una data che esiste ma è oltre il limite è una data di nascita futura
        showNotification(t(validaData(giorno, mese, anno) ? 'valid.dataNascitaNonValida' : 'valid.dataNonValida'), 'error');
      }
    } else {
      // Data cancellata o ancora da finire: il campo vero (quello che il modulo legge) non deve tenere la data di prima. Prima, scritta
      // una data e poi cancellata o corretta a metà, si andava avanti con la data vecchia mentre a schermo c'era altro.
      originalInput.value = '';
    }
  });

  textInput.addEventListener('paste', function(e) {
    e.preventDefault();
    let pasted = (e.clipboardData || window.clipboardData).getData('text');
    pasted = pasted.replace(/\D/g, '');
    
    if (pasted.length >= 8) {
      const anno = pasted.slice(-4);
      const mese = pasted.slice(-6, -4);
      const giorno = pasted.slice(-8, -6);
      
      if (validaData(giorno, mese, anno, originalInput.max)) {
        this.value = giorno + '/' + mese + '/' + anno;
        originalInput.value = `${anno}-${mese}-${giorno}`;
        originalInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
  });

  const pickerBtn = document.createElement('button');
  pickerBtn.type = 'button';
  pickerBtn.innerHTML = '📅';
  pickerBtn.className = 'date-picker-btn';

  pickerBtn.addEventListener('click', function(e) {
    e.preventDefault();
    e.stopPropagation();

    originalInput.focus();
    if (typeof originalInput.showPicker === 'function') {
      try {
        originalInput.showPicker();
        return;
      } catch (err) {
        // showPicker può non essere invocabile in certi contesti:
        // si prosegue con il fallback qui sotto.
      }
    }
    originalInput.click();
  });

  originalInput.addEventListener('change', function() {
    if (this.value) {
      const parts = this.value.split('-');
      const textValue = `${parts[2]}/${parts[1]}/${parts[0]}`;
      textInput.value = textValue;
    }
  });

  wrapper.appendChild(textInput);
  wrapper.appendChild(pickerBtn);
  wrapper.appendChild(originalInput);
}

function potenziaTuosDateInput() {
  const dateInputs = document.querySelectorAll('input[type="date"]');
  
  dateInputs.forEach(input => {
    if (isMobile) {
      if (isOldAndroid || !supportaDateInput()) {
        creaCustomDateInput(input);
      } else {
        miglioraDateInputNativo(input);
      }
    } else {
      // Desktop: campo digitabile GG/MM/AAAA + bottone calendario,
      // invece del solo <input type="date"> nativo (scomodo da scrivere
      // e da navigare manualmente).
      creaCustomDateInput(input);
    }
  });
}

function ottimizzaSelectMobile() {
  const selects = document.querySelectorAll('.form-select');
  
  selects.forEach(select => {
    select.style.fontSize = '16px';
    
    const label = select.previousElementSibling;
    if (label && label.classList.contains('form-label')) {
      select.setAttribute('aria-labelledby', label.id || '');
    }
  });
}

function ottimizzaFormMobile() {
  if (!isMobile) return;

  const inputs = document.querySelectorAll('.form-input, .form-select');
  
  inputs.forEach(input => {
    if (!input.style.fontSize) {
      input.style.fontSize = '16px';
    }

    if (input.name && (input.name.includes('cognome') || input.name.includes('nome'))) {
      input.setAttribute('autocomplete', 'on');
      input.setAttribute('autocorrect', 'off');
    }

    if (input.name && input.name.includes('email')) {
      input.type = 'email';
      input.setAttribute('inputmode', 'email');
    }

    if (input.name && input.name.includes('numero') && input.type !== 'date' && input.name !== 'numero-prenotazione') {
      input.setAttribute('inputmode', 'numeric');
    }
  });

  // NOTA: qui prima veniva riscritto anche il tag <meta name="viewport">,
  // ma la stringa non includeva "viewport-fit=cover" e quindi disattivava
  // env(safe-area-inset-*) usato in checkin.css per il notch. Il viewport
  // è già impostato correttamente in index.html: non va toccato via JS.
}

function gestisciKeyboardVirtuale() {
  if (!isMobile) return;

  document.addEventListener('focusin', function(e) {
    if (e.target.classList.contains('form-input') || 
        e.target.classList.contains('form-select') ||
        e.target.classList.contains('date-text-input')) {
      setTimeout(() => {
        // Le caselle con elenco vanno in alto e non al centro: le voci si aprono sotto, dove la tastiera le copriva quasi tutte.
        const elenco = e.target.classList.contains('combo-testo');
        e.target.scrollIntoView({ behavior: 'smooth', block: elenco ? 'start' : 'center' });
      }, 300);
    }
  });
}

// === INIZIALIZZAZIONE ===
// ✅ VERSIONE CORRETTA - Tutto il codice è DENTRO l'event listener
document.addEventListener('DOMContentLoaded', function() {
  console.log('🚀 Check-in form inizializzato');
  console.log(`📱 Dispositivo: ${isMobile ? 'Mobile' : 'Desktop'}, Android: ${isAndroid}, Vecchio Android: ${isOldAndroid}`);

  // Se l'ospite cambia lingua mentre è già avanti nel check-in, la maggior
  // parte del testo si aggiorna da sola tramite applicaTraduzioni() (vedi
  // i18n.js), perché sia il markup statico che quello generato dinamicamente
  // usano gli stessi attributi data-i18n*. Le uniche eccezioni sono la label
  // della progress bar (sempre aggiornata) e — solo se il riepilogo finale è
  // già a schermo — il riepilogo stesso, che viene ricostruito da zero per
  // tradurre correttamente il nome degli appartamenti e le note sull'età,
  // che non sono semplici sostituzioni di placeholder.
  onCambioLingua(() => {
    aggiornaProgressBar();
    if (currentStep === 99) {
      preparaRiepilogo();
    }
  });
  
  // Imposta data minima per check-in
  const dataCheckinInput = document.getElementById('data-checkin');
  if (dataCheckinInput) {
    const oggi = new Date().toISOString().split('T')[0];
    dataCheckinInput.min = oggi;
  }
  
  // Inizializza mostrando lo step 0 (verifica prenotazione)
  document.querySelectorAll('.step').forEach(step => step.classList.remove('active'));
  const firstStep = document.getElementById('step-0');
  if (firstStep) firstStep.classList.add('active');
  
  // Event listener per Enter sulla prenotazione
  const numeroPrenotazioneInput = document.getElementById('numero-prenotazione');
  if (numeroPrenotazioneInput) {
    numeroPrenotazioneInput.addEventListener('keypress', function(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        verificaPrenotazione();
      }
    });
  }
  
  // Gestisci ritorno da Stripe
  gestisciRitornoStripe();

  // Arrivo dall'area clienti di La Columbera: il numero di prenotazione si verifica da solo (si salta il primo passo)
  daAreaClienti();
  
  // Limite ospiti in base all'appartamento/i selezionato/i (Torre 5 · Corte 4 · entrambi 9)
  document.querySelectorAll('.apartment-checkbox').forEach(cb => {
    cb.addEventListener('change', aggiornaMaxOspiti);
  });
  aggiornaMaxOspiti();

  // Event listener per numero ospiti
  const numeroOspitiSelect = document.getElementById('numero-ospiti');
  if (numeroOspitiSelect) {
    numeroOspitiSelect.addEventListener('change', function() {
      const gruppoWrapper = document.getElementById("gruppo-wrapper");
      if (!gruppoWrapper) return;
      
      const numOspiti = parseInt(this.value) || 0;
      
      if (numOspiti > 1) {
        gruppoWrapper.classList.add("show");
        const tipoGruppoSelect = document.getElementById("tipo-gruppo");
        if (tipoGruppoSelect) tipoGruppoSelect.required = true;
      } else {
        gruppoWrapper.classList.remove("show");
        const tipoGruppoSelect = document.getElementById("tipo-gruppo");
        if (tipoGruppoSelect) {
          tipoGruppoSelect.required = false;
          tipoGruppoSelect.value = "";
        }
      }
    });
    numeroOspitiSelect.addEventListener('change', () => quandoLibero(preparaStepOspiti, 50));
  }
  
  // Campo data digitabile (GG/MM/AAAA + bottone calendario): su tutti i dispositivi
  potenziaTuosDateInput();
  
  setTimeout(() => {
    const originalForm = document.getElementById('checkin-form');
    if (originalForm) {
      const observer = new MutationObserver(() => {
        potenziaTuosDateInput();
      });
      observer.observe(originalForm, { childList: true, subtree: true });
    }
  }, 100);
  
  // Altre ottimizzazioni specifiche mobile
  if (isMobile) {
    ottimizzaSelectMobile();
    ottimizzaFormMobile();
    gestisciKeyboardVirtuale();
  }
  
  // Cleanup fotocamera prima di chiudere («pagehide» e non «beforeunload»: arriva anche sull'iPhone, e non impedisce al browser di tenere la pagina)
  window.addEventListener('pagehide', function() {
    if (currentStream) currentStream.getTracks().forEach(track => track.stop());
  });

  // Verifica che summary-content esista
  setTimeout(() => {
    const summaryContent = document.getElementById('summary-content');
    if (!summaryContent) {
      console.error('⚠️ ATTENZIONE: #summary-content non trovato nel DOM al caricamento!');
      console.log('Verifica che index.html contenga <div id="summary-content"></div> dentro #step-final');
    } else {
      console.log('✅ #summary-content presente nel DOM');
    }
  }, 500);
  
}); // ⬅️ FINE DOMContentLoaded - CHIUSURA CORRETTA

// Nota: gli stili per .date-text-input.error e .date-picker-btn erano prima
// iniettati qui a runtime, duplicando (con un valore diverso per lo scale
// dello stato :active, 0.95 invece di 0.98) regole già presenti in
// checkin.css. Rimossi da qui; checkin.css è ora l'unica fonte per questi
// stili, con 0.95 come valore corretto.
