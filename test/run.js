/* Pokretanje: node test/run.js */
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const vm = require('vm');

const ctx = { console, URL, Date, Math, JSON, Uint8Array };
ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['lib/xlsx.full.min.js', 'src/tarife.js', 'src/calc.js', 'src/match.js', 'src/carina.js', 'src/extract.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
}
const { UvoznikCalc: C, UvoznikMatch: M, UvoznikExtract: X, UvoznikTarife: T, UvoznikCarina: K, XLSX } = ctx;

let prolaz = 0;
function test(ime, fn) {
  try { fn(); prolaz++; console.log('✓', ime); }
  catch (e) { console.error('✗', ime, '\n ', e.message); process.exitCode = 1; }
}

const BASE = 'https://carina.gov.hr/trosarinsko-postupanje/x/prodajne-cijene-od-01-07-2013/4841';

// Isječak stvarne strukture početne stranice (prosinac 2026.)
const POCETNA_HTML = `<div class="page_content"><ul>
  <li><a href='/dodatne/prodajne-cijene-od-01-07-2013/aixam/4968'>AIXAM</a></li>
  <li><a href='/audi-porsche-seat-skoda-volkswagen-cupra/4842'>AUDI, PORSCHE, SEAT, ŠKODA, VOLKSWAGEN, CUPRA</a></li>
  <li><a href='/dodatne/prodajne-cijene-od-01-07-2013/bmw-mini/8721'>BMW, MINI</a></li>
  <li><a href='/dodatne/prodajne-cijene-od-01-07-2013/citroen-ds/4857'>CITROËN, DS</a></li>
  <li><a href='/dodatne/prodajne-cijene-od-01-07-2013/mercedes-benz-smart/4884'>MERCEDES-BENZ, SMART</a></li>
  <li><a href='/dodatne/prodajne-cijene-od-01-07-2013/lynk-co/14247'>LYNK&CO</a></li>
</ul></div><div class="article_right"><a href="/x/1">VW novosti</a></div>`;

test('linkovi + marka (grupe marki)', () => {
  const l = M.linkovi(M.sadrzaj(POCETNA_HTML), BASE);
  assert.strictEqual(l.length, 6);
  assert.ok(M.nadjiMarku(l, 'Volkswagen', BASE).href.endsWith('/4842'));
  assert.ok(M.nadjiMarku(l, 'VW', BASE).href.endsWith('/4842'));
  assert.ok(M.nadjiMarku(l, 'Škoda', BASE).href.endsWith('/4842'));
  assert.ok(M.nadjiMarku(l, 'Mercedes-Benz', BASE).href.endsWith('/4884'));
  assert.ok(M.nadjiMarku(l, 'Mercedes', BASE).href.endsWith('/4884'));
  assert.ok(M.nadjiMarku(l, 'MINI', BASE).href.endsWith('/8721'));
  assert.ok(M.nadjiMarku(l, 'Citroën', BASE).href.endsWith('/4857'));
  assert.strictEqual(M.nadjiMarku(l, 'Opel', BASE), null);
});

test('mape po godinama + paginacija + datoteke', () => {
  const marka = 'https://carina.gov.hr/audi-porsche-seat-skoda-volkswagen-cupra/4842';
  const g = M.godisnjeMape(M.linkovi(`<div class="page_content">
    <a href='/p/audi-porsche-seat-skoda-volkswagen-cupra/2025-15741/15741'>2025.</a>
    <a href='/p/audi-porsche-seat-skoda-volkswagen-cupra/2026-18211/18211'>2026.</a></div>`, marka));
  assert.deepStrictEqual(Object.keys(g).sort(), ['2025', '2026']);
  const stranica = g[2026];
  const l = M.linkovi(`<div class="page_content">
    <a href="/UserDocsImages//dokumenti/Cjenici//AUDI,CUPRA,SEAT,ŠKODA,VW 31.08.2026..xlsx">Cjenik - 31.08.2026.</a>
    <a href="/UserDocsImages//dokumenti/Cjenici//Porsche 09.09.2026..xlsx">Cjenik PORSCHE - 09.09.2026.</a>
    <a href="/UserDocsImages//dokumenti/Cjenici//AUDI,CUPRA,SEAT,ŠKODA,VW 30.11.2026..xlsx">Cjenik - 30.11.2026.</a>
    <a href="javascript:;">&laquo; Prethodna</a><a href="/2026-18211/18211?trazi=1&=&amp;page=1">1</a></div>`, stranica);
  assert.strictEqual(M.stranicePaginacije(l).length, 1);
  const dat = l.filter(x => M.jeExcel(x.href)).map(x => ({ href: x.href, tekst: x.tekst, datum: M.datumLinka(x) }));
  const sve = ['Audi', 'Porsche', 'Seat', 'Škoda', 'Volkswagen', 'Cupra'];
  const vw = M.datotekeZaMarku(dat, 'Volkswagen', sve);
  assert.strictEqual(vw.length, 2);
  assert.strictEqual(Math.max(...vw.map(d => d.datum)), 20261130);
  const p = M.datotekeZaMarku(dat, 'Porsche', sve);
  assert.strictEqual(p.length, 1);
});

