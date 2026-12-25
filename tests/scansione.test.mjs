// tests/scansione.test.mjs — scansione facoltativa dei documenti (lettura nel browser, docs/scansione-documenti.md).
// Nessuna rete, nessun browser: le prove con il browser vero sono in tests/browser/ (vedi CLAUDE.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import path from 'path';
import vm from 'vm';
import { passiOspiti, corpoFunzione, FUNZIONI_INVARIATE } from './scansione-dom.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const sha = s => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const ATTUALI = JSON.parse(read('tests/fixtures/scansione/passi-ospiti-attuali.json'));

// ---- Comportamento di prima: con la scansione spenta nulla cambia ----

// 06/11/2026: le differenze volute rispetto a prima sono la provincia «SU» (Sud Sardegna, dal 2016) nell'elenco delle province, che
// mancava (senza, i comuni di quella provincia non potevano avere la provincia compilata dall'elenco dei comuni), e i formati del campo
// file del documento del responsabile: solo JPG, PNG e PDF (richiesta del titolare; prima «image/*,.pdf»)
const ACCEPT_NUOVO = 'accept="image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf"', ACCEPT_PRIMA = 'accept="image/*,.pdf"';
// 06/11/2026, richiesta del titolare: in ogni riquadro di caricamento del responsabile una piccola ✕ in alto a destra, che toglie il
// file (si vede solo con un file): un pulsante in più per lato, su una riga sua; tolto quello, il riquadro è quello di prima
const X_TOGLI = /\n {14}<button type="button" class="upload-side-togli"[^\n]*<\/button>/g;
const SENZA_SU = html => html.replace('<option value="SU">SU</option>', '').split(ACCEPT_NUOVO).join(ACCEPT_PRIMA).replace(X_TOGLI, '');
test('scansione spenta: i passi degli ospiti sono identici a quelli di prima (1, 2, 3 e 9 ospiti; italiano, inglese, tedesco), salvo la provincia SU, i formati del campo file e la ✕ dei riquadri', () => {
  for (const [caso, attesi] of Object.entries(ATTUALI.casi)) {
    const [n, lingua] = caso.split('-');
    const passi = passiOspiti(ROOT, n, { lingua });
    assert.equal(passi.length, attesi.length, caso + ': numero di passi');
    passi.forEach((p, i) => {
      assert.equal(p.id, attesi[i].id, caso + ': id');
      assert.equal(p.className, attesi[i].className, caso + ': classe');
      assert.equal(p.html.split('<option value="SU">SU</option>').length, 2, caso + ' passo ' + p.id + ': una sola provincia SU');
      assert.equal((p.html.match(X_TOGLI) || []).length, (p.html.match(/class="upload-side"/g) || []).length, caso + ' passo ' + p.id + ': una ✕ per riquadro');
      const prima = SENZA_SU(p.html);
      assert.equal(prima.length, attesi[i].caratteri, caso + ' passo ' + p.id + ': lunghezza del markup');
      assert.equal(sha(prima), attesi[i].sha256, caso + ' passo ' + p.id + ': markup diverso da quello di prima');
    });
  }
});

// Modifiche volute alle funzioni bloccate, una per una: [com'è adesso, com'era prima, perché]. Tolte quelle, la funzione deve essere identica.
const MODIFICHE_DICHIARATE = {
  procediAlPagamento: [
    [`        // da un'anteprima di Vercel il server non registra nulla (api/_sito.js): l'ospite va mandato all'indirizzo ufficiale
        errHttp.code = /"codice":"anteprima"/.test(errorText) ? 'ANTEPRIMA' : 'SALVATAGGIO_FALLITO';
`, `        errHttp.code = 'SALVATAGGIO_FALLITO';
`, '25/12/2026: dalle anteprime non si registrano check-in; il messaggio deve dire perché e dove andare'],
    [`      case 'ANTEPRIMA':
        errorMessage = t('payment.anteprima');
        break;
`, '', '25/12/2026: vedi sopra'],
    [`  if (preparazione) return;
  const questa = iniziaPreparazione();
`, ``,
      '25/12/2026: una sola preparazione alla volta (la spunta o la lingua riattivavano il pulsante: due pagamenti); chi torna ai dati la ferma'],
    [`    const datiCompleti = await raccogliDatiPrenotazioneConCompressione();
    if (preparazione !== questa) return;
`, `    const datiCompleti = await raccogliDatiPrenotazioneConCompressione();
`,
      '25/12/2026: vedi sopra'],
    [`    const problemiAlloggiati = await verificaDatiAlloggiati(datiCompleti);
    if (preparazione !== questa) return;
`, `    const problemiAlloggiati = await verificaDatiAlloggiati(datiCompleti);
`,
      '25/12/2026: vedi sopra'],
    [`    if (preparazione !== questa) return;
    if (payButton) payButton.innerHTML = t('payment.creazionePagamento');
`, `    if (payButton) payButton.innerHTML = t('payment.creazionePagamento');
`,
      '25/12/2026: vedi sopra'],
    [`    if (preparazione !== questa) return;
    fermaPreparazione();
    console.error('💥`, `    console.error('💥`,
      '25/12/2026: vedi sopra'],
    [`errorMessage = senzaRete() || t('payment.erroreGenerico');`, `errorMessage = t('payment.erroreGenerico');`,
      '25/12/2026: senza rete il messaggio lo dice']
  ],
  creaLinkPagamentoConSessionId: [
    [`      // si torna all'indirizzo da cui l'ospite è partito (il server accetta solo quelli del check-in: api/_sito.js)
      successUrl: \`\${new URL('successo-pagamento.html', window.location.href).href}?session_id=`, `      successUrl: \`https://spaceestate.github.io/Checkin/successo-pagamento.html?session_id=`,
    '25/12/2026: il vecchio indirizzo non esisterà più; dopo il pagamento si torna da dove si è partiti'],
    [`  const questa = preparazione;
`, ``,
      '25/12/2026: una sola preparazione alla volta (la spunta o la lingua riattivavano il pulsante: due pagamenti); chi torna ai dati la ferma'],
    [`    await new Promise(resolve => setTimeout(resolve, 2000));
    if (preparazione !== questa) return;
`, `    await new Promise(resolve => setTimeout(resolve, 2000));
`,
      '25/12/2026: vedi sopra'],
    [`  try {
    // Solo ciò`, `  try {
    const API_ENDPOINT = \`\${API_BASE_URL}/crea-pagamento-stripe\`;
    console.log("🌐 Chiamata API ->", API_ENDPOINT);

    // Solo ciò`,
      '25/12/2026: se il server non risponde entro 30 secondi un messaggio, invece di aspettare per sempre (chiediPagamento)'],
    [`    const result = await chiediPagamento(datiConMetadata);
    if (preparazione !== questa) return;                   // nel frattempo l'ospite è tornato ai dati
`, `    const response = await fetch(API_ENDPOINT, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify(datiConMetadata)
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(\`❌ Errore server (\${response.status}):\`, errorText);
      throw new Error('Non è stato possibile avviare il pagamento. Riprova tra qualche istante.');
    }

    const result = await response.json();
`,
      '25/12/2026: vedi sopra'],
    [`        const riquadro = pagamentoNellaPagina, j2 = await chiediPagamento(Object.assign({}, datiConMetadata, { ui: undefined }));
        if (!j2 || !j2.checkoutUrl) throw new Error('pagina Stripe non disponibile');
        if (pagamentoNellaPagina === riquadro) vaiSuStripe(j2.checkoutUrl);
      };
      preparazione = null;
      const aperto = mostraPagamentoNellaPagina(result, tempSessionId, paginaStripe);
      segnaVoce();
      await aperto;
`, `        const r2 = await fetch(API_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify(Object.assign({}, datiConMetadata, { ui: undefined })) });
        const j2 = r2.ok ? await r2.json() : null;
        if (!j2 || !j2.checkoutUrl) throw new Error('pagina Stripe non disponibile');
        window.location.href = j2.checkoutUrl;
      };
      await mostraPagamentoNellaPagina(result, tempSessionId, paginaStripe);
`,
      '25/12/2026: vedi sopra; il riquadro del pagamento ha la sua voce nella cronologia («indietro» lo chiude); chi l\'ha chiuso non finisce sulla pagina di Stripe'],
    [`    vaiSuStripe(result.checkoutUrl);
`, `    window.location.href = result.checkoutUrl;
`,
      '25/12/2026: tornando con «indietro» dalla pagina di Stripe il pulsante si sblocca']
  ],
  comprimiImmagineBase64: [
    [`    img.onload = function() { try {
`, `    img.onload = function() {
`, '25/12/2026: su un telefono senza memoria per la tela la pagina restava ferma su «Preparazione dati»; ora parte il file originale, se non pesa troppo'],
    [`      if (!compressedSizeKB) throw new Error('tela vuota');
`, '', '25/12/2026: vedi sopra (tela che esce vuota)'],
    [`    } catch (e) { resolve(base64String); } };      // telefono senza memoria per la tela: resta il file originale (chi chiama ne controlla il peso)
`, `    };
`, '25/12/2026: vedi sopra']
  ],
  mostraPagamentoNellaPagina: [
    [`salvataggio: null, scade: Date.now() + 29 * 60e3,`, `salvataggio: null,`,
      '25/12/2026: con il telefono bloccato i timer si fermano; la scadenza del pagamento si guarda anche sull\'orologio (pagamentoScaduto)'],
    [`pagamentoNellaPagina !== stato || pagamentoScaduto()) return;
    const email`, `pagamentoNellaPagina !== stato) return;
    const email`, '25/12/2026: vedi sopra; «Paga» su un pagamento scaduto dava errore a ogni tocco']
  ]
};

test('le funzioni del percorso di oggi (documento del responsabile, validazioni, pagamento) sono quelle di prima, tolte le modifiche dichiarate', () => {
  const src = read('public/checkin.js');
  for (const f of FUNZIONI_INVARIATE) {
    let c = corpoFunzione(src, f);
    assert.ok(c, f + ': funzione non trovata');
    // 06/11/2026, richiesta del titolare: sul telefono la fotocamera del documento si apre a tutto schermo con il riquadro
    // (fotocamera.js). È un blocco in più all'inizio di openCamera; tolto quello, la funzione è quella di prima.
    if (f === 'openCamera') {
      const blocco = /\n  \/\/ Telefono: fotocamera a tutto schermo[\s\S]*?\n    return;\n  }\n/;
      assert.match(c, blocco, 'openCamera: blocco della fotocamera con il riquadro');
      c = c.replace(blocco, '');
    }
    // 06/11/2026, richiesta del titolare: si caricano solo foto JPG e PNG e PDF (prima anche WebP, e nel campo «image/*,.pdf»)
    if (f === 'handleFileUpload') {
      const nuovo = "    // solo foto JPG e PNG e PDF (06/11/2026, richiesta del titolare; prima anche WebP). Sull'iPhone la galleria consegna le foto in JPG.\n    const allowedTypes = ['image/jpeg', 'image/png', 'application/pdf'];\n";
      assert.ok(c.includes(nuovo), 'handleFileUpload: solo JPG, PNG e PDF');
      c = c.replace(nuovo, "    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];\n");
    }
    if (f === 'bloccoUploadLato') {
      assert.ok(c.includes(ACCEPT_NUOVO), 'bloccoUploadLato: campo file solo JPG, PNG e PDF');
      c = c.split(ACCEPT_NUOVO).join(ACCEPT_PRIMA);
      // 06/11/2026, richiesta del titolare: la ✕ che toglie il file (una riga in più, vedi X_TOGLI)
      assert.equal((c.match(X_TOGLI) || []).length, 1, 'bloccoUploadLato: la ✕ del riquadro');
      c = c.replace(X_TOGLI, '');
    }
    for (const [adesso, prima, perche] of MODIFICHE_DICHIARATE[f] || []) {
      assert.equal(c.split(adesso).length, 2, f + ': modifica dichiarata non trovata (' + perche + ')');
      c = c.replace(adesso, () => prima);
    }
    assert.equal(sha(c), ATTUALI.funzioni[f].sha256, f + ': funzione modificata');
  }
  for (const f of Object.keys(MODIFICHE_DICHIARATE)) assert.ok(FUNZIONI_INVARIATE.includes(f), f);
});

// ---- Librerie ospitate nel sito ----

