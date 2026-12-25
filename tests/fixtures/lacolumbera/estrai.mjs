// tests/fixtures/lacolumbera/estrai.mjs — i pezzi di La Columbera con cui il check-in deve restare d'accordo, copiati qui.
//
// Dal dicembre 2026 il repository LaColumbera è privato: le prove su GitHub non possono più scaricarlo, e una chiave nel codice non ci
// deve stare. Qui c'è SOLO quello che le prove confrontano, senza modifiche, con il commit da cui viene:
//   alloggiati-originale.txt  api/_alloggiati.js intero (il tracciato): le prove lo eseguono accanto al porting del check-in
//   estratti.json             i pezzi degli altri file: funzioni copiate nel porting, regole e colori delle email, link di Google Maps,
//                             titolo dell'informativa
//
// Se uno di questi pezzi cambia in LaColumbera, si aggiorna la copia e si riporta la stessa modifica nel check-in:
//   LACOLUMBERA_DIR=/percorso/di/LaColumbera node tests/fixtures/lacolumbera/estrai.mjs
// Con LACOLUMBERA_DIR impostata le prove controllano da sole che la copia sia ancora uguale all'originale.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const QUI = path.dirname(fileURLToPath(import.meta.url));

// Di ogni file: l'inizio di ogni pezzo e il testo che lo chiude (compreso). «\n» = una riga sola.
const PEZZI = {
  'api/_alloggiati_ws.js': ['function parseCsv', 'function buildTable', 'function search', 'async function tabella', 'async function generateToken', 'async function call'].map(p => [p, '\n}\n']),
  'api/_avail.js': [['const validDate = ', '\n};\n']].concat(['const TZ = ', 'const RE_ISO = ', 'const isIso = ', 'const mkFmt = ', 'const FMT_ROME = ', 'const wallParts = ', 'const romeDate = ', 'const todayRome = '].map(p => [p, '\n'])),
  'api/_mail.js': [['const GMAIL_CSS=', '\n'], ["oro:'", "'"], ["wine2:'", "'"]],
  'js/area.js': [["MAPS='", "'"], ["MAPS_PARCHEGGIO='", "'"]],
  'privacy.html': [['<title>', '</title>']]
};

export function estrai(base) {
  const leggi = f => fs.readFileSync(path.join(base, f), 'utf8');
  const file = {};
  for (const [f, pezzi] of Object.entries(PEZZI)) {
    const testo = leggi(f);
    file[f] = pezzi.map(([inizio, fine]) => {
      const i = testo.indexOf(inizio), j = i < 0 ? -1 : testo.indexOf(fine, i + inizio.length);
      if (j < 0) throw new Error(f + ': «' + inizio + '» non c\'è più');
      return testo.slice(i, j + fine.length);
    });
  }
  return { alloggiati: leggi('api/_alloggiati.js'), file };
}

const estratti = JSON.parse(fs.existsSync(path.join(QUI, 'estratti.json')) ? fs.readFileSync(path.join(QUI, 'estratti.json'), 'utf8') : '{}');
export const COPIA = { commit: estratti.commit, file: estratti.file, get alloggiati() { return fs.readFileSync(path.join(QUI, 'alloggiati-originale.txt'), 'utf8'); } };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const base = process.env.LACOLUMBERA_DIR;
  if (!base) { console.error('Serve LACOLUMBERA_DIR=/percorso/di/LaColumbera'); process.exit(1); }
  const nuovo = estrai(base), commit = execFileSync('git', ['-C', base, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  fs.writeFileSync(path.join(QUI, 'alloggiati-originale.txt'), nuovo.alloggiati);
  fs.writeFileSync(path.join(QUI, 'estratti.json'), JSON.stringify({ repository: 'SpaceEstate/LaColumbera', commit, file: nuovo.file }, null, 1) + '\n');
  console.log('Copia aggiornata da LaColumbera ' + commit.slice(0, 7));
}