test('datum linka: tekst ima prednost pred godinom iz naziva datoteke', () => {
  assert.strictEqual(M.datumLinka({ tekst: 'Cjenik - 02.01.2020.', href: 'https://x/BMW%202020%200102.xlsx' }), 20200102);
  assert.strictEqual(M.datumLinka({ tekst: 'Cjenik', href: 'https://x/Mercedes%2007.12.2026..xlsx' }), 20261207);
  assert.strictEqual(M.datumKljuc('od 1.7.2013'), 20130701);
  assert.strictEqual(M.datumKljuc('BMW_2025-10-01.xlsx'), 20251001);
});

test('cjenici gospodarskih vozila se preskaču', () => {
  const d = [{ href: 'https://x/M-B%202022%201609.xlsx', tekst: 'Cjenik - 16.09.2022.' },
    { href: 'https://x/MB%20gospodarska%202022.xlsx', tekst: 'Cjenik gospodarskih vozila - 26.04.2022.' }];
  assert.strictEqual(M.datotekeZaMarku(d, 'Mercedes-Benz', ['Mercedes-Benz', 'Smart']).length, 1);
});

function excel(rows) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'List1');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  const wb2 = XLSX.read(new Uint8Array(buf), { type: 'array' });
  return XLSX.utils.sheet_to_json(wb2.Sheets.List1, { header: 1, raw: true, defval: null });
}

// Stvarni format (AUDI,CUPRA,SEAT,ŠKODA,VW 30.11.2026.xlsx, list "VOLKSWAGEN, VW"), skraćeno
const VW_ZAG = ['MARKA', 'TRGOVAČKI NAZIV', 'RAZINA OPREME', 'VRSTA MJENJAČA', 'PRIJENOS', 'VRATA', 'GORIVO', 'OBUJAM  (ccm)', 'SNAGA  (kW)', 'PRODAJNA CIJENA (kn)', 'PRODAJNA CIJENA (EUR)', 'VRIJEDI OD', 'CO2 (g/km)', 'KOMPLETNO IME', 'MODEL', 'TIP', 'VARIJANTA', 'VERZIJA', 'MODEL KOD', 'PAKET KOD', 'BOJA', 'MY - MODEL YEAR', 'BROJ SJEDALA', 'EURO NORMA', 'MOTOR '];
const VW_ROWS = excel([
  VW_ZAG,
  ['VOLKSWAGEN, VW', 'GOLF', 'Highline', 'Automatski', 'DSG 7 st. pr.', 5, 'B', 1498, 110, 175000, null, 43374, 119, 'GOLF 1.5 TSI EVO DSG Highline / Benzin / 1,5l /110 kW/150 KS / 5-Vrata', 'X', 'CD', null, null, null, null, null, 2019, 5, 'EURO 6', 'Benzin / 1,5l /110 kW/150 KS'],
  ['VOLKSWAGEN, VW', 'GOLF', 'Style', 'Automatski', 'DSG 7 st. pr.', 5, 'MH', 1498, 110, null, 32290.02, 44620, 129, 'GOLF 1.5 eTSI DSG Style / Benzin/Hybrid / 1,5l /110 kW/150 KS / 5-Vrata', 'X', 'CD', null, null, null, null, null, 2022, 5, 'EURO 6', ''],
  ['VOLKSWAGEN, VW', 'GOLF', 'Style', 'Automatski', 'DSG 7 st. pr.', 5, 'MH', 1498, 110, null, 35990.5, 46356, 128, 'GOLF 1.5 eTSI DSG Style / Benzin/Hybrid / 1,5l /110 kW/150 KS / 5-Vrata', 'X', 'CD', null, null, null, null, null, 2027, 5, 'Euro 7', ''],
  ['VOLKSWAGEN, VW', 'GOLF', 'Style', 'Automatski', 'DSG 7 st. pr.', 5, 'MH', 1498, 110, null, 32536.23, 44620, 132, 'GOLF VARIANT 1.5 eTSI DSG Style / Benzin/Hybrid / 1,5l /110 kW/150 KS / 5-Vrata', 'X', 'CD', null, null, null, null, null, 2022, 5, 'EURO 6', ''],
  ['VOLKSWAGEN, VW', 'GOLF', 'Life', 'Rucni', 'Man. 6', 5, 'D', 1968, 85, null, 31000, 44620, 118, 'GOLF 2.0 TDI Life / Diesel / 2l /85 kW/115 KS / 5-Vrata', 'X', 'CD', null, null, null, null, null, 2022, 5, 'EURO 6', ''],
  ['VOLKSWAGEN, VW', 'PASSAT', 'Business', 'Automatski', 'DSG', 5, 'D', 1968, 110, null, 45200, 44620, 139, 'PASSAT Variant Business 2.0 TDI DSG / Diesel / 2l /110 kW/150 KS / 5-Vrata', 'X', 'CD', null, null, null, null, null, 2022, 5, 'EURO 6', ''],
  [null, null, null, null, ' - POMOĆNI KRITERIJI ', null, null, null, null, null, null, null, null, null]
]);