test('librerie della scansione: file identici a quelli registrati (impronte SHA-256), nessun file in più, licenze presenti', () => {
  const dir = path.join(ROOT, 'public', 'scansione', 'vendor');
  const righe = read('public/scansione/vendor/impronte.sha256').trim().split('\n');
  const attesi = new Map(righe.map(r => { const [h, f] = r.split(/\s+/); return [f.replace(/^\.\//, ''), h]; }));
  const presenti = [];
  (function giro(d) { for (const x of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, x.name); if (x.isDirectory()) giro(p); else presenti.push(path.relative(dir, p)); } })(dir);
  for (const f of presenti.filter(f => !['LEGGIMI.md', 'impronte.sha256'].includes(f))) {
    assert.ok(attesi.has(f), 'file non registrato in impronte.sha256: ' + f);
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex'), attesi.get(f), 'file modificato: ' + f);
  }
  for (const f of attesi.keys()) assert.ok(presenti.includes(f), 'file mancante: ' + f);
  // 06/11/2026: PDF.js (Apache-2.0; decoder OpenJPEG BSD-2, JBIG2 di PDFium BSD-3, qcms MIT) al posto di heic-to (LGPL-3.0): le foto HEIC
  // non sono più consentite, i PDF sì
  for (const f of ['tesseract/LICENSE.md', 'tesseract-core/LICENSE', 'tessdata/LICENSE-Apache-2.0.txt', 'mrz/LICENSE', 'pdfjs/LICENSE', 'pdfjs/wasm/LICENSE_OPENJPEG',
    'pdfjs/wasm/LICENSE_JBIG2', 'pdfjs/wasm/LICENSE_QCMS', 'pdfjs/wasm/LICENSE_PDFJS_OPENJPEG', 'pdfjs/wasm/LICENSE_PDFJS_JBIG2', 'pdfjs/wasm/LICENSE_PDFJS_QCMS']) assert.ok(attesi.has(f), 'licenza mancante: ' + f);
  assert.match(read('public/scansione/vendor/pdfjs/LICENSE'), /Apache License\s+Version 2\.0/);
  assert.match(read('public/scansione/vendor/pdfjs/wasm/LICENSE_OPENJPEG'), /2-clauses[\s*]+BSD License/);
  assert.match(read('public/scansione/vendor/pdfjs/wasm/LICENSE_JBIG2'), /Redistribution and use in source and binary forms/);
  assert.match(read('public/scansione/vendor/pdfjs/wasm/LICENSE_QCMS'), /Permission is hereby granted, free of charge/);
  assert.ok(!presenti.some(f => f.startsWith('heic-to')), 'heic-to tolta');
  assert.match(read('public/scansione/vendor/tesseract/LICENSE.md'), /Apache License/);
  // il modello è compresso (gzip): Tesseract.js lo scarica come eng.traineddata.gz
  const gz = fs.readFileSync(path.join(dir, 'tessdata', 'eng.traineddata.gz'));
  assert.ok(gz[0] === 0x1f && gz[1] === 0x8b, 'eng.traineddata.gz non è un file gzip');
});

// 25/12/2026: la copia della scansione per Vercel non la fa più build.sh con un elenco a mano; che sia completa lo prova pubblicazione.test.mjs
test('.gitignore esclude le immagini di documenti dalle prove e il sito costruito da build.mjs', () => {
  const gi = read('.gitignore');
  for (const r of ['/dist/', '/tests/**/locali/', '/tests/**/*.jpg', '/tests/**/*.png', '/tests/**/*.pdf', '*.heic']) assert.ok(gi.split('\n').includes(r), '.gitignore: ' + r);
});

// ---- Lettura dei documenti (scansione/lettura-documento.js): solo dati di fantasia ----
const L = await import('../public/scansione/lettura-documento.js');
const OGGI = Date.parse('2026-11-05T10:00:00Z');
const SRC_CHECKIN = read('public/checkin.js');
const STATI = JSON.parse(/const stati = (\[[^\]]*\]);/.exec(SRC_CHECKIN)[1]);
const PROVINCE = JSON.parse(/const province = (\[[^\]]*\]);/.exec(SRC_CHECKIN)[1]);
const TIPI_MODULO = JSON.parse(/const tipiDocumento = (\[[^\]]*\]);/.exec(SRC_CHECKIN)[1]);
const OPZ = { oggi: OGGI, stati: STATI, province: PROVINCE };

// Costruttori di MRZ sintetiche con le cifre di controllo ICAO 9303 giuste
const cd = s => String([...s].reduce((a, c, i) => a + (c === '<' ? 0 : /\d/.test(c) ? +c : c.charCodeAt(0) - 55) * [7, 3, 1][i % 3], 0) % 10);
const nomi = (cognome, nome) => cognome.replace(/ /g, '<') + '<<' + nome.replace(/ /g, '<');
function td3({ tipo = 'P<', stato, cognome, nome, numero, cittadinanza = stato, nascita, sesso, scadenza, personale = '' }) {
  const l1 = (tipo + stato.padEnd(3, '<') + nomi(cognome, nome)).padEnd(44, '<').slice(0, 44);
  const num = numero.padEnd(9, '<'), pers = personale.padEnd(14, '<'), pcd = personale ? cd(pers) : '<';
  const l2 = num + cd(num) + cittadinanza.padEnd(3, '<') + nascita + cd(nascita) + sesso + scadenza + cd(scadenza) + pers + pcd;
  return [l1, l2 + cd(num + cd(num) + nascita + cd(nascita) + scadenza + cd(scadenza) + pers + pcd)];
}
function td1({ tipo = 'I<', stato, cognome, nome, numero, cittadinanza = stato, nascita, sesso, scadenza, facoltativi1 = '', facoltativi2 = '' }) {
  const num = numero.padEnd(9, '<');
  const l1 = (tipo + stato.padEnd(3, '<') + num + cd(num) + facoltativi1).padEnd(30, '<').slice(0, 30);
  const l2a = nascita + cd(nascita) + sesso + scadenza + cd(scadenza) + cittadinanza.padEnd(3, '<') + facoltativi2.padEnd(11, '<');
  const l2 = l2a + cd(l1.slice(5, 30) + l2a.slice(0, 7) + l2a.slice(8, 15) + l2a.slice(18, 29));
  return [l1, l2, nomi(cognome, nome).padEnd(30, '<').slice(0, 30)];
}
const CIE_RETRO = td1({ tipo: 'CI', stato: 'ITA', cognome: 'PROVACCIA', nome: 'ERMENEGILDA', numero: 'CA00000AA', nascita: '800419', sesso: 'F', scadenza: '310419' });
const CIE_FRONTE = ['REPUBBLICA ITALIANA', 'MINISTERO DELL\'INTERNO', 'CARTA DI IDENTITA\' / IDENTITY CARD', 'CA00000AA', 'COGNOME / SURNAME', 'PROVACCIA',
  'NOME / NAME', 'ERMENEGILDA', 'LUOGO E DATA DI NASCITA / PLACE AND DATE OF BIRTH', 'ROMA (RM) 19.04.1980', 'SESSO / SEX STATURA / HEIGHT CITTADINANZA / NATIONALITY',
  'F 165 ITA', 'EMISSIONE / ISSUING SCADENZA / EXPIRY', '19.04.2021 19.04.2031'];

test('cifra di controllo ICAO 9303 e specimen ICAO (passaporto TD3 e carta TD1 di «Utopia»)', () => {
  assert.equal(L.cifraControllo('L898902C3'), '6');
  assert.equal(L.cifraControllo('740812'), '2');
  assert.equal(L.cifraControllo('120415'), '9');
  const p = L.leggiMrz(['P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<', 'L898902C36UTO7408122F1204159ZE184226B<<<<<10'], OGGI);
  assert.equal(p.formato, 'TD3');
  assert.equal(p.valida, true);
  assert.deepEqual([p.campi.cognome.valore, p.campi.nome.valore, p.campi.nascita.valore, p.campi.genere.valore, p.campi.numeroDocumento.valore],
    ['ERIKSSON', 'ANNA MARIA', '1974-08-12', 'F', 'L898902C3']);
  assert.equal(p.campi.numeroDocumento.affidabilita, L.SICURO);
  assert.equal(p.campi.nascita.affidabilita, L.SICURO);
  assert.equal(p.campi.cittadinanza, undefined, 'Utopia non è uno Stato del modulo: cittadinanza vuota');
  assert.equal(p.scadenza, '2012-04-15');
  const c = L.leggiMrz(['I<UTOD23145890<1233<<<<<<<<<<<', '7408122F1204159UTO<<<<<<<<<<<2', 'ERIKSSON<<ANNA<MARIA<<<<<<<<<<'], OGGI);
  assert.equal(c.formato, 'TD1');
  assert.equal(c.campi.numeroDocumento.valore, 'D23145890123', 'numero lungo che continua nei dati facoltativi');
  assert.equal(c.valida, true);
});

test('MRZ letta male: righe con un «<» in meno, O al posto di 0 nelle date, numero del documento corretto solo se la cifra di controllo lo conferma', () => {
  const t = L.trovaMrz(['some text', 'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<', 'L898902C36UTO74O8122F12O4159ZE184226B<<<<10', 'altro']);
  assert.equal(t.formato, 'TD3');
  assert.deepEqual(t.righe, ['P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<', 'L898902C36UTO74O8122F12O4159ZE184226B<<<<<10']);
  const r = L.leggiMrz(t.righe, OGGI);
  assert.equal(r.campi.nascita.valore, '1974-08-12');
  assert.equal(r.valida, true);
  // spazi, minuscole e «K» al posto di «<» in mezzo al riempimento
  assert.equal(L.pulisciRigaMrz('p<uto eriksson<<anna<maria<<<K<<<<<<<<<<<<<<<'), 'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<');
  // numero del documento: «O» al posto di «0» → corretto e segnato da verificare
  const sbagliato = ['P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<', 'L8989O2C36UTO7408122F1204159ZE184226B<<<<<10'];
  const x = L.leggiMrz(sbagliato, OGGI);
  assert.equal(x.campi.numeroDocumento.valore, 'L898902C3');
  assert.equal(x.campi.numeroDocumento.affidabilita, L.DA_VERIFICARE);
  assert.ok(x.avvisi.some(a => a.codice === 'numero_corretto'));
  // cifra di controllo sbagliata e nessuna correzione univoca: il numero resta vuoto (mai un numero non verificato dalla MRZ)
  const rotto = ['P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<', 'L898902C37UTO7408122F1204159ZE184226B<<<<<10'];
  assert.equal(L.leggiMrz(rotto, OGGI).campi.numeroDocumento, undefined);
  // data con cifra di controllo sbagliata: nessuna data proposta
  const dataRotta = ['P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<', 'L898902C36UTO7408125F1204159ZE184226B<<<<<10'];
  assert.equal(L.leggiMrz(dataRotta, OGGI).campi.nascita, undefined);
  assert.equal(L.trovaMrz(['testo qualsiasi', 'senza nessuna MRZ']), null);
});

test('anno a 2 cifre: nascita nel passato (1960, non 2060), scadenza nel 2000; secolo incerto segnalato', () => {
  assert.deepEqual(L.dataNascitaDaAnnoBreve('60', '01', '01', OGGI), { iso: '1960-01-01', incerta: false });
  assert.deepEqual(L.dataNascitaDaAnnoBreve('99', '12', '31', OGGI), { iso: '1999-12-31', incerta: false });
  assert.deepEqual(L.dataNascitaDaAnnoBreve('05', '06', '15', OGGI), { iso: '2005-06-15', incerta: false }, '1905 sarebbe un ospite di 121 anni');
  assert.deepEqual(L.dataNascitaDaAnnoBreve('20', '03', '01', OGGI), { iso: '2020-03-01', incerta: true }, '2020 o 1920: va controllata');
  assert.deepEqual(L.dataNascitaDaAnnoBreve('26', '11', '06', OGGI), { iso: '1926-11-06', incerta: false }, 'domani non può essere una data di nascita');
  assert.equal(L.dataNascitaDaAnnoBreve('85', '02', '30', OGGI), null, 'data inesistente');
  assert.equal(L.dataDocumentoDaAnnoBreve('31', '04', '19', OGGI), '2031-04-19');
  assert.equal(L.dataDocumentoDaAnnoBreve('12', '04', '15', OGGI), '2012-04-15');
});

test('codice fiscale: carattere di controllo, omocodia, lettura con spazi e O/0; solo controllo incrociato', () => {
  const base = 'PRVRNG80D59H501';                 // Provaccia Ermenegilda, 19/04/1980, F, Roma
  const cf = base + L.carattereControlloCF(base);
  assert.ok(L.codiceFiscaleValido(cf));
  assert.ok(!L.codiceFiscaleValido(base + (cf[15] === 'A' ? 'B' : 'A')));
  assert.equal(L.codiceCognomeCF('Provaccia'), 'PRV');
  assert.equal(L.codiceNomeCF('Ermenegilda'), 'RNG', 'con 4 o più consonanti: prima, terza e quarta');
  assert.equal(L.codiceNomeCF('Ugo'), 'GUO');
  assert.equal(L.trovaCodiceFiscale('CODICE FISCALE / FISCAL CODE\n' + cf.slice(0, 8) + ' ' + cf.slice(8)), cf);
  assert.equal(L.trovaCodiceFiscale(cf.replace('80', '8O')), cf, 'O al posto di 0 nella posizione di una cifra');
  // parole e righe MRZ non diventano mai un codice fiscale per caso (prima «PASSPORT PASSEPORT» dava «ASSPORTPASSEP0RT»)
  for (const testo of ['REISEPASS / PASSPORT / PASSEPORT', 'C01X00T478D<<1011108M3001019<<<<<<<<<<<<<<<8', 'P<D<<PROVACCIA<<TEODORICO<<<<<<<<<<<<<<<<<<<<',
    'BUNDESREPUBLIKDEU', 'DEUTSCHLANDREISE PASS']) assert.equal(L.trovaCodiceFiscale(testo), null, testo);
  const d = L.decodificaCF(cf);
  assert.deepEqual([d.annoBreve, d.mese, d.giorno, d.genere, d.natoAllEstero], ['80', 4, 19, 'F', false]);
  const omo = 'PRVRNG8LD59H501'; const cfOmo = omo + L.carattereControlloCF(omo);
  assert.ok(L.codiceFiscaleValido(cfOmo)); assert.equal(L.decodificaCF(cfOmo).annoBreve, '80');
  assert.deepEqual(L.confrontaCF(cf, { cognome: 'PROVACCIA', nome: 'ERMENEGILDA', nascita: '1980-04-19', genere: 'F' }), { cognome: true, nome: true, nascita: true, genere: true });
  assert.deepEqual(L.confrontaCF(cf, { cognome: 'ERMENEGILDA', nome: 'PROVACCIA', nascita: '1980-04-19', genere: 'M' }), { cognome: false, nome: false, nascita: true, genere: false });
});

test('codici della MRZ → voci del modulo: tutti gli Stati del modulo, Germania «D», codici speciali senza voce', () => {
  const valori = new Set(Object.values(L.ISO_STATI));
  for (const v of valori) assert.ok(STATI.includes(v), 'voce inesistente nel modulo: ' + v);
  for (const s of STATI) assert.ok(valori.has(s), 'Stato del modulo senza codice: ' + s);
  assert.equal(L.statoDaCodice('D<<').stato, 'Germania');
  assert.equal(L.statoDaCodice('DEU').stato, 'Germania');
  assert.equal(L.statoDaCodice('ITA').stato, 'Italia');
  for (const c of ['XXA', 'XXB', 'UNO', 'RKS', 'GBN']) assert.deepEqual([L.statoDaCodice(c).stato, L.statoDaCodice(c).motivo], [null, 'senza_voce'], c);
  assert.equal(L.statoDaCodice('UTO').stato, null);
  assert.deepEqual(Object.values(L.TIPI_DOCUMENTO).sort(), TIPI_MODULO.slice().sort(), 'tipi di documento = elenco del modulo');
});

test('CIE italiana: retro (MRZ) e fronte (testo stampato) → campi del responsabile, tipo proposto, codici del modulo', () => {
  const mrz = L.leggiMrz(L.trovaMrz(CIE_RETRO).righe, OGGI);
  assert.equal(mrz.valida, true);
  const stampato = L.leggiTestoStampato(CIE_FRONTE, OPZ);
  assert.deepEqual([stampato.cognome, stampato.nome, stampato.nascita, stampato.sesso, stampato.numero], ['PROVACCIA', 'ERMENEGILDA', '1980-04-19', 'F', 'CA00000AA']);
  assert.deepEqual(stampato.luogo, { stato: 'Italia', comune: 'ROMA', provincia: 'RM' });
  assert.equal(stampato.scadenza, '2031-04-19');
  const r = L.combinaLetture([{ mrz, stampato: L.leggiTestoStampato(CIE_RETRO, OPZ) }, { mrz: null, stampato }], Object.assign({ responsabile: true }, OPZ));
  const v = k => r.campi[k] && r.campi[k].valore, a = k => r.campi[k] && r.campi[k].affidabilita;
  assert.deepEqual([v('cognome'), v('nome'), v('genere'), v('nascita'), v('cittadinanza'), v('luogoNascita'), v('comune'), v('provincia')],
    ['PROVACCIA', 'ERMENEGILDA', 'F', '1980-04-19', 'Italia', 'Italia', 'ROMA', 'RM']);
  assert.deepEqual([v('tipoDocumento'), v('numeroDocumento'), v('luogoRilascio')], ["CARTA IDENTITA' ELETTRONICA", 'CA00000AA', 'Italia']);
  assert.deepEqual([a('cognome'), a('nome'), a('nascita'), a('numeroDocumento'), a('cittadinanza'), a('genere')], [L.SICURO, L.SICURO, L.SICURO, L.SICURO, L.SICURO, L.SICURO]);
  assert.deepEqual([a('luogoNascita'), a('comune'), a('provincia')], [L.DA_VERIFICARE, L.DA_VERIFICARE, L.DA_VERIFICARE], 'testo stampato: da verificare (il comune lo conferma poi l\'elenco dei comuni, nella pagina)');
  // 06/11/2026 (il titolare: «giusta ma in giallo»): CIE con la MRZ valida e il numero nel formato della CIE, tipo certo
  assert.equal(a('tipoDocumento'), L.SICURO, 'CIE con la MRZ valida: tipo certo');
  assert.equal(r.esito, 'ok');
  assert.equal(r.documento.tipo, 'cie');
  assert.ok(!r.avvisi.some(x => x.codice === 'documento_scaduto'));
});

test('altri ospiti: si propongono solo i dati anagrafici, mai quelli del documento (minimizzazione)', () => {
  const r = L.combinaLetture([{ mrz: L.leggiMrz(L.trovaMrz(CIE_RETRO).righe, OGGI), stampato: L.leggiTestoStampato(CIE_FRONTE, OPZ) }], Object.assign({ responsabile: false }, OPZ));
  assert.deepEqual(Object.keys(r.campi).sort(), ['cittadinanza', 'cognome', 'comune', 'genere', 'luogoNascita', 'nascita', 'nome', 'provincia']);
});

test('passaporti, carte straniere, documenti di viaggio: tipo solo suggerito o lasciato all\'ospite (mai «passaporto ordinario» a caso)', () => {
  const base = { stato: 'DEU', cognome: 'MUSTERMANN', nome: 'ERIKA', numero: 'C01X00T47', nascita: '640812', sesso: 'F', scadenza: '310801' };
  const tipo = righe => L.combinaLetture([{ mrz: L.leggiMrz(L.trovaMrz(righe).righe, OGGI), stampato: null }], Object.assign({ responsabile: true }, OPZ));
  const p = tipo(td3(Object.assign({}, base, { stato: 'D', cittadinanza: 'D' })));
  assert.equal(p.campi.tipoDocumento.valore, null);
  assert.equal(p.campi.tipoDocumento.suggerimento, 'PASSAPORTO ORDINARIO');
  assert.equal(p.campi.cittadinanza.valore, 'Germania');
  assert.equal(p.campi.luogoRilascio.valore, 'Germania');
  assert.equal(tipo(td3(Object.assign({}, base, { tipo: 'PD' }))).campi.tipoDocumento.suggerimento, 'PASSAPORTO DIPLOMATICO');
  assert.equal(tipo(td3(Object.assign({}, base, { tipo: 'PS' }))).campi.tipoDocumento.suggerimento, 'PASSAPORTO DI SERVIZIO');
  const viaggio = tipo(td3(Object.assign({}, base, { tipo: 'PT' })));
  assert.equal(viaggio.campi.tipoDocumento, undefined, 'documento di viaggio particolare: nessun tipo');
  assert.ok(viaggio.avvisi.some(a => a.codice === 'tipo_da_scegliere'));
  const carta = tipo(td1(Object.assign({}, base, { tipo: 'ID', stato: 'D', cittadinanza: 'D', numero: 'L01X00T47' })));
  assert.equal(carta.campi.tipoDocumento.suggerimento, "CARTA DI IDENTITA'");
  assert.equal(carta.campi.cittadinanza.valore, 'Germania');
  // documento italiano TD1 che non è una CIE (per esempio un permesso di soggiorno): nessun tipo
  assert.equal(tipo(td1(Object.assign({}, base, { tipo: 'IT', stato: 'ITA', cittadinanza: 'MAR', numero: 'I12345678' }))).campi.tipoDocumento, undefined);
  // apolide: cittadinanza vuota con avviso
  const apolide = tipo(td3(Object.assign({}, base, { stato: 'D', cittadinanza: 'XXA' })));
  assert.equal(apolide.campi.cittadinanza, undefined);
  assert.ok(apolide.avvisi.some(a => a.codice === 'cittadinanza_non_in_elenco'));
  assert.equal(apolide.campi.luogoRilascio.affidabilita, L.DA_VERIFICARE, 'Stato emittente diverso dalla cittadinanza: da verificare');
});

test('patente (senza MRZ, campi numerati), carta cartacea, luogo di nascita all\'estero', () => {
  const patente = ['PATENTE DI GUIDA', 'REPUBBLICA ITALIANA', '1. PROVACCIA', '2. TEODORICO', '3. 10/11/90 ROMA (RM)', '4a. 01/02/2020 4c. MIT-UCO', '4b. 01/02/2030', '5. U1A23B456C', '9. B'];
  const s = L.leggiTestoStampato(patente, OPZ);
  assert.deepEqual([s.cognome, s.nome, s.nascita, s.numero, s.scadenza, s.rilascio], ['PROVACCIA', 'TEODORICO', '1990-11-10', 'U1A23B456C', '2030-02-01', '2020-02-01']);
  assert.deepEqual(s.luogo, { stato: 'Italia', comune: 'ROMA', provincia: 'RM' });
  const r = L.combinaLetture([{ mrz: null, stampato: s }], Object.assign({ responsabile: true }, OPZ));
  // 06/11/2026: intestazione e campi numerati letti, il tipo è certo (prima solo suggerito); così il luogo di rilascio, con REPUBBLICA ITALIANA
  assert.deepEqual([r.campi.tipoDocumento.valore, r.campi.tipoDocumento.affidabilita], ['PATENTE DI GUIDA', L.SICURO]);
  assert.deepEqual([r.campi.luogoRilascio.valore, r.campi.luogoRilascio.affidabilita], ['Italia', L.SICURO]);
  assert.equal(r.campi.genere, undefined, 'la patente non riporta il sesso');
  assert.equal(r.campi.cittadinanza, undefined, 'la patente non riporta la cittadinanza');
  assert.equal(r.campi.luogoRilascio.valore, 'Italia');
  // senza MRZ i dati della persona restano tutti da verificare; certi solo tipo e luogo di rilascio, che dice l'intestazione (06/11/2026)
  assert.ok(Object.entries(r.campi).every(([k, c]) => c.affidabilita === (['tipoDocumento', 'luogoRilascio'].includes(k) ? L.SICURO : L.DA_VERIFICARE)), 'senza MRZ i dati della persona da verificare');
  const cartacea = ['REPUBBLICA ITALIANA', 'CARTA D\'IDENTITA\'', 'N. AX 1234567', 'COGNOME PROVACCIA', 'NOME CLOTILDE', 'NATO IL 15/01/2004', 'A REGGIO NELL\'EMILIA (RE)', 'CITTADINANZA ITALIANA'];
  const c = L.leggiTestoStampato(cartacea, OPZ);
  assert.deepEqual([c.cognome, c.nome, c.nascita, c.numero], ['PROVACCIA', 'CLOTILDE', '2004-01-15', 'AX1234567']);
  assert.deepEqual(c.luogo, { stato: 'Italia', comune: 'REGGIO NELL\'EMILIA', provincia: 'RE' });
  assert.equal(L.combinaLetture([{ stampato: c }], Object.assign({ responsabile: true }, OPZ)).campi.tipoDocumento.suggerimento, "CARTA DI IDENTITA'");
  assert.deepEqual(L.leggiLuogo('BERLINO (GERMANIA)', OPZ), { stato: 'Germania', comune: undefined, provincia: undefined });
  assert.equal(L.leggiLuogo('SPRINGFIELD (XX)', OPZ), null, 'sigla che non è una provincia: nulla');
});

test('controlli: nomi invertiti, documento scaduto, codice fiscale che non coincide, nascita futura, numero = codice fiscale', () => {
  const mrz = L.leggiMrz(L.trovaMrz(CIE_RETRO).righe, OGGI);
  const invertito = L.leggiTestoStampato(['COGNOME / SURNAME', 'ERMENEGILDA', 'NOME / NAME', 'PROVACCIA'], OPZ);
  const r = L.combinaLetture([{ mrz, stampato: invertito }], Object.assign({ responsabile: false }, OPZ));
  assert.ok(r.avvisi.some(a => a.codice === 'nomi_invertiti'));
  assert.equal(r.campi.cognome.valore, 'PROVACCIA', 'vale la struttura della MRZ');
  assert.equal(r.campi.cognome.affidabilita, L.DA_VERIFICARE);
  const scaduta = L.leggiMrz(L.trovaMrz(td1({ tipo: 'CI', stato: 'ITA', cognome: 'PROVACCIA', nome: 'ERMENEGILDA', numero: 'CA00000AA', nascita: '800419', sesso: 'F', scadenza: '250419' })).righe, OGGI);
  assert.ok(L.combinaLetture([{ mrz: scaduta }], OPZ).avvisi.some(a => a.codice === 'documento_scaduto'), 'scaduto: avviso, non blocco');
  const base = 'PRVRNG80D19H501'; const cfMaschio = base + L.carattereControlloCF(base);   // giorno 19: maschio, non coincide con «F»
  const conCf = L.combinaLetture([{ mrz, stampato: L.leggiTestoStampato(['CODICE FISCALE', cfMaschio], OPZ) }], OPZ);
  assert.ok(conCf.avvisi.some(a => a.codice === 'cf_non_coincide'));
  assert.equal(conCf.campi.genere.affidabilita, L.DA_VERIFICARE);
  const futuro = L.combinaLetture([{ stampato: L.leggiTestoStampato(['COGNOME', 'ROSSI', 'NOME', 'ADA', 'DATA DI NASCITA', '01.01.2030'], OPZ) }], OPZ);
  assert.equal(futuro.campi.nascita, undefined);
  const cfNumero = 'PRVRNG80D59H501' + L.carattereControlloCF('PRVRNG80D59H501');
  const pat = L.leggiTestoStampato(['PATENTE DI GUIDA', '1. ROSSI', '2. ADA', '3. 01/01/80 ROMA (RM)', '5. ' + cfNumero], OPZ);
  assert.equal(pat.numero, undefined, 'il codice fiscale non diventa mai il numero del documento');
  assert.equal(pat.codiceFiscale, cfNumero);
});

test('compilazione: solo i campi vuoti; valori già inseriti e diversi = conflitto da decidere; stessa persona', () => {
  const proposte = { cognome: { valore: 'ROSSI', affidabilita: L.SICURO }, nome: { valore: 'ADA', affidabilita: L.SICURO }, nascita: { valore: '1980-01-01', affidabilita: L.SICURO },
    cittadinanza: { valore: 'Italia', affidabilita: L.DA_VERIFICARE }, tipoDocumento: { valore: null, suggerimento: 'PASSAPORTO ORDINARIO' } };
  const p = L.pianificaCompilazione({ cognome: 'Rossi', nome: 'Bice', nascita: '', cittadinanza: '' }, proposte);
  assert.deepEqual(p.scrivere.map(x => x.campo).sort(), ['cittadinanza', 'nascita']);
  assert.deepEqual(p.conflitti, [{ campo: 'nome', attuale: 'Bice', letto: 'ADA', affidabilita: L.SICURO }]);
  assert.deepEqual(p.confermati, [{ campo: 'cognome', valore: 'Rossi' }]);
  assert.ok(L.stessaPersona({ cognome: 'Rossi', nome: 'Ada', nascita: '1980-01-01' }, { cognome: 'ROSSI', nome: 'ADA', nascita: '1980-01-01' }));
  assert.ok(!L.stessaPersona({ cognome: 'Rossi', nome: 'Ada', nascita: '1980-01-01' }, { cognome: 'ROSSI', nome: 'ADA', nascita: '1981-01-01' }));
});

test('Alloggiati Web: i dati letti da una CIE e da un passaporto tedesco producono un TXT valido (stesso percorso dei dati scritti a mano)', async () => {
  const { generaTxt } = await import('../api/_checkin-alloggiati.js');
  const { tabelle, NOW } = await import('./helpers.mjs');
  const daProposte = (r, extra) => Object.assign(Object.fromEntries(Object.entries(r.campi).filter(([, c]) => c.valore).map(([k, c]) => [k, c.valore])), extra);
  const resp = L.combinaLetture([{ mrz: L.leggiMrz(L.trovaMrz(CIE_RETRO).righe, OGGI) }, { stampato: L.leggiTestoStampato(CIE_FRONTE, OPZ) }], Object.assign({ responsabile: true }, OPZ));
  const tedesco = L.combinaLetture([{ mrz: L.leggiMrz(L.trovaMrz(td3({ stato: 'D', cittadinanza: 'D', cognome: 'PROVACCIA', nome: 'TEODORICO', numero: 'C01X00T47', nascita: '101110', sesso: 'M', scadenza: '300101' })).righe, OGGI) }],
    Object.assign({ responsabile: false }, OPZ));
  const ospiti = [daProposte(resp, { numero: 1, isResponsabile: true }), daProposte(tedesco, { numero: 2, luogoNascita: 'Germania' })];
  // il luogo di nascita del tedesco non è nella MRZ: qui lo «scrive l'ospite», come farebbe a mano
  assert.equal(tedesco.campi.luogoNascita, undefined);
  const dati = { dataCheckin: '2026-11-02', numeroOspiti: 2, numeroNotti: 3, tipoGruppo: 'famiglia', ospiti };
  const g = generaTxt(dati, tabelle(), NOW);
  assert.equal(g.ok, true, JSON.stringify(g.problemi));
  assert.equal(g.lines.length, 2);
  for (const l of g.lines) assert.equal(l.length, 168);
  assert.ok(g.lines[0].includes('PROVACCIA') && g.lines[0].includes('CA00000AA'));
  assert.ok(!g.lines[1].includes('C01X00T47'), 'nessun dato del documento per il familiare');
});

test('OCR imperfetto: «<» letti come C/K, etichette senza spazi («NATAIL»), cittadinanza dal codice stampato, testo a caso ignorato', () => {
  // riempimento letto come C: il nome finisce dove comincia il riempimento
  assert.equal(L.pulisciRigaMrz('P<D<<PROVACCIA<<TEODORICO<CCCCCCCCCCCCCCCCCCC'), 'P<D<<PROVACCIA<<TEODORICO<<<<<<<<<<<<<<<<<<<<');
  const r = L.leggiMrz(L.trovaMrz(td3({ stato: 'D', cittadinanza: 'D', cognome: 'PROVACCIA', nome: 'TEODORICO', numero: 'C01X00T47', nascita: '101110', sesso: 'M', scadenza: '300101' })
    .map((x, i) => i === 0 ? x.replace(/<{12}$/, '<<<<KNAUNE<<') : x)).righe, OGGI);
  assert.equal(r.campi.nome.valore, 'TEODORICO', 'rumore dopo il riempimento ignorato');
  const s = L.leggiTestoStampato(['REPUBBLICA ITALIANA', "CARTA D'IDENTITA", 'COGNOME PROVACCIA', 'NOME CLOTILDE', 'NATAIL 15/01/2004', "A REGGIO NELL'EMILIA (RE)", 'CITTADINANZA ITALIANA'], OPZ);
  assert.equal(s.nascita, '2004-01-15');
  assert.equal(s.cittadinanza, 'Italia');
  assert.equal(L.leggiTestoStampato(CIE_FRONTE, OPZ).cittadinanza, 'Italia', 'CIE: codice ITA sotto «CITTADINANZA»');
  // testo senza segni di documento e senza MRZ (foto qualsiasi): non si usa
  const caso = L.leggiTestoStampato(['NOM ANRAEIENSEELIWRENNARATERESHANSN', 'XQ WZ'], OPZ);
  assert.equal(caso.cognome, undefined, 'parola di 31 lettere: non è un nome');
  const solo = L.leggiTestoStampato(['COGNOME', 'ROSSI'], OPZ);
  assert.equal(solo.credibile, false);
  assert.equal(L.combinaLetture([{ mrz: null, stampato: solo }], OPZ).esito, 'nessun_dato');
  // righe di lettere a caso lunghe come una MRZ: non diventano una MRZ (servono cifre di controllo esatte e il riempimento)
  assert.equal(L.trovaMrz(['ANRAEIENSEELIWRENNARATERESHANSNQWERTYUIOPAS<', 'ZXCVBNMLKJHGFDSAQWERTYUIOPLKJHGFDSAZXCVBNMQ<']), null);
});

test('nomi: MRZ e testo stampato quasi uguali → vale la MRZ, da verificare; Ü/UE e MRZ troncata → il testo stampato', () => {
  const m = L.leggiMrz(L.trovaMrz(td3({ stato: 'D', cittadinanza: 'D', cognome: 'MUELLER', nome: 'TEODORID', numero: 'C01X00T47', nascita: '101110', sesso: 'M', scadenza: '300101' })).righe, OGGI);
  const st = L.leggiTestoStampato(['REISEPASS / PASSPORT', 'NAME / SURNAME / NOM', 'MÜLLER', 'VORNAMEN / GIVEN NAMES / PRÉNOMS', 'TEODORICO'], OPZ);
  assert.equal(st.nome, 'TEODORICO', 'etichetta accentata («PRÉNOMS») riconosciuta');
  const r = L.combinaLetture([{ mrz: m, stampato: st }], OPZ);
  assert.deepEqual([r.campi.cognome.valore, r.campi.cognome.affidabilita], ['MÜLLER', L.SICURO], 'MÜLLER = MUELLER (traslitterazione ICAO)');
  assert.deepEqual([r.campi.nome.valore, r.campi.nome.affidabilita], ['TEODORID', L.DA_VERIFICARE], 'diversi: la MRZ, da controllare');
  // come sulle foto vere (CIE): GIOVANNA nella MRZ, «CIOVANNA» nel testo stampato → GIOVANNA
  const cie = L.leggiMrz(L.trovaMrz(td1({ tipo: 'C<', stato: 'ITA', cognome: 'PROVACCIA', nome: 'GIOVANNA', numero: 'CA00000AA', nascita: '800419', sesso: 'F', scadenza: '300419' })).righe, OGGI);
  const r2 = L.combinaLetture([{ mrz: cie, stampato: L.leggiTestoStampato(['COGNOME / SURNAME', 'PROVACCIA', 'NOME / NAME', 'CIOVANNA'], OPZ) }], OPZ);
  assert.equal(r2.campi.nome.valore, 'GIOVANNA');
  // MRZ troncata (nome lungo): la MRZ ha solo l'inizio, vale il testo stampato
  const lungo = td3({ stato: 'D', cittadinanza: 'D', cognome: 'MUELLER', nome: 'TEODORICO MASSIMILIANO GIOVANNI', numero: 'C01X00T47', nascita: '101110', sesso: 'M', scadenza: '300101' });
  assert.ok(!lungo[0].endsWith('<'), 'la riga dei nomi è piena');
  const mt = L.leggiMrz(L.trovaMrz(lungo).righe, OGGI);
  const st3 = L.leggiTestoStampato(['REISEPASS / PASSPORT', 'NAME / SURNAME / NOM', 'MÜLLER', 'VORNAMEN / GIVEN NAMES / PRÉNOMS', 'TEODORICO MASSIMILIANO GIOVANNI'], OPZ);
  const r3 = L.combinaLetture([{ mrz: mt, stampato: st3 }], OPZ);
  assert.deepEqual([r3.campi.nome.valore, r3.campi.nome.affidabilita], ['TEODORICO MASSIMILIANO GIOVANNI', L.DA_VERIFICARE]);
});

// ---- Aggancio in checkin.js e regole di privacy del codice della scansione ----

// ---- Foto vere (06/11/2026): righe di testo e MRZ trovate prima dell'OCR, «<» riconosciuti dalla forma, letture unite ----
// Le prove usano solo disegni fatti qui e dati di fantasia: le foto dei documenti veri usate per mettere a punto il codice
// sono rimaste sul computer di chi ha fatto le prove e non sono nel repository.
const I = await import('../public/scansione/immagine.js');
function foglio(w, h) { return { g: new Uint8Array(w * h).fill(255), w, h }; }
function tratto(t, x0, y0, x1, y1, sp) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) * 2 + 1, r = sp / 2;
  for (let k = 0; k <= n; k++) {
    const x = x0 + (x1 - x0) * k / n, y = y0 + (y1 - y0) * k / n;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const xx = Math.round(x + dx), yy = Math.round(y + dy);
      if (xx >= 0 && yy >= 0 && xx < t.w && yy < t.h) t.g[yy * t.w + xx] = 0;
    }
  }
}
// Caratteri disegnati a tratti: «<» come nell'OCR-B (due tratti dagli angoli a destra alla punta a sinistra), qualche lettera
// che l'OCR confonde con il «<» (L, K, C, E, I) e un riquadro per tutte le altre lettere e cifre.
function glifo(t, ch, x, y, w, h, sp) {
  const T = (a, b, c, d) => tratto(t, x + a * w, y + b * h, x + c * w, y + d * h, sp);
  if (ch === '<') { T(1, 0, 0, 0.5); T(0, 0.5, 1, 1); }
  else if (ch === '>') { T(0, 0, 1, 0.5); T(1, 0.5, 0, 1); }
  else if (ch === 'L') { T(0, 0, 0, 1); T(0, 1, 1, 1); }
  else if (ch === 'K') { T(0, 0, 0, 1); T(1, 0, 0, 0.5); T(0, 0.5, 1, 1); }
  else if (ch === 'E') { T(0, 0, 0, 1); T(0, 0, 1, 0); T(0, 0.5, 0.8, 0.5); T(0, 1, 1, 1); }
  else if (ch === 'C') { T(1, 0, 0.25, 0); T(0.25, 0, 0, 0.3); T(0, 0.3, 0, 0.7); T(0, 0.7, 0.25, 1); T(0.25, 1, 1, 1); }
  else if (ch === 'I') { T(0.5, 0, 0.5, 1); T(0.2, 0, 0.8, 0); T(0.2, 1, 0.8, 1); }
  else { T(0, 0, 1, 0); T(1, 0, 1, 1); T(1, 1, 0, 1); T(0, 1, 0, 0); T(0, 0.5, 1, 0.5); }
}
// MRZ disegnata: righe di caratteri a passo fisso, con un'inclinazione (gradi) intorno al centro del foglio
function disegnaMrz(t, righe, { x0, y0, passo, alt, larg, interlinea, sp, inclinazione = 0, salta = [] }) {
  const a = inclinazione * Math.PI / 180, cx = t.w / 2, cy = t.h / 2;
  righe.forEach((r, ri) => [...r].forEach((ch, i) => {
    if (salta.some(([sr, si]) => sr === ri && si === i)) return;
    const px = x0 + i * passo, py = y0 + ri * interlinea;
    const qx = cx + (px - cx) * Math.cos(a) - (py - cy) * Math.sin(a), qy = cy + (px - cx) * Math.sin(a) + (py - cy) * Math.cos(a);
    glifo(t, ch, qx, qy, larg, alt, sp);
  }));
}
const trasposto = t => { const o = foglio(t.h, t.w); for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) o.g[x * t.h + (t.h - 1 - y)] = t.g[y * t.w + x]; return o; };   // girato di 90° in senso orario

