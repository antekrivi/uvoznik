/* Pokretanje: node test/run.js */
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const vm = require('vm');

const ctx = { console, URL, Date, Math, JSON };
ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['lib/xlsx.full.min.js', 'src/tarife.js', 'src/calc.js', 'src/match.js', 'src/extract.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
}
const { UvoznikCalc: C, UvoznikMatch: M, UvoznikExtract: X, UvoznikTarife: T, XLSX } = ctx;

let prolaz = 0;
function test(ime, fn) {
  try { fn(); prolaz++; console.log('✓', ime); }
  catch (e) { console.error('✗', ime, '\n ', e.message); process.exitCode = 1; }
}

const BASE = 'https://carina.gov.hr/trosarinsko-postupanje/x/prodajne-cijene-od-01-07-2013/4841';

test('linkovi + marka', () => {
  const html = `<ul><li><a href="/trosarinsko-postupanje/x/prodajne-cijene-od-01-07-2013/bmw/4850">BMW</a></li>
    <li><a href="/trosarinsko-postupanje/x/prodajne-cijene-od-01-07-2013/mercedes-benz/4870">MERCEDES-BENZ</a></li>
    <li><a href="/trosarinsko-postupanje/x/prodajne-cijene-od-01-07-2013/vw/4900"><span>Volkswagen</span></a></li>
    <li><a href="/trosarinsko-postupanje/x/prodajne-cijene-od-01-07-2013/skoda/4901">&Scaron;koda</a></li></ul>`;
  const l = M.linkovi(html, BASE);
  assert.strictEqual(l.length, 4);
  assert.ok(M.nadjiMarku(l, 'Mercedes-Benz', BASE).href.endsWith('/4870'));
  assert.ok(M.nadjiMarku(l, 'VW', BASE).href.endsWith('/4900'));
  assert.ok(M.nadjiMarku(l, 'Škoda', BASE).href.endsWith('/4901'));
  assert.ok(M.nadjiMarku(l, 'bmw', BASE).href.endsWith('/4850'));
  assert.strictEqual(M.nadjiMarku(l, 'Opel', BASE), null);
});

test('najnovija mapa', () => {
  const stranica = 'https://carina.gov.hr/a/prodajne-cijene-od-01-07-2013/bmw/4850';
  const html = `<a href="/a/prodajne-cijene-od-01-07-2013/bmw/cijene-od-01-03-2025/9001">Cijene od 01.03.2025.</a>
    <a href="/a/prodajne-cijene-od-01-07-2013/bmw/cijene-od-01-10-2025/9100">Cijene od 01.10.2025.</a>
    <a href="/a/prodajne-cijene-od-01-07-2013/bmw/cijene-od-15-12-2024/8800">Cijene od 15.12.2024.</a>
    <a href="/a/drugo/123">Drugo</a><a href="/UserDocsImages/x.pdf">pdf</a>`;
  const p = M.najnovijiPrvo(M.podmape(M.linkovi(html, stranica), stranica));
  assert.strictEqual(p.length, 3);
  assert.ok(p[0].href.endsWith('/9100'));
});

test('datum ključ', () => {
  assert.strictEqual(M.datumKljuc('od 1.7.2013'), 20130701);
  assert.strictEqual(M.datumKljuc('BMW_2025-10-01.xlsx'), 20251001);
  assert.strictEqual(M.datumKljuc('cijene listopad 2025'), 20251001);
});

function excel(rows) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'List1');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  const wb2 = XLSX.read(new Uint8Array(buf), { type: 'array' });
  return XLSX.utils.sheet_to_json(wb2.Sheets.List1, { header: 1, raw: true, defval: null });
}

const ROWS = excel([
  ['Prodajne cijene vozila marke Volkswagen od 01.10.2025.'],
  [],
  ['Marka', 'Model', 'Tip / varijanta', 'Vrsta goriva', 'Snaga (kW)', 'Obujam (cm3)', 'Emisija CO2 (g/km)', 'Prodajna cijena (EUR)'],
  ['VOLKSWAGEN', 'GOLF', 'Golf Life 1.5 TSI', 'benzin', 85, 1498, 131, 29850.5],
  ['VOLKSWAGEN', 'GOLF', 'Golf Style 1.5 eTSI DSG', 'benzin', 110, 1498, 128, 34990],
  ['VOLKSWAGEN', 'GOLF', 'Golf Life 2.0 TDI', 'dizel', 85, 1968, 118, 32100],
  ['VOLKSWAGEN', 'PASSAT', 'Passat Variant Business 2.0 TDI DSG', 'dizel', 110, 1968, 139, '45.200,00'],
  ['VOLKSWAGEN', 'POLO', 'Polo Life 1.0 TSI', 'benzin', 70, 999, 120, 21490],
]);

test('parsiranje Excela', () => {
  const z = M.parsirajList(ROWS, { datoteka: 'vw.xlsx', url: 'u', list: 'List1' });
  assert.strictEqual(z.length, 5);
  assert.strictEqual(z[0].co2, 131);
  assert.strictEqual(z[0].kw, 85);
  assert.strictEqual(z[0].cijenaNovo, 29850.5);
  assert.strictEqual(z[3].cijenaNovo, 45200);
  assert.ok(z[1].naziv.includes('Golf Style 1.5 eTSI'));
});