test('parsiranje Excela – standardni format carine (kn/EUR, VRIJEDI OD)', () => {
  const z = M.parsirajList(VW_ROWS, { datoteka: 'vw.xlsx', url: 'u', list: 'VOLKSWAGEN, VW', marka: 'Volkswagen' });
  assert.strictEqual(z.length, 6);
  assert.strictEqual(z[0].cijenaNovo, Math.round(175000 / 7.5345 * 100) / 100);
  assert.strictEqual(z[0].vrijediOd, 20181001);
  assert.strictEqual(z[1].co2, 129);
  assert.strictEqual(z[1].kw, 110);
  assert.strictEqual(z[1].gorivo, 'Benzin/Hybrid');
  assert.strictEqual(z[1].naziv, 'GOLF Style');
  assert.ok(z[1].puni.startsWith('GOLF 1.5 eTSI'));
});

test('traženje modela + cijena važeća na dan prve registracije', () => {
  const z = M.parsirajList(VW_ROWS, { marka: 'Volkswagen' });
  const oglas = { marka: 'Volkswagen', model: 'Golf', naslov: 'Volkswagen Golf VIII 1.5 eTSI DSG Style', kw: 110, gorivo: 'Benzin', prvaReg: { mjesec: 3, godina: 2022 } };
  const k = M.najboljiModeli(z, oglas);
  assert.ok(/^GOLF 1.5 eTSI DSG Style/.test(k[0].puni), k[0].puni);   // ne Variant
  assert.strictEqual(k[0].cijenaNovo, 32290.02);                       // cijena iz 2022., ne 2026.
  const k2 = M.najboljiModeli(z, Object.assign({}, oglas, { prvaReg: null }));
  assert.strictEqual(k2[0].cijenaNovo, 35990.5);                       // bez datuma → najnovija
  const k3 = M.najboljiModeli(z, { marka: 'VW', model: 'Passat', naslov: 'Volkswagen Passat Variant 2.0 TDI', kw: 110, gorivo: 'Diesel' });
  assert.ok(k3[0].puni.startsWith('PASSAT'));
  const k4 = M.najboljiModeli(z, { marka: 'VW', model: 'Golf', naslov: 'VW Golf Variant 1.5 eTSI Style', kw: 110, gorivo: 'Benzin' });
  assert.ok(k4[0].puni.startsWith('GOLF VARIANT'), k4[0].puni);
});

test('parsiranje Excela – Toyota (snaga u tekstu, kune bez oznake)', () => {
  const rows = excel([
    ['NAPOMENA: CO2 EMISIJE MOGU ODSTUPATI +/- 5 GRAMA'],
    ['MODEL', 'MOTOR (SNAGA)', 'KAROSERIJA', 'MJENJAČ', 'OPREMA', 'GORIVO', 'CO2', 'BOJA', 'PREPORUČENA', 'KATASHIKI', 'SFX'],
    ['MY21 COROLLA TS', '1,8 HIBRID (72 kW)', 'KARAVAN', 'E-CVT', 'LUNA', 'BENZIN EURO 6', 103, 'SOLID', 202314, 'X', 'Y']
  ]);
  const z = M.parsirajList(rows, { list: 'CARINA', datum: 20210813 });
  assert.strictEqual(z.length, 1);
  assert.strictEqual(z[0].kw, 72);
  assert.strictEqual(z[0].cijenaNovo, Math.round(202314 / 7.5345 * 100) / 100);
  assert.strictEqual(z[0].vrijediOd, 20210813);
  const k = M.najboljiModeli(z, { marka: 'Toyota', model: 'Corolla', naslov: 'Toyota Corolla Touring Sports 1.8 Hybrid', kw: 90, gorivo: 'Hybrid' });
  assert.strictEqual(k.length, 1);
});