test('forma del «<»: riconosciuto sottile e spesso (OCR-B), capovolto (MRZ sottosopra); L, K, C, E, I e le altre lettere no', () => {
  const t = foglio(900, 120), voci = ['<', '<', '>', 'L', 'K', 'C', 'E', 'I', 'B'];
  voci.forEach((ch, i) => glifo(t, ch, 20 + i * 95, 30, 30, 44, i === 1 ? 9 : 4));
  const { comp, lab } = I.macchie(t.g, t.w, t.h, true);
  const forme = comp.filter(c => c.area > 30).sort((a, b) => a.x0 - b.x0).map(c => I.eChevron(lab, t.w, c.id, c));
  assert.deepEqual(forme, [1, 1, -1, 0, 0, 0, 0, 0, 0]);
});

test('MRZ nell\'immagine: caselle della griglia, «<» dalla forma, carattere sbiadito come casella ignota; l\'OCR legge L al posto di «<»', () => {
  const righe = td1({ tipo: 'C<', stato: 'ITA', cognome: 'PROVACCIA', nome: 'ERMENEGILDA', numero: 'CA00000AA', nascita: '800419', sesso: 'F', scadenza: '310419' });
  const t = foglio(1300, 260);
  disegnaMrz(t, righe, { x0: 40, y0: 40, passo: 40, alt: 40, larg: 26, interlinea: 70, sp: 5, salta: [[0, 6]] });   // la «A» di CA sbiadita
  const gl = I.glifiMrz(t.g, t.w, t.h, 40);
  assert.equal(gl.righe.length, 3);
  assert.deepEqual(gl.righe.map(r => r.glifi.length), [30, 30, 30], 'tre righe da 30 caselle');
  gl.righe.forEach((r, ri) => assert.deepEqual(r.glifi.map(g => g.chevron ? '<' : g.ignoto ? '?' : '·').join(''),
    [...righe[ri]].map((c, i) => c === '<' ? '<' : (ri === 0 && i === 6 ? '?' : '·')).join(''), 'riga ' + (ri + 1)));
  // l'OCR (finto): ogni «<» letto L, la casella sbiadita letta «A»; simboli con i riquadri delle caselle
  const simboli = [];
  gl.righe.forEach((r, ri) => r.glifi.forEach((g, i) => simboli.push({ text: righe[ri][i] === '<' ? 'L' : righe[ri][i], confidence: 80, bbox: { x0: g.x0, y0: r.y0, x1: g.x1, y1: r.y1 } })));
  assert.deepEqual(gl.righe.map(r => I.allineaSimboli(simboli, r).testo), righe, 'le L tornano «<», la casella ignota prende la lettera letta');
  assert.equal(L.leggiMrz(gl.righe.map(r => I.allineaSimboli(simboli, r).testo), OGGI).valida, true);
  // un simbolo di un'altra riga non entra; una casella senza simbolo resta «?» (nessun dato inventato)
  const r0 = gl.righe[0];
  assert.equal(I.allineaSimboli(simboli.filter(x => !(x.bbox.y0 === r0.y0 && x.bbox.x0 === r0.glifi[3].x0)), r0).testo, righe[0].slice(0, 3) + '?' + righe[0].slice(4));
  // immagine pulita per l'OCR: solo le caselle delle righe; senza i «<» se richiesto
  const pulita = I.soloGlifi(t.g, t.w, t.h, gl.lab, gl.righe, true);
  const g20 = gl.righe[0].glifi[20];
  assert.ok(pulita.slice(g20.y0 * t.w + g20.x0, g20.y0 * t.w + g20.x1).every(v => v === 255), 'un «<» tolto');
});