test('traženje modela', () => {
  const z = M.parsirajList(ROWS, {});
  const k = M.najboljiModeli(z, { marka: 'Volkswagen', model: 'Golf', naslov: 'Volkswagen Golf VIII 1.5 eTSI DSG Style', kw: 110, gorivo: 'Benzin' });
  assert.ok(k[0].naziv.includes('Golf Style 1.5 eTSI'), k[0].naziv);
  const k2 = M.najboljiModeli(z, { marka: 'VW', model: 'Golf', naslov: 'VW Golf 2.0 TDI Life', kw: 85, gorivo: 'Diesel' });
  assert.ok(k2[0].naziv.includes('2.0 TDI'), k2[0].naziv);
  const k3 = M.najboljiModeli(z, { marka: 'VW', model: 'Passat', naslov: 'Volkswagen Passat Variant 2.0 TDI', kw: 110, gorivo: 'Diesel' });
  assert.ok(k3[0].naziv.includes('Passat'));
});

test('izvlačenje iz teksta oglasa (mobile.de DE)', () => {
  const t = `Volkswagen Golf VIII 1.5 eTSI DSG Style
€ 23.990
MwSt. ausweisbar
Kilometerstand
45.300 km
Erstzulassung
03/2022
Leistung
110 kW (150 PS)
Kraftstoffart
Benzin
CO₂-Emissionen (komb.)
128 g/km
Hubraum
1.498 cm³`.split('\n');
  const r = X.izTeksta(t);
  assert.strictEqual(r.km, 45300);
  assert.deepStrictEqual({ ...r.prvaReg }, { mjesec: 3, godina: 2022 });
  assert.strictEqual(r.kw, 110);
  assert.strictEqual(r.gorivo, 'Benzin');
  assert.strictEqual(r.co2, 128);
  assert.strictEqual(r.ccm, 1498);
  assert.strictEqual(r.pdvIskaziv, true);
  assert.strictEqual(X.cijenaIzTeksta(t.join(' ')), 23990);
});

test('izvlačenje iz teksta (EN, inline)', () => {
  const r = X.izTeksta(['First registration: 11/2019', 'Mileage: 120,000 km', 'Power: 140 kW (190 hp)', 'Fuel: Diesel', 'CO2 emissions: 142 g/km (comb.)']);
  assert.strictEqual(r.km, 120000);
  assert.strictEqual(r.kw, 140);
  assert.strictEqual(r.co2, 142);
  assert.strictEqual(r.prvaReg.godina, 2019);
});

test('kartica s popisa', () => {
  const r = X.izvuciKarticu('BMW 320d Touring M Sport\n€ 27.500\nEZ 05/2020 • 98.000 km • 140 kW (190 PS) • Diesel');
  assert.strictEqual(r.marka, 'BMW');
  assert.strictEqual(r.model, '320d');
  assert.strictEqual(r.kw, 140);
  assert.strictEqual(r.km, 98000);
  assert.strictEqual(r.cijena, 27500);
  assert.strictEqual(r.prvaReg.godina, 2020);
});

test('PPMV novo – komponente', () => {
  const t = T.DEFAULT_TARIFE;
  assert.strictEqual(C.ppmvNovo(20000, 0, 'benzin', t).cijenaDio, 0);
  const p = C.ppmvNovo(30000, 131, 'benzin', t);
  assert.ok(Math.abs(p.cijenaDio - (30000 - 26544.56) * 0.03) < 0.01);
  assert.ok(Math.abs(p.co2Dio - (25 * 5 + 11 * 15)) < 0.01);
  assert.strictEqual(C.ppmvNovo(60000, 0, 'Elektro', t).ukupno, 0);
});

test('postotak rabljenog', () => {
  const tp = T.DEFAULT_TARIFE.postotakRabljeno;
  assert.strictEqual(C.interpoliraj(0, tp), 96);
  assert.strictEqual(C.interpoliraj(24, tp), 65);
  assert.strictEqual(C.interpoliraj(60, tp), 41.56);
  assert.strictEqual(C.interpoliraj(500, tp), 10.32);
});

test('ukupni izračun', () => {
  const r = C.izracunaj(
    { cijena: 23990, pdvIskaziv: true, prvaReg: { mjesec: 3, godina: 2022 }, km: 45300, kw: 110, gorivo: 'Benzin', co2: 128 },
    { cijenaNovo: 34990, co2: 128 },
    T.DEFAULT_TARIFE, T.DEFAULT_POSTAVKE, new Date(2026, 11, 11));
  assert.strictEqual(r.mjeseci, 57);
  assert.strictEqual(r.novoVozilo, false);
  assert.strictEqual(r.stavke[0].iznos, 23990);
  assert.ok(r.ppmv.iznos > 0 && r.ppmv.iznos < r.ppmv.osnova.ukupno);
  assert.ok(r.ukupno > 23990 + 400 + 150);
  const imena = r.stavke.map(s => s.naziv).join('|');
  assert.ok(/registracija/.test(imena) && /AO/.test(imena));
});

test('novo vozilo s iskazivim PDV-om → PDV u RH', () => {
  const r = C.izracunaj({ cijena: 47600, pdvIskaziv: true, prvaReg: { mjesec: 10, godina: 2026 }, km: 1500, kw: 150 },
    { cijenaNovo: 50000, co2: 150 }, T.DEFAULT_TARIFE, T.DEFAULT_POSTAVKE, new Date(2026, 11, 11));
  assert.strictEqual(r.novoVozilo, true);
  assert.ok(Math.abs(r.stavke[0].iznos - 40000) < 0.01);
  assert.ok(Math.abs(r.stavke[1].iznos - 10000) < 0.01);
});

console.log(`\n${prolaz} testova prošlo`);