test('parsiranje Excela – Renault (list po modelu, spojene ćelije, "bez PPMV-a")', () => {
  const rows = excel([
    ['cjenik vozila', null, null, null, null, null, null, null, '01/01/2024'],
    [],
    ['razina opreme', 'motor', 'kod verzije', 'gorivo', 'CO2 (g/km)', 'kW (KS)', 'preporučena cijena s PDV-om'],
    [],
    ['evolution', 'TCe 90', 'BLWM6H6', 'Benzin', 118, '67 (90)', 18061.31],
    [null, 'TCe 100 LPG', 'BLWMTH6', 'Benzin + LPG', 109, '74 (100)', 18600]
  ]);
  const z = M.parsirajList(rows, { list: 'CLIO-faza2', datum: 20240201 });
  assert.strictEqual(z.length, 2);
  assert.strictEqual(z[1].naziv, 'CLIO-faza2 TCe 100 LPG evolution');
  assert.strictEqual(z[0].kw, 67);
  assert.strictEqual(z[0].cijenaNovo, 18061.31);
  const z2 = M.parsirajList(excel([
    ['MARKA', 'TRGOVAČKI NAZIV', 'RAZINA OPREME', 'GORIVO', 'SNAGA (kW)', 'PRODAJNA CIJENA s PDV-om bez PPMV-a (€)', 'VRIJEDI OD', 'CO2 (g/km)', 'KOMPLETNO IME'],
    ['DACIA', 'BIGSTER', 'Essential', 'Benzin', 103, 23935.49, 46327, 122, 'DACIA BIGSTER Essential mild hybrid 140'],
    ['RENAULT', 'CLIO', 'evolution', 'Benzin', 67, 19000, 46327, 118, 'RENAULT CLIO evolution TCe 90']
  ]), { list: 'podaci', marka: 'Renault' });
  assert.strictEqual(z2.length, 1);
  assert.strictEqual(z2[0].cijenaNovo, 19000);
  assert.strictEqual(z2[0].ppmvNovo, null);
});