test('pagina: la MRZ si trova tra il disordine anche storta, in verticale (inclinazione con il segno giusto) e capovolta', () => {
  const td3 = ['P<D<<PROVACCIA<<TEODORICO<<<<<<<<<<<<<<<<<<<', 'C01X00T478D<<1011108M3001019<<<<<<<<<<<<<<<8'];
  const t = foglio(1000, 700);
  // «tovaglia» intorno al documento: tratti di misure e spessori diversi (fuori dal riquadro del documento, 40-960 × 300-650)
  let seme = 7; const caso = () => (seme = (seme * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 140; k++) {
    const x = caso() * 1000, y = caso() * 700, l = 20 + caso() * 90, a = caso() * Math.PI, x1 = x + Math.cos(a) * l, y1 = y + Math.sin(a) * l;
    if (Math.max(x, x1) > 30 && Math.min(x, x1) < 970 && Math.max(y, y1) > 290 && Math.min(y, y1) < 660) continue;
    tratto(t, x, y, x1, y1, 2 + Math.round(caso() * 8));
  }
  // testo stampato e MRZ (righe di 44 caratteri, inclinate di 2°)
  for (let r = 0; r < 4; r++) disegnaMrz(t, ['PROVA DI TESTO ' + r], { x0: 120, y0: 330 + r * 40, passo: 16, alt: 18, larg: 11, interlinea: 0, sp: 2 });
  disegnaMrz(t, td3, { x0: 70, y0: 540, passo: 19, alt: 20, larg: 13, interlinea: 34, sp: 3, inclinazione: 2 });
  const an = I.analizzaPagina(t.g, t.w, t.h);
  assert.ok(an.mrz, 'MRZ trovata');
  assert.equal(an.mrz.righe, 2);
  assert.equal(an.mrz.verticale, false);
  assert.ok(Math.abs(an.mrz.zona.angolo * 180 / Math.PI - 2) < 0.8, 'inclinazione di circa 2°: ' + (an.mrz.zona.angolo * 180 / Math.PI).toFixed(2));
  // girata di 90°: righe verticali; la riga va verso il basso con l'inclinazione riportata (π/2 + 2°)
  const v = trasposto(t), av = I.analizzaPagina(v.g, v.w, v.h);
  assert.equal(av.mrz && av.mrz.verticale, true);
  assert.ok(Math.abs(av.mrz.zona.angolo * 180 / Math.PI - 92) < 0.8, 'angolo in verticale: ' + (av.mrz.zona.angolo * 180 / Math.PI).toFixed(2));
  // ritaglio dritto: i «<» della MRZ girata tornano «<» (o tutti capovolti se il verso è l'opposto)
  for (const [m, an2] of [[t, an], [v, av]]) {
    const crop = I.estrai(m.g, m.w, m.h, an2.mrz.zona, 40 / an2.mrz.s);
    const bin = I.sauvola(crop.g, crop.w, crop.h, 81, 0.2), gl = I.glifiMrz(bin, crop.w, crop.h, 40);
    assert.deepEqual(gl.righe.map(r => r.glifi.length), [44, 44]);
    assert.ok(gl.chevron >= 30 && gl.capovolti === 0, 'chevron ' + gl.chevron + ', capovolti ' + gl.capovolti);
  }
  // capovolta: i «<» risultano tutti capovolti (la lettura gira il ritaglio di 180°)
  const c = { g: t.g.slice().reverse(), w: t.w, h: t.h }, ac = I.analizzaPagina(c.g, c.w, c.h);
  const crop = I.estrai(c.g, c.w, c.h, ac.mrz.zona, 40 / ac.mrz.s);
  const gl = I.glifiMrz(I.sauvola(crop.g, crop.w, crop.h, 81, 0.2), crop.w, crop.h, 40);
  assert.ok(gl.capovolti >= 30 && gl.chevron === 0);
  // solo disordine: nessuna MRZ e nessuna zona di testo
  const d = foglio(800, 600); seme = 11;
  for (let k = 0; k < 120; k++) { const x = caso() * 800, y = caso() * 600, l = 10 + caso() * 120, a = caso() * Math.PI; tratto(d, x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, 2 + Math.round(caso() * 10)); }
  const ad = I.analizzaPagina(d.g, d.w, d.h);
  assert.equal(ad.mrz, null);
  assert.equal(ad.testo, null);
});

test('immagine: ritaglio girato, nitidezza, contrasto', () => {
  const t = foglio(200, 100);
  for (let y = 40; y < 44; y++) for (let x = 150; x < 154; x++) t.g[y * 200 + x] = 0;
  // zona centrata sul punto, riga verso il basso (90°): il punto finisce al centro del ritaglio
  const r = I.estrai(t.g, t.w, t.h, { cx: 152, cy: 42, lungo: 40, traverso: 20, angolo: Math.PI / 2 }, 1);
  assert.deepEqual([r.w, r.h], [40, 20]);
  assert.ok(r.g[10 * 40 + 20] < 60 && r.g[2 * 40 + 2] > 200);
  const nitida = foglio(300, 300);
  for (let k = 0; k < 20; k++) tratto(nitida, 10, 10 + k * 14, 290, 10 + k * 14, 3);
  // sfocata: media su 11×11 pixel (come una foto mossa)
  const sfocata = new Uint8Array(300 * 300);
  for (let y = 0; y < 300; y++) for (let x = 0; x < 300; x++) {
    let somma = 0, n = 0;
    for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < 300 && xx >= 0 && xx < 300) { somma += nitida.g[yy * 300 + xx]; n++; } }
    sfocata[y * 300 + x] = somma / n;
  }
  assert.ok(I.nitidezza(nitida.g, 300, 300) > 18);
  assert.ok(I.nitidezza(sfocata, 300, 300) < I.nitidezza(nitida.g, 300, 300) / 2, 'sfocata: ' + I.nitidezza(sfocata, 300, 300).toFixed(1));
  assert.deepEqual([...I.distendi(Uint8Array.from([100, 110, 120]))].map(v => v > 127), [false, false, true]);
});

test('letture unite: le cifre di controllo scelgono tra le letture; un campo che non si può decidere resta vuoto, mai corretto a caso', () => {
  const td1v = td1({ tipo: 'C<', stato: 'ITA', cognome: 'PROVACCIA', nome: 'ERMENEGILDA', numero: 'CA00000KL', nascita: '800419', sesso: 'F', scadenza: '310419' });
  // tre letture dello stesso retro: la «A» del numero sbiadita (letta 1 o non letta), la cifra di controllo della nascita letta
  // U, J e 0, «ITA» della cittadinanza letta LIA, 1TA, TTA, una L in mezzo ai «<» dei dati facoltativi
  const v = [
    [td1v[0].replace('CA0', 'C10'), td1v[1].slice(0, 6) + 'U' + td1v[1].slice(7, 15) + 'LIA' + td1v[1].slice(18, 21) + 'L' + td1v[1].slice(22), td1v[2]],
    [td1v[0].replace('CA0', 'C?0'), td1v[1].slice(0, 6) + 'J' + td1v[1].slice(7, 15) + '1TA' + td1v[1].slice(18), td1v[2]],
    [td1v[0].replace('CA0', 'C?0'), td1v[1].slice(0, 15) + 'TTA' + td1v[1].slice(18), td1v[2]]
  ];
  const f = L.fondiMrz(v);
  assert.equal(f.formato, 'TD1');
  assert.equal(f.righe[1], td1v[1], 'nascita 0 (cifra), ITA (codice esistente), «<» al posto della L');
  const m = L.leggiMrz(f.righe, OGGI, f);
  assert.deepEqual([m.campi.nascita.valore, m.campi.cittadinanza.valore, m.campi.cognome.valore, m.campi.nome.valore], ['1980-04-19', 'Italia', 'PROVACCIA', 'ERMENEGILDA']);
  // il numero non si può leggere: niente numero. (Cambiare la L finale in I farebbe tornare la cifra di controllo, e anche
  // quella complessiva: C100000KI. Si correggono solo le caselle incerte, cioè quella sbiadita.)
  assert.equal(m.campi.numeroDocumento, undefined);
  // 06/11/2026: per la CIE la correzione resta nel formato del numero (C, lettera, 5 cifre, 2 lettere); senza le caselle incerte
  // sbaglia lo stesso, con CL00000KI invece di C100000KI (che ha una cifra al posto della lettera)
  assert.equal(L.leggiMrz(f.righe, OGGI).campi.numeroDocumento.valore, 'CL00000KI', 'senza le caselle incerte la correzione sbaglierebbe');
  // due letture su tre coincidono e tornano: si tiene quella
  const buona = L.fondiMrz([td1v, td1v, v[0]]);
  assert.deepEqual(buona.righe, td1v);
  assert.equal(L.leggiMrz(buona.righe, OGGI, buona).valida, true);
  // una sola casella incerta in una data: la cifra di controllo la determina (il campo resta da controllare)
  const d = L.fondiMrz([[td1v[0], td1v[1].slice(0, 3) + '?' + td1v[1].slice(4), td1v[2]]]);
  assert.deepEqual([d.righe[1], d.dedotti], [td1v[1], ['birthDate']]);
  assert.equal(L.leggiMrz(d.righe, OGGI, d).campi.nascita.affidabilita, L.DA_VERIFICARE);
  // TD3: la cifra complessiva letta B in una lettura (casella di sole cifre: diventa 8) e 3 in un'altra; un «<» dei dati
  // facoltativi letto D: la cifra complessiva sceglie
  const p = td3({ stato: 'D', cittadinanza: 'D', cognome: 'PROVACCIA', nome: 'TEODORICO', numero: 'C01X00T47', nascita: '101110', sesso: 'M', scadenza: '300101' });
  assert.equal(p[1][43], '8');
  const p2 = L.fondiMrz([[p[0], p[1].slice(0, 43) + 'B'], [p[0], p[1].slice(0, 43) + '3'], [p[0], p[1].slice(0, 42) + 'D' + p[1].slice(43)]]);
  assert.deepEqual(p2.righe, p);
  assert.equal(L.leggiMrz(p2.righe, OGGI, p2).valida, true);
});

test('testo stampato delle foto vere: etichette lette male, rumore dopo il nome, colonne della CIE, permesso tedesco, Stato con la sigla', () => {
  // CIE: «SURNAME» letto «SURAT» con rumore, «NOME» letto «NCE», etichetta inglese sulla riga sotto, Stato estero con la sigla ISO
  const cie = L.leggiTestoStampato(['REPUBBLICA ITALIANA', 'CARTA DI IDENTITA / IDENTITY CARD', 'COGNOME SURAT x, NS ©', 'PROVACCIA x Ch i', 'NCE / NAME', 'GIOVANNA',
    'LUOGO E DATA DI NASCITA', 'PLACE AND DATE OF BIRTH Yo 4 @ Ph', 'SAO PAULO (BRA) 15.01.1990'], OPZ);
  assert.deepEqual([cie.cognome, cie.nome, cie.luogo && cie.luogo.stato, cie.nascita], ['PROVACCIA', 'GIOVANNA', 'Brasile', '1990-01-15']);
  // passaporto: etichette in tre lingue («Surname» letto «Sumame»), rumore della foto dopo i nomi, sesso sulla riga del luogo
  const pass = L.leggiTestoStampato(['PASSAPORTO', 'Cognome. Sumame. Nom. (1)', 'PROVACCIA Eo)', 'Nome. Given Names. Prénoms. (2)', 'TEODORA Jo =.',
    'Sessc Sex. Sexe. (5) Luogo di nascita. Place of birth. Lieu de naissance. (6)', 'F ROMA (RM)'], OPZ);
  assert.deepEqual([pass.cognome, pass.nome, pass.sesso, pass.luogo], ['PROVACCIA', 'TEODORA', 'F', { stato: 'Italia', comune: 'ROMA', provincia: 'RM' }]);
  // CIE con le colonne (riquadri dell'OCR): sotto «CITTADINANZA» c'è ITA, non la riga di SESSO e STATURA; «Mm» = M
  const b = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });
  const col = L.leggiTestoStampato([{ testo: 'CARTA DI IDENTITA', bbox: b(90, 180, 870, 230) }, { testo: 'SESSO STATURA', bbox: b(420, 610, 810, 640) },
    { testo: 'CITTADINANZA', bbox: b(985, 606, 1187, 656) }, { testo: 'SEX HEIGHT', bbox: b(424, 640, 785, 670) }, { testo: 'NATIONALITY', bbox: b(986, 646, 1266, 673) },
    { testo: 'Mm 170', bbox: b(424, 680, 748, 709) }, { testo: 'ITA', bbox: b(985, 678, 1042, 707) }], OPZ);
  assert.deepEqual([col.sesso, col.cittadinanza], ['M', 'Italia']);
  // permesso di soggiorno tedesco: etichette di cognome e nome sulla stessa riga, valori sulle due righe sotto (nome in minuscolo)
  const pe = L.leggiTestoStampato(['AUFENTHALTSTITEL', 'NAMEN Vornamen/ SURNAMES Forenames', 'PROVACCIA', 'Teodoro', 'GESCHLECHT/ STAATSANGEHORIGKEIT/ GEBURTSDATUM',
    'SEX NATIONALITY DATE OF BIRTH', 'M SRB 01 02 1990'], OPZ);
  assert.deepEqual([pe.cognome, pe.nome, pe.sesso, pe.cittadinanza, pe.credibile], ['PROVACCIA', 'TEODORO', 'M', 'Serbia', true]);
  // un nome con una parte senza vocali è segnato come dubbio (la lettura ne cerca una seconda)
  assert.deepEqual(L.leggiTestoStampato(['COGNOME / SURNAME', 'PROVACCIA', 'NOME / NAME', 'CG OVANNA'], OPZ).dubbi, ['nome']);
  // la sigla ITA tra parentesi non è uno Stato estero; una provincia sconosciuta non dà un luogo
  assert.equal(L.leggiLuogo('ROMA (ITA)', OPZ), null);
  assert.equal(L.chiaveIcao('MÜLLER'), 'MUELLER');
});

// ---- Campi con elenco scrivibili, elenco dei comuni, fotocamera con il riquadro (06/11/2026, richiesta del titolare) ----

const RIGHE_COMUNI = read('public/elenchi/comuni.js').split('`')[1].split('\n');
function ElencoComuniDiProva() {
  // campi-elenco.js in un contesto isolato, con l'elenco dei comuni già «scaricato» (window.ELENCO_COMUNI)
  const ctx = { console, setTimeout, queueMicrotask, Promise, Event: class { constructor(t) { this.type = t; } }, document: { createElement() { return {}; }, head: { appendChild() {} } } };
  ctx.window = ctx;
  vm.createContext(ctx);
  ctx.ELENCO_COMUNI = read('public/elenchi/comuni.js').split('`')[1];
  vm.runInContext(read('public/campi-elenco.js'), ctx, { filename: 'campi-elenco.js' });
  return ctx.ElencoComuni;
}

test('CIE con il numero della MRZ illeggibile: resta una CIE (proposta con il fronte, altrimenti suggerita)', () => {
  const r = td1({ tipo: 'C<', stato: 'ITA', cognome: 'PROVACCIA', nome: 'ERMENEGILDA', numero: 'CA00000AA', nascita: '800419', sesso: 'F', scadenza: '310419' });
  const consumata = [r[0].slice(0, 6) + '?' + r[0].slice(7), r[1], r[2]];          // un carattere del numero non si legge
  const m = L.leggiMrz(consumata, OGGI);
  assert.equal(m.campi.numeroDocumento, undefined);
  assert.deepEqual(L.classificaDocumento(m, null), { tipo: 'cie', voce: L.TIPI_DOCUMENTO.CIE, modo: 'suggerito' });
  const fronte = L.leggiTestoStampato(['REPUBBLICA ITALIANA', 'CARTA DI IDENTITA / IDENTITY CARD', 'CA00000AA'], OPZ);
  assert.deepEqual(L.classificaDocumento(m, fronte), { tipo: 'cie', voce: L.TIPI_DOCUMENTO.CIE, modo: 'proposto' });
  const c = L.combinaLetture([{ mrz: m, stampato: null }, { mrz: null, stampato: fronte }], Object.assign({ responsabile: true }, OPZ));
  // MRZ non del tutto valida: il tipo arriva come proposta da controllare (la scansione lo scrive con il bordo arancione)
  assert.equal(c.campi.tipoDocumento.valore || c.campi.tipoDocumento.suggerimento, "CARTA IDENTITA' ELETTRONICA");
  assert.equal(c.campi.numeroDocumento.valore, 'CA00000AA', 'il numero dal fronte');
});

// 06/11/2026, prova del titolare: numero vuoto, sesso e tipo arancioni. Sulle foto vere il numero nella MRZ aveva un carattere
// consumato (cifra di controllo che non torna) e il fronte, a bassa risoluzione, una lettera letta «1».
test('numero della CIE: dal fronte, confermato dalla MRZ anche con un carattere consumato; letture alternative solo se la MRZ le conferma; sesso e tipo certi con la riga di nascita e scadenza esatta', () => {
  const r = td1({ tipo: 'C<', stato: 'ITA', cognome: 'PROVACCIA', nome: 'ERMENEGILDA', numero: 'CA12345XL', nascita: '800419', sesso: 'F', scadenza: '310419' });
  const consumata = [r[0].slice(0, 6) + '5' + r[0].slice(7), r[1], r[2]];      // la seconda lettera del numero letta «5»
  const m = L.leggiMrz(consumata, OGGI);
  assert.equal(m.campi.numeroDocumento, undefined, 'dalla sola MRZ niente numero');
  assert.deepEqual([m.controlli.numero, m.controlli.nascita, m.controlli.scadenza], [false, true, true]);
  assert.equal(m.campi.genere.affidabilita, L.SICURO, 'sesso tra nascita e scadenza, che tornano');
  assert.equal(m.verificaNumero('CA12345XL').conferme, 2, 'il numero vero fa tornare la cifra del numero e la complessiva');
  assert.equal(m.verificaNumero('CA12345XI'), null, 'una lettera diversa no');
  assert.equal(m.verificaNumero('CB99999XL'), null, 'troppo diverso dal numero della MRZ');
  const resp = Object.assign({ responsabile: true }, OPZ);
  const conFronte = righeFronte => L.combinaLetture([{ mrz: m, stampato: null }, { mrz: null, stampato: L.leggiTestoStampato(['REPUBBLICA ITALIANA', 'CARTA DI IDENTITA', ...righeFronte], OPZ) }], resp);
  const esatto = conFronte(['CA12345XL']);
  assert.deepEqual([esatto.campi.numeroDocumento.valore, esatto.campi.numeroDocumento.affidabilita], ['CA12345XL', L.SICURO], 'fronte esatto, confermato dalla MRZ');
  assert.deepEqual([esatto.campi.tipoDocumento.valore, esatto.campi.tipoDocumento.affidabilita], ["CARTA IDENTITA' ELETTRONICA", L.SICURO]);
  // fronte con l'ultima lettera letta «1»: delle letture possibili (XI, XL) vale quella confermata dalla MRZ
  const st = L.leggiTestoStampato(['CA12345X1'], OPZ);
  assert.equal(st.numero, undefined);
  assert.ok(st.numeriCie.includes('CA12345XI') && st.numeriCie.includes('CA12345XL'));
  const alternativa = conFronte(['CA12345X1']);
  assert.deepEqual([alternativa.campi.numeroDocumento.valore, alternativa.campi.numeroDocumento.affidabilita], ['CA12345XL', L.SICURO]);
  // senza la MRZ le letture alternative non si usano; un numero esatto del solo fronte resta da controllare
  const soloFronte = t => L.combinaLetture([{ mrz: null, stampato: L.leggiTestoStampato(['REPUBBLICA ITALIANA', 'CARTA DI IDENTITA', t], OPZ) }], resp).campi.numeroDocumento;
  assert.equal(soloFronte('CA12345X1'), undefined);
  assert.equal(soloFronte('CA12345XL').affidabilita, L.DA_VERIFICARE);
  // anche la cifra del numero illeggibile («E»): basta la complessiva, ma il numero della MRZ deve differire di un solo carattere
  const senzaCifra = [consumata[0].slice(0, 14) + 'E' + consumata[0].slice(15), consumata[1], consumata[2]];
  const m2 = L.leggiMrz(senzaCifra, OGGI);
  const v2 = m2.verificaNumero('CA12345XL');
  assert.deepEqual([v2.conferme, v2.cifraLetta, v2.distanza], [1, false, 1]);
  const con2 = L.combinaLetture([{ mrz: m2, stampato: null }, { mrz: null, stampato: L.leggiTestoStampato(['CA12345X1'], OPZ) }], resp);
  assert.deepEqual([con2.campi.numeroDocumento.valore, con2.campi.numeroDocumento.affidabilita], ['CA12345XL', L.SICURO]);
  // riga di nascita e scadenza letta male: sesso e tipo restano da controllare
  const rotta = [r[0], r[1].slice(0, 6) + (r[1][6] === '0' ? '1' : '0') + r[1].slice(7), r[2]];
  const m3 = L.leggiMrz(rotta, OGGI);
  assert.equal(m3.controlli.nascita, false);
  if (m3.campi.genere) assert.equal(m3.campi.genere.affidabilita, L.DA_VERIFICARE);
  const t3 = L.combinaLetture([{ mrz: m3, stampato: null }], resp).campi.tipoDocumento;
  assert.equal(t3.affidabilita, L.DA_VERIFICARE);
});