test('Peugeot: zaglavlje "C02" (nula umjesto O)', () => {
  const z = M.parsirajList(excel([
    ['MARKA', 'TRGOVAČKI NAZIV', 'RAZINA OPREME', 'GORIVO', 'SNAGA  (kW)', 'PRODAJNA CIJENA (EUR)', 'VRIJEDI OD', 'C02 g/km (WLTP)', 'KOMPLETNO IME'],
    ['Peugeot', '308 SW', 'ALLURE', 'benzin', 96, 28985, 44866, 127, '308 SW ALLURE PureTech 130']
  ]), {});
  assert.strictEqual(z[0].co2, 127);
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

test('PPMV novo – tablice očitane iz službenog kalkulatora (2026.)', () => {
  const t = T.DEFAULT_TARIFE;
  const r2 = x => Math.round(x * 100) / 100;
  assert.strictEqual(C.ppmvNovo(26544.56, 0, 'benzin', t).cijenaDio, 0);
  assert.strictEqual(r2(C.ppmvNovo(27000, 0, 'benzin', t).cijenaDio), 411.83);
  assert.strictEqual(r2(C.ppmvNovo(57141, 0, 'benzin', t).cijenaDio), 2436.55);   // službeno: 2.436,55
  assert.strictEqual(r2(C.ppmvNovo(150000, 0, 'benzin', t).cijenaDio), 17602.98);
  assert.strictEqual(r2(C.ppmvNovo(20000, 94, 'benzin', t).co2Dio), 0);
  assert.strictEqual(r2(C.ppmvNovo(20000, 140, 'benzin', t).co2Dio), 461.12);
  assert.strictEqual(r2(C.ppmvNovo(20000, 250, 'benzin', t).co2Dio), 11984.42);
  assert.strictEqual(r2(C.ppmvNovo(20000, 150, 'Diesel', t).co2Dio), 1043.23);
  assert.strictEqual(r2(C.ppmvNovo(20000, 220, 'dizel', t).co2Dio), 11319.38);
  assert.strictEqual(C.ppmvNovo(60000, 0, 'Elektro', t).ukupno, 0);
});

test('postotak rabljenog (Tablica 1, stepenasto)', () => {
  const tp = T.DEFAULT_TARIFE.postotakRabljeno;
  assert.strictEqual(C.stepenasto(0, tp), 96);
  assert.strictEqual(C.stepenasto(12, tp), 76.04);
  assert.strictEqual(C.stepenasto(57, tp), 41.56);   // službeno za 3/2022: 41,56 – 43,16 ovisno o danu
  assert.strictEqual(C.stepenasto(110, tp), 24.46);  // službeno (Audi A5, 10/2017): 24,46 %
  assert.strictEqual(C.stepenasto(500, tp), 12.72);
});

test('parsiranje odgovora službenog kalkulatora', () => {
  const html = `<div class="page_content"> <p>Upisana prodajna cijena: 57.141,00 EUR</p><p>Upisan datum prve registracije: 15.10.2017.</p>
    <p>Vrijednosna komponenta na dan prve registracije: <b>3.114,84 EUR</b></p><p>Ekološka komponenta na dan prve registracije: 2.186,20 EUR</p>
    <p>Iznos posebnog poreza na dan prve registracije: 5.301,04 EUR</p><p>Postotak deprecijacije prema Tablici 1 Pravilnika: 24,46 %</p>
    <p>Vrijednosna komponenta: 761,89 EUR</p><p>S obzirom da se ...</p><p>Ekološka komponenta: 534,74 EUR</p>
    <p>Iznos posebnog poreza (vrijednosna komponenta + ekološka komponenta): 1.296,63 EUR (9.769,49 kn)</p></div><form id="formaizracun">`;
  const r = K.parsirajKalkulator(html);
  assert.strictEqual(r.iznos, 1296.63);
  assert.strictEqual(r.osnova, 5301.04);
  assert.strictEqual(r.postotak, 24.46);
  assert.strictEqual(r.vrijednosnaNovo, 3114.84);
  const novo = K.parsirajKalkulator('<div class="page_content">Vrijednosna komponenta: 2.436,55 EUR Ekološka komponenta: 535,44 EUR Iznos posebnog poreza (vrijednosna komponenta + ekološka komponenta): 2.971,99 EUR</div>');
  assert.strictEqual(novo.iznos, 2971.99);
  assert.strictEqual(K.parsirajKalkulator('<div class="page_content">Vozila s prosječnom emisijom CO2 0 g/km nisu predmet oporezivanja.</div>').iznos, 0);
  assert.ok(K.parsirajKalkulator('<div class="page_content">nešto drugo</div>').greska);
  assert.strictEqual(K.sifraGoriva('Diesel'), 2);
  assert.strictEqual(K.sifraGoriva('Benzin/Hybrid'), 1);
  assert.strictEqual(K.sifraGoriva('Autogas (LPG)'), 4);
});

test('izračun koristi službeni PPMV kad je dostupan', () => {
  const r = C.izracunaj({ cijena: 19789, prvaReg: { mjesec: 10, godina: 2017 }, km: 120000, kw: 185, gorivo: 'Benzin' },
    { cijenaNovo: 57141, co2: 144, gorivo: 'Benzin' }, T.DEFAULT_TARIFE, T.DEFAULT_POSTAVKE, new Date(2026, 11, 11),
    { iznos: 1296.63, osnova: 5301.04, postotak: 24.46, vrijednosnaNovo: 3114.84, ekoloskaNovo: 2186.2 });
  const p = r.stavke.find(s => s.naziv === 'PPMV');
  assert.strictEqual(p.iznos, 1296.63);
  assert.ok(/službeni/.test(p.info));
  const bez = C.izracunaj({ cijena: 19789, prvaReg: { mjesec: 10, godina: 2017 }, kw: 185 },
    { cijenaNovo: 57141, co2: 144, gorivo: 'Benzin', vrijediOd: 20170731 }, T.DEFAULT_TARIFE, T.DEFAULT_POSTAVKE, new Date(2026, 11, 11), { greska: 'timeout' });
  assert.ok(bez.stavke.some(s => s.naziv === 'PPMV (procjena)'));
  assert.ok(bez.upozorenja.some(u => /nije odgovorio/.test(u)));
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