// 06/11/2026, foto del titolare: nel numero della CIE c'è una O lettera, che l'OCR della MRZ legge zero in tutte e tre le letture
// (nessuna casella incerta): la cifra di controllo non tornava e il numero restava vuoto.
test('numero della CIE nella MRZ con la O lettera letta zero: il formato della CIE impone la lettera; verde se tornano entrambe le cifre di controllo', () => {
  const conZero = stato => { const r = td1({ tipo: 'C<', stato, cognome: 'PROVACCIA', nome: 'ERMENEGILDA', numero: 'CA12345OF', nascita: '800419', sesso: 'F', scadenza: '310419' }); return [r[0].replace('CA12345OF', 'CA123450F'), r[1], r[2]]; };
  const zero = conZero('ITA'), f = L.fondiMrz([zero, zero, zero]);
  for (const m of [L.leggiMrz(zero, OGGI), L.leggiMrz(f.righe, OGGI, f)]) {
    assert.deepEqual([m.campi.numeroDocumento.valore, m.campi.numeroDocumento.affidabilita], ['CA12345OF', L.SICURO]);
    assert.ok(!m.avvisi.some(a => a.codice === 'numero_corretto'), 'imposta dal formato, non un\'ipotesi');
  }
  const c = L.combinaLetture([{ mrz: L.leggiMrz(f.righe, OGGI, f), stampato: null }], Object.assign({ responsabile: true }, OPZ));
  assert.deepEqual([c.campi.numeroDocumento.valore, c.campi.tipoDocumento.affidabilita, c.campi.genere.affidabilita], ['CA12345OF', L.SICURO, L.SICURO]);
  // il formato vale solo per la CIE italiana: un altro documento con le stesse letture e nessuna casella incerta resta senza numero
  const altro = conZero('FRA'), fa = L.fondiMrz([altro, altro, altro]);
  assert.equal(L.leggiMrz(fa.righe, OGGI, fa).campi.numeroDocumento, undefined);
});

// 06/11/2026, prova del titolare sul telefono: luogo di nascita vuoto (sul computer, con le stesse foto, si leggeva). La riga
// «COMUNE (PR) GG.MM.AAAA» si leggeva con poca fiducia e l'etichetta italiana no: una parentesi letta male bastava a perderla.
test('luogo di nascita: parentesi lette male o etichetta illeggibile; il risultato «incerto» lo deve confermare l\'elenco dei comuni', () => {
  const o = OPZ;
  // la forma esatta resta quella di prima
  assert.deepEqual(L.leggiLuogo('ROMA (RM) 19.04.1980', o), { stato: 'Italia', comune: 'ROMA', provincia: 'RM' });
  assert.deepEqual(L.leggiLuogo('BERLINO (GERMANIA)', o), { stato: 'Germania', comune: undefined, provincia: undefined });
  // parentesi lette male, o una sola, o nessuna con la data subito dopo: incerto
  for (const t of ['ROMA [RM] 19.04.1980', 'ROMA {RM) 19.04.1980', 'ROMA (RM| 19.04.1980', 'ROMA (RMJ 19.04.1980', 'ROMA RM 19.04.1980', 'ROMA RM) 19.04.1980'])
    assert.deepEqual(L.leggiLuogo(t, o), { stato: 'Italia', comune: 'ROMA', provincia: 'RM', incerto: true }, t);
  assert.equal(L.leggiLuogo('ROMA XX 19.04.1980', o), null, 'sigla che non è una provincia');
  assert.equal(L.leggiLuogo('EMISSIONE / ISSUING 19.04.2021', o), null);
  assert.equal(L.leggiLuogo('VIA ROMA 3 ROMA (RM)', o, { soloConData: true }), null, 'senza data (l\'indirizzo di residenza) no');
  assert.deepEqual(L.leggiLuogo('PLACE AND DATE OF BIRTH ROMA RM 19.04.1980', o), { stato: 'Italia', comune: 'ROMA', provincia: 'RM', incerto: true }, 'etichetta sulla stessa riga');
  // etichetta illeggibile: la riga del luogo e della data si riconosce da sola
  const fronte = ['REPUBBLICA ITALIANA', 'CARTA DI IDENTITA', 'COGNOME / SURNAME', 'PROVACCIA', 'NOME / NAME', 'ERMENEGILDA', 'LU0G0 E DAT4 D1 NASC1TA', 'ROMA [RM] 19.04.1980'];
  const st = L.leggiTestoStampato(fronte, o);
  assert.deepEqual(st.luogo, { stato: 'Italia', comune: 'ROMA', provincia: 'RM', incerto: true });
  const c = L.combinaLetture([{ mrz: L.leggiMrz(CIE_RETRO, OGGI), stampato: null }, { mrz: null, stampato: st }], Object.assign({ responsabile: true }, o));
  assert.deepEqual([c.campi.luogoNascita.valore, c.campi.comune.valore, c.campi.provincia.valore], ['Italia', 'ROMA', 'RM']);
  assert.ok(c.campi.comune.incerto && c.campi.provincia.incerto && c.campi.luogoNascita.incerto, 'incerto: lo conferma l\'elenco dei comuni nella pagina');
  assert.equal(L.combinaLetture([{ mrz: null, stampato: L.leggiTestoStampato(CIE_FRONTE, o) }], o).campi.comune.incerto, undefined, 'la forma esatta non è incerta');
});

// 06/11/2026, patente del titolare: sul computer cognome, nome, numero; data e luogo di nascita no; sul telefono quasi niente. L'OCR
// legge i numeri dei campi (stampati in blu) come pezzi a sé, male («Q» per «3.») o per niente.
test('patente: numeri dei campi letti a pezzi, male o per niente; numero dalla forma; tipo e luogo di rilascio certi', () => {
  const pz = (testo, x0, y0, x1, y1) => ({ testo, bbox: { x0, y0, x1, y1 } });
  const resp = Object.assign({ responsabile: true }, OPZ);
  const leggi = righe => { const st = L.leggiTestoStampato(righe, OPZ); return { st, c: L.combinaLetture([{ mrz: null, stampato: st }], resp) }; };
  const attesi = st => [st.cognome, st.nome, st.nascita, st.luogo && st.luogo.comune, st.luogo && st.luogo.provincia, st.numero];
  // 1) numeri dei campi letti come pezzi a sé, «3.» letto «Q», un riflesso letto sullo stemma a destra della riga del nome, numero
  //    senza «5.» (riconosciuto dalla forma)
  const aPezzi = leggi([pz('PATENTE DI GUIDA REPUBLICA ITALIANA', 70, 20, 870, 45), pz('1', 79, 129, 89, 155), pz('ROSSI', 154, 126, 300, 155),
    pz('2', 79, 183, 94, 209), pz('ADA', 155, 182, 240, 210), pz('dq ©', 744, 180, 830, 205), pz('Q', 78, 238, 94, 260), pz('10/11/90 ROMA (RM)', 155, 231, 520, 260),
    pz('01/02/2030', 157, 340, 369, 384), pz('RM1234567X', 157, 388, 363, 427)]);
  assert.deepEqual(attesi(aPezzi.st), ['ROSSI', 'ADA', '1990-11-10', 'ROMA', 'RM', 'RM1234567X']);
  assert.deepEqual([aPezzi.c.campi.tipoDocumento.valore, aPezzi.c.campi.tipoDocumento.affidabilita], ['PATENTE DI GUIDA', L.SICURO]);
  assert.deepEqual([aPezzi.c.campi.luogoRilascio.valore, aPezzi.c.campi.luogoRilascio.affidabilita], ['Italia', L.SICURO], '«REPUBLICA» con una B');
  assert.equal(aPezzi.c.campi.numeroDocumento.affidabilita, L.DA_VERIFICARE, 'il numero resta da controllare: niente lo conferma');
  // 2) numeri dei campi 1, 2 e 3 non letti: la riga 3 dal contenuto, cognome e nome sono le due righe di lettere sopra, nella stessa
  //    colonna; «REPUBBLICA ITALIANA» non letta, ma il campo 4c dice Motorizzazione civile
  const senzaNumeri = leggi([pz('PATENTE DI GUIDA REPOS', 80, 22, 690, 121), pz('ROSSI', 145, 115, 274, 140), pz('oT', 5, 119, 40, 133), pz('ADA', 145, 163, 230, 187),
    pz('10/11/90 ROMA (RM)', 145, 205, 486, 235), pz('01/02/2020 4c. MC-RM', 147, 248, 494, 280), pz('01/02/2030', 145, 298, 326, 334), pz('RM1234567X', 145, 327, 329, 372)]);
  assert.deepEqual(attesi(senzaNumeri.st), ['ROSSI', 'ADA', '1990-11-10', 'ROMA', 'RM', 'RM1234567X']);
  assert.equal(senzaNumeri.c.campi.luogoRilascio.valore, 'Italia');
  // il codice del retro (due lettere e sette cifre, senza la lettera finale) non è il numero della patente
  assert.equal(L.leggiTestoStampato(['PATENTE DI GUIDA', 'AA 1234567'], OPZ).numero, undefined);
  // senza l'intestazione della patente nessuna di queste regole
  assert.equal(L.leggiTestoStampato([pz('ROSSI', 145, 115, 274, 140), pz('ADA', 145, 163, 230, 187), pz('10/11/90 ROMA (RM)', 145, 205, 486, 235)], OPZ).cognome, undefined);
});

// 06/11/2026: il PDF della patente del titolare non si leggeva. Sulla scansione di un foglio A4 la carta è piccola: si leggono solo
// le zone dei documenti (immagine.js, zoneDocumento); il retro della patente si riconosce dalla legenda dei campi e non dà dati.
test('PDF: zone dei documenti su un foglio (carte chiare, MRZ compresa, in un angolo); nessuna zona su una foto o su una carta ritagliata', () => {
  const pagina = (w, h, fondo) => { const px = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < px.length; i += 4) { px[i] = fondo[0]; px[i + 1] = fondo[1]; px[i + 2] = fondo[2]; px[i + 3] = 255; } return { w, h, px }; };
  const rett = (p, x, y, w, h, col) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const k = (j * p.w + i) * 4; p.px[k] = col[0]; p.px[k + 1] = col[1]; p.px[k + 2] = col[2]; } };
  // una carta chiara (come la CIE: quasi bianca) con righe di testo e, sul retro, la MRZ in basso, staccata dal resto
  const carta = (p, x, y, mrz) => {
    rett(p, x, y, 290, 183, [238, 236, 241]);
    for (let r = 0; r < 5; r++) rett(p, x + 110, y + 30 + r * 18, 140, 6, [40, 40, 60]);
    rett(p, x + 15, y + 30, 80, 100, [170, 175, 185]);
    if (mrz) for (let r = 0; r < 3; r++) rett(p, x + 12, y + 140 + r * 12, 266, 5, [20, 20, 20]);
  };
  const dentro = (z, x, y, w, h) => z.x <= x && z.y <= y && z.x + z.w >= x + w && z.y + z.h >= y + h;
  // foglio bianco con fronte e retro: due zone, dall'alto in basso, ognuna con la sua carta intera (MRZ compresa)
  const a4 = pagina(707, 1000, [252, 252, 250]);
  carta(a4, 70, 70, false); carta(a4, 70, 320, true);
  const z = I.zoneDocumento(a4.px, a4.w, a4.h);
  assert.equal(z.length, 2);
  assert.ok(dentro(z[0], 70, 70, 290, 183) && dentro(z[1], 70, 320, 290, 183), JSON.stringify(z));
  assert.ok(z.every(q => q.w * q.h < 0.15 * a4.w * a4.h), 'solo le carte, non il foglio');
  // una carta sola, in un angolo del vetro dello scanner
  const angolo = pagina(707, 1000, [250, 250, 250]);
  carta(angolo, 4, 4, true);
  const za = I.zoneDocumento(angolo.px, angolo.w, angolo.h);
  assert.equal(za.length, 1);
  assert.ok(dentro(za[0], 4, 4, 290, 183));
  // foto che riempie la pagina (tavolo scuro): la pagina intera, come una foto
  const foto = pagina(1000, 700, [80, 70, 62]);
  carta(foto, 300, 200, true);
  assert.equal(I.zoneDocumento(foto.px, foto.w, foto.h), null);
  // carta chiara ritagliata (la pagina è la carta, con le sfumature della carta): nessuna zona, altrimenti taglierebbe le righe
  const ritaglio = pagina(1000, 631, [240, 238, 240]);
  for (let y = 0; y < 631; y++) for (let x = 0; x < 1000; x++) { const k = (y * 1000 + x) * 4, s = Math.round(12 * Math.sin(x / 90) * Math.cos(y / 70)); ritaglio.px[k] = 240 + s; ritaglio.px[k + 1] = 236 - s; ritaglio.px[k + 2] = 240; }
  rett(ritaglio, 60, 120, 260, 330, [170, 175, 185]);
  for (let r = 0; r < 6; r++) rett(ritaglio, 380, 130 + r * 55, 420, 22, [30, 30, 45]);
  assert.equal(I.zoneDocumento(ritaglio.px, ritaglio.w, ritaglio.h), null);
  // contenuto che copre quasi tutta la pagina; solo granelli di polvere: la pagina intera
  const piena = pagina(707, 1000, [252, 252, 252]);
  rett(piena, 20, 20, 660, 950, [200, 180, 190]);
  assert.equal(I.zoneDocumento(piena.px, piena.w, piena.h), null);
  const polvere = pagina(707, 1000, [252, 252, 252]);
  for (let i = 0; i < 40; i++) rett(polvere, (i * 97) % 690, (i * 211) % 980, 3, 3, [60, 60, 60]);
  assert.equal(I.zoneDocumento(polvere.px, polvere.w, polvere.h), null);
});

// 06/11/2026, il PDF della patente del titolare (fronte e retro ritagliati e schiariti dall'iPhone): la zona letta cominciava appena sotto
// «PATENTE DI GUIDA» e i numeri dei campi (in blu) si leggevano male o per niente. Le stesse righe, con le stesse posizioni, e dati di fantasia
test('patente senza l\'intestazione letta: riconosciuta dai segni dei campi del fronte; tipo certo con tre segni su quattro', () => {
  const pz = (testo, x0, y0, x1, y1) => ({ testo, bbox: { x0, y0, x1, y1 } });
  const resp = Object.assign({ responsabile: true }, OPZ);
  const letta = [pz('Ao', 148, 0, 169, 6), pz('» ae', 343, 0, 367, 15), pz('ROSSI', 153, 51, 299, 77), pz('ADA', 153, 108, 297, 135), pz('Z', 77, 118, 92, 133),
    pz('10/11/90 ROMA (RM)', 153, 160, 543, 192), pz('01/02/2020 4c,', 155, 210, 411, 244), pz('MC-RM', 447, 215, 552, 241), pz('4a', 77, 219, 111, 244),
    pz('01/02/2030', 154, 270, 356, 302), pz('4b', 77, 274, 112, 299), pz('RM1234567X', 154, 327, 351, 353), pz('5', 78, 329, 93, 354)];
  const st = L.leggiTestoStampato(letta, OPZ);
  assert.deepEqual([st.cognome, st.nome, st.nascita, st.luogo && st.luogo.comune, st.luogo && st.luogo.provincia, st.numero], ['ROSSI', 'ADA', '1990-11-10', 'ROMA', 'RM', 'RM1234567X']);
  assert.deepEqual([st.indizi.patente, st.indizi.intestazionePatente, st.indizi.segniPatente], [true, false, 4]);
  const c = L.combinaLetture([{ mrz: null, stampato: st }], resp);
  assert.deepEqual([c.campi.tipoDocumento.valore, c.campi.tipoDocumento.affidabilita], ['PATENTE DI GUIDA', L.SICURO], 'quattro segni: tipo certo');
  assert.deepEqual([c.campi.luogoRilascio.valore, c.campi.luogoRilascio.affidabilita], ['Italia', L.SICURO], 'l\'ufficio del campo 4c');
  // due segni (la riga 3 e il numero nella forma della patente): è una patente, ma il tipo resta da controllare
  const due = L.leggiTestoStampato(letta.filter(p => !/^(4a|4b|MC-RM|01\/02\/2020 4c,)$/.test(p.testo)), OPZ);
  assert.deepEqual([due.cognome, due.nome, due.numero, due.indizi.segniPatente], ['ROSSI', 'ADA', 'RM1234567X', 2]);
  const c2 = L.combinaLetture([{ mrz: null, stampato: due }], resp);
  assert.equal(c2.campi.tipoDocumento.affidabilita, L.DA_VERIFICARE);
  assert.equal(c2.campi.tipoDocumento.suggerimento || c2.campi.tipoDocumento.valore, 'PATENTE DI GUIDA');
  // un segno solo non basta (la prova di prima: «senza l'intestazione della patente nessuna di queste regole»); la CIE non ha segni
  assert.equal(L.leggiTestoStampato([pz('ROSSI', 145, 115, 274, 140), pz('ADA', 145, 163, 230, 187), pz('10/11/90 ROMA (RM)', 145, 205, 486, 235)], OPZ).cognome, undefined);
  assert.ok(!L.leggiTestoStampato(CIE_FRONTE, OPZ).indizi.patente, 'CIE');
});

test('retro della patente: riconosciuto dalla legenda dei campi, anche letta male; nessun dato dalla legenda; il fronte sulla stessa lettura resta', () => {
  const legenda = ['+ 1. Cognoma 2. Nome 3, Data e luogo di nascita 4a. Data del rilascio', '4b. Data di scadonza 4c. Ritasciata da 5, Numero della patente',
    '10. Valida dal 11. Valida fino al 12. Godici', 'AM A1 A2 A B1 B C1 C D1 D BE C1E CE D1E DE'];
  const retro = L.leggiTestoStampato(legenda, OPZ);
  assert.equal(retro.indizi.retroPatente, true);
  assert.deepEqual(['cognome', 'nome', 'nascita', 'luogo', 'numero'].filter(k => retro[k]), [], 'dalla legenda nessun dato');
  assert.equal(retro.credibile, false);
  // fronte e retro nella stessa lettura (una zona con le due facce): i campi del fronte restano
  const fronte = ['PATENTE DI GUIDA', 'REPUBBLICA ITALIANA', '1. PROVACCIA', '2. BERTOLDO', '3. 05/03/75 MILANO (MI)', '4a. 12/06/2018 4c. MIT-UCO', '4b. 05/03/2028', '5. U1A23B456C'];
  const insieme = L.leggiTestoStampato(fronte.concat(legenda), OPZ);
  assert.deepEqual([insieme.cognome, insieme.nome, insieme.nascita, insieme.numero], ['PROVACCIA', 'BERTOLDO', '1975-03-05', 'U1A23B456C']);
  // altri documenti: non sono il retro della patente
  assert.equal(L.leggiTestoStampato(CIE_FRONTE, OPZ).indizi.retroPatente, false, 'CIE: «LUOGO E DATA DI NASCITA», «SCADENZA»');
  assert.equal(L.leggiTestoStampato(['AUFENTHALTSTITEL', 'VALIDO FINO AL 01.01.2030', 'RILASCIATO DA QUESTURA'], OPZ).indizi.retroPatente, false, 'due voci su cinque');
  assert.equal(L.leggiTestoStampato(fronte, OPZ).indizi.retroPatente, false, 'il fronte della patente');
});

test('elenco dei comuni: comuni di oggi, vecchi nomi e soppressi; province del modulo (con SU); licenza e generatore', () => {
  const voci = RIGHE_COMUNI.map(r => r.split(';'));
  const oggi = voci.filter(v => v.length === 2), vecchi = voci.filter(v => v[2] && v[2][0] === '='), soppressi = voci.filter(v => v[2] === '-');
  assert.equal(oggi.length, 7902, 'comuni di oggi');
  assert.equal(oggi.length + vecchi.length + soppressi.length, voci.length);
  assert.ok(vecchi.length > 2000 && soppressi.length > 2000);
  assert.ok(voci.every(v => /^[A-Z][A-Z0-9 '\-.\/()]*$/.test(v[0]) && /^[A-Z]{2}$/.test(v[1])), 'nomi in maiuscolo e sigle di provincia');
  assert.equal(new Set(voci.map(v => v[0] + ';' + v[1])).size, voci.length, 'un solo comune per nome e provincia');
  const nomiOggi = new Set(oggi.map(v => v[0]));
  assert.ok(vecchi.every(v => nomiOggi.has(v[2].slice(1))), 'ogni vecchio nome rimanda a un comune di oggi');
  for (const [nome, prov] of [['ROMA', 'RM'], ['GUBBIO', 'PG'], ["REGGIO NELL'EMILIA", 'RE'], ['MILANO', 'MI'], ['CARBONIA', 'SU']]) assert.ok(RIGHE_COMUNI.includes(nome + ';' + prov), nome);
  // ogni provincia di un comune di oggi è nell'elenco delle province del modulo (che ora ha anche SU, Sud Sardegna)
  assert.ok(PROVINCE.includes('SU'));
  assert.deepEqual([...new Set(oggi.map(v => v[1]))].filter(p => !PROVINCE.includes(p)), []);
  assert.match(read('public/elenchi/LICENZA-codice-fiscale-it.txt'), /^MIT License/);
  assert.match(read('public/elenchi/comuni.js'), /Fonte: archivio dei comuni del pacchetto npm codice-fiscale-it 1\.0\.1 \(licenza MIT/);
  assert.match(read('public/elenchi/genera-comuni.cjs'), /writeFileSync\(path\.join\(__dirname, 'comuni\.js'\)/);
});

test('campo comune: si scrive o si sceglie, ma vale solo un comune dell\'elenco; vecchi nomi, omonimi, lettere sbagliate dall\'OCR', async () => {
  const E = ElencoComuniDiProva();
  assert.equal(await E.carica(), true);
  assert.deepEqual(JSON.parse(JSON.stringify(E.cerca('Gubbio'))).nome, 'GUBBIO');
  assert.equal(E.cerca('gubbio').prov, 'PG', 'maiuscole o minuscole');
  assert.equal(E.cerca('Agliè').nome, "AGLIE'", 'accento scritto o con l\'apostrofo');
  assert.deepEqual([E.cerca('Abano Bagni').nome, E.cerca('Abano Bagni').prov], ['ABANO TERME', 'PD'], 'vecchio nome → nome di oggi');
  assert.ok(E.cerca('Castro').ambiguo, 'Castro: due comuni (BG e LE)');
  assert.equal(E.cerca('Castro', 'LE').prov, 'LE', 'con la provincia si sceglie');
  assert.equal(E.cerca('Pippolandia'), null, 'un comune inventato non c\'è');
  assert.deepEqual(Array.from(E.trova('gubb'), v => v.nome), ['GUBBIO']);
  assert.equal(E.trova('san gio', 'NA')[0].nome, 'SAN GIORGIO A CREMANO', 'prima i comuni della provincia scelta');
  const ocr = E.simile('GUBBLO', 'PG');
  assert.deepEqual([ocr.nome, ocr.approssimato], ['GUBBIO', true], 'una lettera sbagliata dall\'OCR, nella provincia letta');
  assert.equal(E.simile('GUBBLO', 'RM'), null, 'non in un\'altra provincia');
  assert.equal(E.simile('XYZWQ', 'VE'), null);
});

test('fotocamera: zoom chiesto dentro i limiti del browser, zona dello scatto vero, nitidezza dei fotogrammi', () => {
  const ctx = { navigator: { userAgent: '' }, document: {}, addEventListener() {}, Math, isFinite };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('public/fotocamera.js'), ctx, { filename: 'fotocamera.js' });
  const F = ctx.FotocameraDocumento;
  // zoom 2x se il browser lo offre; mai fuori dai limiti (Safari 17.4 poteva bloccarsi), sul passo dichiarato
  assert.equal(F._zoom(undefined), null, 'nessuno zoom offerto');
  assert.equal(F._zoom({ min: 1, max: 8, step: 0.1 }), 2);
  assert.equal(F._zoom({ min: 0.5, max: 15, step: 0.5 }), 2, 'iPhone con il grandangolo: 1 = fotocamera principale');
  assert.equal(F._zoom({ min: 1, max: 1.8, step: 0.1 }), 1.8, 'al massimo il massimo dichiarato');
  assert.equal(F._zoom({ min: 1, max: 1.2, step: 0.1 }), null, 'meno di 1,5x: niente');
  assert.equal(F._zoom({ min: 100, max: 400, step: 1 }), null, 'zoom in un\'altra scala: niente');
  const z = F._zoom({ min: 1, max: 10, step: 0.3 });
  assert.ok(Math.abs(z - 1.9) < 1e-9, 'sul passo: ' + z);
  // scatto vero 3024x4032 e video 1080x1920 (stesso campo sul lato lungo): la zona del riquadro, più il margine, nella foto
  const reg = { x: 90, y: 620, w: 900, h: 580 };
  const m = F._mappa(reg, 1080, 1920, 3024, 4032);
  assert.ok(Math.abs(m.scala - 2.1) < 1e-9);
  const centro = [m.x + m.w / 2, m.y + m.h / 2], atteso = [(reg.x + reg.w / 2 - 540) * 2.1 + 1512, (reg.y + reg.h / 2 - 960) * 2.1 + 2016];
  assert.ok(Math.abs(centro[0] - atteso[0]) < 1e-6 && Math.abs(centro[1] - atteso[1]) < 1e-6, 'stesso centro');
  assert.ok(m.w > reg.w * 2.1 && m.h > reg.h * 2.1, 'con il margine');
  const bordo = F._mappa({ x: 0, y: 0, w: 1080, h: 1920 }, 1080, 1920, 3024, 4032);
  assert.ok(bordo.x >= 0 && bordo.y >= 0 && bordo.x + bordo.w <= 3024 && bordo.y + bordo.h <= 4032, 'dentro la foto');
  // nitidezza: un fotogramma nitido vale più dello stesso sfocato; uno uniforme vale zero
  const fotogramma = (w, h, valore) => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = valore(x, y), i = (y * w + x) * 4; data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255; } return { data, width: w, height: h }; };
  const nitido = fotogramma(64, 40, (x, y) => ((x >> 2) + (y >> 2)) % 2 ? 230 : 20);
  const sfocato = fotogramma(64, 40, (x, y) => 125 + 105 * Math.sin(x * Math.PI / 4) * Math.sin(y * Math.PI / 4) * 0.4);
  assert.ok(F._nitidezza(nitido) > 4 * F._nitidezza(sfocato));
  assert.equal(F._nitidezza(fotogramma(20, 20, () => 128)), 0);
});

test('fotocamera con il riquadro e campi con elenco: nessuna archiviazione, nessuna rete (solo l\'elenco dei comuni dal sito), nessuna console', () => {
  const senzaCommenti = s => s.replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/\s.*$/gm, '');
  for (const f of ['fotocamera.js', 'campi-elenco.js']) {
    const src = senzaCommenti(read('public/' + f));
    for (const [nome, re] of [['fetch', /\bfetch\s*\(/], ['XMLHttpRequest', /XMLHttpRequest/], ['sendBeacon', /sendBeacon/], ['WebSocket', /WebSocket/],
      ['localStorage', /localStorage/], ['sessionStorage', /sessionStorage/], ['indexedDB', /indexedDB/], ['caches', /\bcaches\./], ['cookie', /document\.cookie/],
      ['console', /\bconsole\./], ['eval', /\beval\s*\(|new Function\s*\(/], ['URL esterni', /https?:\/\//], ['indirizzi blob', /createObjectURL/]]) assert.ok(!re.test(src), f + ': ' + nome);
  }
  const foto = senzaCommenti(read('public/fotocamera.js'));
  assert.match(foto, /getTracks\(\)\.forEach\(tr => tr\.stop\(\)\)/, 'la fotocamera si spegne alla chiusura');
  assert.match(foto, /window\.addEventListener\('pagehide', \(\) => chiudi\(\{ cronologia: false \}\)\)/, 'si chiude anche uscendo dalla pagina, senza toccare la cronologia');
  assert.match(foto, /window\.addEventListener\('popstate', /, '«indietro» chiude la fotocamera (prova nel browser: «telefono Android»)');
  assert.match(senzaCommenti(read('public/campi-elenco.js')), /s\.src = 'elenchi\/comuni\.js';/, 'l\'elenco dei comuni dallo stesso sito');
  // nella pagina i due file vengono dopo checkin.js (la copia pubblicata, con l'elenco dei comuni, la prova pubblicazione.test.mjs)
  const html = read('public/index.html');
  assert.ok(html.indexOf('src="checkin.js"') > 0 && html.indexOf('src="checkin.js"') < html.indexOf('src="campi-elenco.js"') && html.indexOf('src="campi-elenco.js"') < html.indexOf('src="fotocamera.js"'));
  // generaStepOspiti chiama i campi con elenco e la scansione (che si apre da sola, senza scelta) dopo aver creato il passo
  assert.match(SRC_CHECKIN, /if \(typeof window\.potenziaCampiElenco === 'function'\) window\.potenziaCampiElenco\(stepDiv\);\n    if \(i === 1\) aggiornaObbligoRetro\(1\);\n    if \(scansioneDisponibile\(\)\) avviaScansione\(i\);/);
});

test('flag della scansione: «attiva» nel codice pubblicato (decisione del titolare); «prova» solo con #scansione=prova; «spenta» vince sempre', () => {
  // valore deciso dal titolare: 05/11/2026 'prova' sul branch delle prove (gli ospiti non vedevano nulla senza #scansione=prova);
  // 07/11/2026 'attiva', dopo le sue prove («a me funziona… se non manca nulla procedi»). Cambiarlo va dichiarato nel messaggio di
  // commit; per lo spegnimento d'emergenza basta 'spenta' (docs/scansione-documenti.md).
  assert.match(SRC_CHECKIN, /\nconst SCANSIONE_DOCUMENTI = 'attiva';/, 'valore del flag diverso da quello deciso dal titolare');
  // la diagnosi per le prove sul telefono (con «diagnosi» nell'indirizzo) è tolta prima della pubblicazione (07/11/2026)
  assert.ok(!/diagnosi/i.test(SRC_CHECKIN + read('public/scansione/scansione-documento.js') + read('public/checkin.css')), 'diagnosi tolta');
  const FLAG = /const SCANSIONE_DOCUMENTI = '[a-z]+';/;
  const con = (valore, hash) => passiOspiti(ROOT, 2, { hash, sorgente: SRC_CHECKIN.replace(FLAG, "const SCANSIONE_DOCUMENTI = '" + valore + "';") });
  // 06/11/2026: niente scelta «a mano / scansione», il pannello è sempre aperto in cima al passo. 25/12/2026: per il responsabile contiene già
  // il riquadro del documento (prima ce lo portava il codice della scansione, appena arrivava, e il riquadro saltava); per gli altri nasce
  // nascosto e compare quando c'è qualcosa da mostrare
  const PANNELLO_1 = /<div class="scan-doc" id="scan-doc-1">\n        <div class="scan-pannello scan-responsabile" id="scan-pannello-1">\n        (<div class="document-section scan-documento-in-alto"[\s\S]*?\n          <\/div>\n        <\/div>\n      )(?:<p class="scan-lato-stato" data-stato-lato="[12]" data-prefisso="guest\.lato(?:Fronte|Retro)">&nbsp;<\/p>\n        ){2}<\/div>\n      <\/div>\n      /;
  const PANNELLO_N = /<div class="scan-doc" id="scan-doc-\d+" hidden>\n        <div class="scan-pannello" id="scan-pannello-\d+"><\/div>\n      <\/div>\n      /;
  const ha = passi => passi.every((p, i) => (i ? PANNELLO_N : PANNELLO_1).test(p.html) && p.html.includes('scan-pannello-' + (i + 1) + '"') && !p.html.includes('sceltaCompilazione('));
  // nel contesto di prova WebAssembly e Worker non ci sono (come in un browser molto vecchio): la scelta non compare
  assert.ok(!con('attiva', '').some(p => p.html.includes('scan-doc')), 'senza WebAssembly e Worker si compila solo a mano');
  const conMotore = (valore, hash) => {
    const src = SRC_CHECKIN.replace(FLAG, "const SCANSIONE_DOCUMENTI = '" + valore + "';")
      .replace('function scansioneDisponibile() {', 'globalThis.WebAssembly = {}; globalThis.Worker = function () {}; globalThis.HTMLScriptElement = function () {}; HTMLScriptElement.prototype.noModule = false;\nfunction scansioneDisponibile() {');
    return passiOspiti(ROOT, 2, { hash, sorgente: src });
  };
  assert.ok(ha(conMotore('attiva', '')));
  assert.ok(!conMotore('prova', '').some(p => p.html.includes('scan-doc')), '«prova» senza il frammento: nulla');
  assert.ok(ha(conMotore('prova', '#scansione=prova')));
  assert.ok(ha(conMotore('prova', '#k=BK1&lang=it&scansione=prova')), 'anche insieme al link dell\'area clienti');
  assert.ok(!conMotore('spenta', '#scansione=prova').some(p => p.html.includes('scan-doc')), '«spenta» vince sempre');
  // con la scansione accesa, togliendo il blocco e rimettendo il riquadro del documento in fondo ai campi, il markup è quello di prima
  const passi = conMotore('attiva', '');
  passi.forEach((p, i) => {
    let html = p.html;
    if (i === 0) {
      const riquadro = PANNELLO_1.exec(html)[1].replace(' scan-documento-in-alto', '');
      html = html.replace(PANNELLO_1, '');
      const fine = html.lastIndexOf('\n      </div>\n      \n      <div class="button-group">');
      html = html.slice(0, fine) + riquadro + html.slice(fine);
    } else html = html.replace(PANNELLO_N, '');
    assert.equal(sha(SENZA_SU(html)), ATTUALI.casi['2-it'][i].sha256, 'passo ' + p.id + ': il resto del markup non cambia');
  });
});

test('codice della scansione: nessuna rete, nessuna archiviazione, nessuna console; Tesseract solo con i file del sito', () => {
  const moduli = ['scansione/scansione-documento.js', 'scansione/lettura-documento.js', 'scansione/immagine.js'].map(f => [f, read('public/' + f)]);     // (decodifica-heic.js tolto il 06/11/2026)
  // via i commenti di riga; i brevi commenti /* … */ restano (non c'è nulla di vietato) e «image/*» nei campi file non è un commento
  const senzaCommenti = s => s.replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/\s.*$/gm, '');
  for (const [f, src] of moduli) {
    const s = senzaCommenti(src);
    for (const [nome, re] of [['fetch', /\bfetch\s*\(/], ['XMLHttpRequest', /XMLHttpRequest/], ['sendBeacon', /sendBeacon/], ['WebSocket', /WebSocket/], ['EventSource', /EventSource/],
      ['localStorage', /localStorage/], ['sessionStorage', /sessionStorage/], ['indexedDB', /indexedDB/], ['caches', /\bcaches\./], ['serviceWorker', /serviceWorker/],
      ['cookie', /document\.cookie/], ['console', /\bconsole\./], ['eval', /\beval\s*\(|new Function\s*\(/], ['URL esterni', /https?:\/\//]]) assert.ok(!re.test(s), f + ': ' + nome);
    const creati = (s.match(/createObjectURL\(/g) || []).length, revocati = (s.match(/revokeObjectURL\(/g) || []).length;
    assert.ok(creati <= revocati, f + ': ogni indirizzo blob va revocato');
  }
  const ui = senzaCommenti(read('public/scansione/scansione-documento.js'));
  for (const opzione of [/workerPath: new URL\('tesseract\/worker\.min\.js', VENDOR\)/, /corePath: new URL\(supportaSimd\(\) \? 'tesseract-core\/tesseract-core-simd-lstm\.wasm\.js' : 'tesseract-core\/tesseract-core-lstm\.wasm\.js', VENDOR\)/,
    /langPath: new URL\('tessdata', VENDOR\)/, /cacheMethod: 'none'/, /workerBlobURL: false/]) assert.match(ui, opzione);
  assert.match(ui, /const VENDOR = new URL\('\.\/vendor\/', import\.meta\.url\);/, 'librerie dalla cartella del sito');
  assert.match(ui, /input\.value = '';/, 'il campo file degli altri ospiti si svuota subito');
  assert.match(ui, /w\.terminate\(\)/, 'i worker si chiudono');
  // il percorso del responsabile non viene toccato: nessuna scrittura nei campi file del documento né chiamate alle sue funzioni
  assert.ok(!/ospite1_documento_|handleFileUpload|raccogliDatiPrenotazione|comprimiImmagine/.test(ui), 'la scansione non tocca il caricamento del documento del responsabile');
  assert.ok(!/\.files\s*=/.test(ui), 'nessun file assegnato a un campo');
  // checkin.js carica la scansione solo su richiesta dell'ospite, dalla stessa cartella
  assert.match(SRC_CHECKIN, /import\('\.\/scansione\/scansione-documento\.js'\)/);
  assert.ok(!/<script[^>]+scansione/.test(read('public/index.html')), 'index.html non carica la scansione');
});

// 06/11/2026, richiesta del titolare: si caricano solo foto JPG e PNG e PDF, e i PDF si leggono (PDF.js, ospitato nel sito)
test('formati consentiti: solo JPG, PNG e PDF nei campi file e nei controlli; i PDF si leggono con PDF.js dal sito', () => {
  const ui = read('public/scansione/scansione-documento.js');
  assert.ok(SRC_CHECKIN.includes(ACCEPT_NUOVO) && !SRC_CHECKIN.includes('accept="image/*'), 'campo file del responsabile');
  assert.match(SRC_CHECKIN, /const allowedTypes = \['image\/jpeg', 'image\/png', 'application\/pdf'\];/, 'controllo del tipo del responsabile');
  assert.ok(ui.includes('class="scan-input" ' + ACCEPT_NUOVO), 'campo file degli altri ospiti');
  assert.match(ui, /if \(tipo !== 'jpeg' && tipo !== 'png'\) throw errore\('formato'\);/, 'foto: solo JPG e PNG, riconosciute dai primi byte del file');
  // PDF.js dalla cartella del sito; nessun percorso di caratteri, CMap o profili colore (niente da altri domini); documento chiuso dopo
  assert.match(ui, /import\(new URL\('pdfjs\/pdf\.min\.mjs', VENDOR\)\.href\)/);
  assert.match(ui, /GlobalWorkerOptions\.workerSrc = new URL\('pdfjs\/pdf\.worker\.min\.mjs', VENDOR\)\.href/);
  assert.match(ui, /wasmUrl: new URL\('pdfjs\/wasm\/', VENDOR\)\.href/);
  assert.ok(!/cMapUrl|standardFontDataUrl|iccUrl/.test(ui), 'nessun percorso di caratteri, CMap o profili');
  assert.match(ui, /await compito\.destroy\(\)/, 'documento e worker di PDF.js chiusi dopo la lettura');
  assert.ok(!fs.existsSync(path.join(ROOT, 'public', 'scansione', 'decodifica-heic.js')), 'niente più HEIC');
  // i messaggi dicono i formati giusti, in tutte le lingue
  const ctx = { window: {}, document: { querySelectorAll: () => [], documentElement: {}, addEventListener() {} }, console };
  vm.createContext(ctx);
  vm.runInContext(read('public/i18n.js') + '\n;this.__UI = I18N_UI;', ctx);
  for (const l of ['it', 'en', 'de']) for (const k of ['notif.formatoNonSupportato', 'scan.formato', 'scan.lato.formato']) {
    const testo = ctx.__UI[l][k];
    assert.ok(/JPG/.test(testo) && /PNG/.test(testo) && /PDF/.test(testo) && !/WebP|HEIC/.test(testo), l + ' ' + k + ': ' + testo);
  }
  for (const l of ['it', 'en', 'de']) assert.equal(ctx.__UI[l]['scan.heic'], undefined, l + ': scan.heic tolto');
});

// 06/11/2026, richiesta del titolare: una piccola ✕ in alto a destra dei file caricati, per toglierli se sono sbagliati
test('✕ dei riquadri: una per lato, si vede solo con un file, nome tradotto; toglie il file con le funzioni di sempre (anche con la scansione spenta)', () => {
  const nomi = { it: 'Togli il file', en: 'Remove file', de: 'Datei entfernen' };
  for (const lingua of ['it', 'en', 'de']) {
    const [passo] = passiOspiti(ROOT, 1, { lingua });
    const x = passo.html.match(/<button type="button" class="upload-side-togli" onclick="togliFileDocumento\(1, '(?:fronte|retro)', event\)">.*?<\/button>/g) || [];
    assert.equal(x.length, 2, lingua + ': una ✕ per lato');
    for (const b of x) {
      assert.ok(b.includes('<span class="testo-nascosto" data-i18n="guest.togliFile">' + nomi[lingua] + '</span>'), lingua + ': nome del pulsante per i lettori di schermo');
      assert.ok(b.includes('<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">'), lingua + ': la ✕ disegnata, nascosta ai lettori di schermo');
    }
  }
  // nascosta di regola; si vede con la classe «completo» del riquadro, che aggiornaLabelUpload (invariata) mette solo con un file
  const css = read('public/checkin.css');
  assert.match(css, /\n\.upload-side-togli,\n\.scan-lato-togli \{[^}]*\n  display: none;/);
  assert.match(css, /\n\.upload-side\.completo \.upload-side-togli,\n\.scan-lato-togli:not\(\[hidden\]\) \{\n  display: inline-flex;\n\}/);
  assert.match(corpoFunzione(SRC_CHECKIN, 'aggiornaLabelUpload'), /riquadro\?\.classList\.add\('completo'\);[\s\S]*riquadro\?\.classList\.remove\('completo'\);/);
  // togliFileDocumento: segna la scelta (uno scatto ancora in arrivo per quel lato si scarta: 25/12/2026), svuota il campo file, poi
  // etichetta e contatore come dopo un caricamento; da tastiera il fuoco al campo file
  const chiamate = [];
  const campo = { value: 'C:\\fakepath\\documento.jpg', focus() { chiamate.push('fuoco'); } };
  const ctx = {
    window: {}, inputDocumento: (n, l) => { chiamate.push('campo ' + n + ' ' + l); return campo; },
    nuovaScelta: (n, l) => chiamate.push('scelta ' + n + ' ' + l),
    aggiornaLabelUpload: (n, l) => chiamate.push('etichetta ' + n + ' ' + l + ' [' + campo.value + ']'),
    aggiornaStatoDocumenti: n => chiamate.push('contatore ' + n)
  };
  vm.createContext(ctx);
  vm.runInContext(corpoFunzione(SRC_CHECKIN, 'togliFileDocumento'), ctx);
  ctx.window.togliFileDocumento(1, 'retro', { detail: 1 });
  assert.deepEqual(chiamate, ['campo 1 retro', 'scelta 1 retro', 'etichetta 1 retro []', 'contatore 1']);
  chiamate.length = 0; campo.value = 'C:\\fakepath\\altro.pdf';
  ctx.window.togliFileDocumento(1, 'fronte', { detail: 0 });
  assert.deepEqual(chiamate, ['campo 1 fronte', 'scelta 1 fronte', 'etichetta 1 fronte []', 'contatore 1', 'fuoco']);
  // altri ospiti (pannello della scansione): una ✕ per lato, nascosta finché il lato non ha una foto
  const ui = read('public/scansione/scansione-documento.js');
  assert.ok(ui.includes('<button type="button" class="scan-lato-togli" data-lato="${k}" hidden>${ICONA_TOGLI}<span class="testo-nascosto" data-i18n="scan.togliFoto">'));
  assert.match(ui, /togli\.hidden = !chiave \|\| chiave === 'scan\.fotocameraNonDisponibile';/);
});

test('testi della scansione presenti in italiano, inglese e tedesco', () => {
  const ctx = { window: {}, document: { querySelectorAll: () => [], documentElement: {}, addEventListener() {} }, console };
  vm.createContext(ctx);
  vm.runInContext(read('public/i18n.js') + '\n;this.__UI = I18N_UI;', ctx);
  const chiavi = new Set();
  for (const f of ['scansione/scansione-documento.js', 'checkin.js']) for (const m of read('public/' + f).matchAll(/['"`](scan\.[A-Za-z0-9_.]+)['"`]/g)) chiavi.add(m[1]);
  for (const m of read('public/scansione/lettura-documento.js').matchAll(/avviso\('([a-z_]+)'/g)) chiavi.add('scan.avviso.' + m[1]);
  for (const c of ['numero_corretto', 'nome_troncato', 'cittadinanza_non_in_elenco', 'emittente_non_in_elenco', 'stesso_ospite', 'timeout_parziale']) chiavi.add('scan.avviso.' + c);
  for (const c of ['pdf', 'formato', 'timeout', 'offline', 'errore']) chiavi.add('scan.lato.' + c);
  chiavi.delete('scan.lato'); chiavi.delete('scan.avviso.');
  for (const l of ['it', 'en', 'de']) for (const k of chiavi) if (!k.endsWith('.')) assert.ok(typeof ctx.__UI[l][k] === 'string' && ctx.__UI[l][k].length > 1, l + ': ' + k);
  assert.ok(chiavi.size >= 50, 'chiavi trovate: ' + chiavi.size);     // 52 fino al 06/11/2026, tolte le due delle foto HEIC
});
