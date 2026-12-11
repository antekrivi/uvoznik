/*
 * Uvoznik – dohvat cjenika s carina.gov.hr.
 *
 * Struktura stranica (prosinac 2026.):
 *   početna  → linkovi na marke ili grupe marki ("AUDI, PORSCHE, SEAT, ŠKODA, VOLKSWAGEN, CUPRA")
 *   marka    → mape po godinama ("2013." … "2026.")
 *   godina   → popis Excel datoteka "Cjenik - dd.mm.gggg.", s paginacijom (?page=2)
 *
 * Neovisno o pregledniku: sve mrežne i spremišne operacije dolaze kroz `env`
 * ({ dohvatiTekst(url), dohvatiBinarno(url), XLSX, spremiste:{get,set} }), pa se isto može testirati u Node.js.
 */
(function (root) {
  const M = root.UvoznikMatch;
  const POCETNA = 'https://carina.gov.hr/trosarinsko-postupanje/dodatne-informacije-o-trosarinama-i-posebnim-porezima/posebni-porez-na-motorna-vozila-3650/informativni-kalkulator-za-izracun-ppmv-a/prodajne-cijene-od-01-07-2013/4841';
  const MAX_STRANICA = 10;

  async function linkoviStranice(env, url) {
    const html = await env.dohvatiTekst(url);
    return M.linkovi(M.sadrzaj(html), url);
  }

  /** Indeks marke: grupa, popis marki u grupi, mape po godinama. */
  async function indeksMarke(env, marka) {
    const pocetna = await linkoviStranice(env, POCETNA);
    const link = M.nadjiMarku(pocetna, marka, POCETNA);
    if (!link) throw new Error(`Marka "${marka}" nije pronađena na stranici Carinske uprave.`);
    const sveMarke = [];
    for (const l of pocetna) for (const d of l.tekst.split(/\s*,\s*/)) if (d && d.length < 30) sveMarke.push(d);
    const linkovi = await linkoviStranice(env, link.href);
    let godine = M.godisnjeMape(linkovi);
    if (!Object.keys(godine).length) {
      // bez mapa po godinama: koristi samu stranicu marke
      godine = { 9999: link.href };
    }
    return { grupa: link.tekst, url: link.href, godine, sveMarke };
  }

  /** Sve Excel datoteke u mapi jedne godine (prati paginaciju). */
  async function datotekeGodine(env, url) {
    const posjeceno = new Set([url]);
    const red = [url];
    const datoteke = [];
    const vidjeno = new Set();
    while (red.length && posjeceno.size <= MAX_STRANICA) {
      const u = red.shift();
      const linkovi = await linkoviStranice(env, u);
      for (const l of linkovi) {
        if (M.jeExcel(l.href) && !vidjeno.has(l.href)) {
          vidjeno.add(l.href);
          datoteke.push({ href: l.href, tekst: l.tekst, datum: M.datumLinka(l) });
        }
      }
      for (const p of M.stranicePaginacije(linkovi)) {
        const k = p.href.replace(/[?&]=(?=&|$)/, '');
        if (!posjeceno.has(p.href) && !posjeceno.has(k)) { posjeceno.add(p.href); red.push(p.href); }
      }
    }
    return datoteke;
  }

  /**
   * Odaberi datoteku: najnoviju (do = null) ili zadnju s datumom ≤ `do` (YYYYMMDD).
   * Ide kroz godine od najnovije prema starijima.
   */
  async function odaberiDatoteku(env, indeks, marka, doDatuma) {
    const godine = Object.keys(indeks.godine).map(Number).sort((a, b) => b - a);
    for (const g of godine) {
      if (doDatuma && g !== 9999 && g > Math.floor(doDatuma / 10000)) continue;
      const sve = await datotekeGodine(env, indeks.godine[g]);
      const uRoku = doDatuma ? sve.filter(d => !d.datum || d.datum <= doDatuma) : sve;
      const kandidati = M.datotekeZaMarku(uRoku, marka, indeks.sveMarke);
      if (!kandidati.length) continue;
      kandidati.sort((a, b) => b.datum - a.datum);
      return Object.assign({ godina: g }, kandidati[0]);
    }
    return null;
  }

  /** Odaberi list Excela za marku (npr. "VOLKSWAGEN, VW", "ŠKODA", "BMW"). */
  function odaberiListove(imena, marka) {
    const izravni = imena.filter(n => n.split(/\s*,\s*/).some(d => M.kanonskaMarka(d) === M.kanonskaMarka(marka)) || M.spominjeMarku(n, marka));
    return izravni.length ? izravni : imena;
  }

  /** Učitaj i parsiraj Excel (samo list(ove) tražene marke). */
  async function ucitajDatoteku(env, datoteka, marka) {
    const buf = new Uint8Array(await env.dohvatiBinarno(datoteka.href));
    const X = env.XLSX;
    const imena = X.read(buf, { type: 'array', bookSheets: true }).SheetNames;
    const listovi = odaberiListove(imena, marka);
    const wb = X.read(buf, { type: 'array', sheets: listovi, dense: true });
    const zapisi = [];
    for (const ime of listovi) {
      if (!wb.Sheets[ime]) continue;
      const rows = X.utils.sheet_to_json(wb.Sheets[ime], { header: 1, raw: true, defval: null });
      zapisi.push(...M.parsirajList(rows, { datoteka: datoteka.tekst || decodeURIComponent(datoteka.href.split('/').pop()), url: datoteka.href, list: ime, datum: datoteka.datum, marka }));
    }
    return zapisi;
  }

  async function izSpremista(env, kljuc, maxStarost, fn) {
    const s = await env.spremiste.get(kljuc);
    if (s && Date.now() - s.vrijeme < maxStarost) return s.vrijednost;
    const v = await fn();
    try { await env.spremiste.set(kljuc, { vrijeme: Date.now(), vrijednost: v }); } catch (e) { /* kvota */ }
    return v;
  }

  /**
   * Glavna funkcija: zapisi iz cjenika za marku.
   * Uvijek najnoviji cjenik; ako je poznat datum prve registracije, a najnoviji cjenik ne pokriva
   * to razdoblje (npr. BMW objavljuje samo promjene), dodaje i cjenik važeći na taj datum.
   */
  async function zapisiZaMarku(env, marka, datumReg, opcije) {
    const dan = 864e5;
    const maxStarost = (opcije && opcije.cacheDana != null ? opcije.cacheDana : 7) * dan;
    const km = M.kanonskaMarka(marka);
    const indeks = await izSpremista(env, 'idx:' + km, maxStarost, () => indeksMarke(env, marka));

    const najnovija = await izSpremista(env, 'naj:' + km, maxStarost, () => odaberiDatoteku(env, indeks, marka, null));
    if (!najnovija) throw new Error(`Za "${indeks.grupa}" nije pronađen Excel cjenik.`);
    const datoteke = [najnovija];
    let zapisi = await izSpremista(env, 'xl:' + najnovija.href + '|' + km, 365 * dan, () => ucitajDatoteku(env, najnovija, marka));

    if (datumReg) {
      const najstariji = zapisi.reduce((m, z) => (z.vrijediOd && z.vrijediOd < m ? z.vrijediOd : m), 99999999);
      if (najstariji > datumReg) {
        const stara = await izSpremista(env, 'na:' + km + ':' + Math.floor(datumReg / 100), 30 * dan, () => odaberiDatoteku(env, indeks, marka, datumReg));
        if (stara && stara.href !== najnovija.href) {
          const z2 = await izSpremista(env, 'xl:' + stara.href + '|' + km, 365 * dan, () => ucitajDatoteku(env, stara, marka));
          zapisi = zapisi.concat(z2);
          datoteke.push(stara);
        }
      }
    }
    return { grupa: indeks.grupa, url: indeks.url, datoteke, zapisi };
  }

  root.UvoznikCarina = { POCETNA, indeksMarke, datotekeGodine, odaberiDatoteku, odaberiListove, ucitajDatoteku, zapisiZaMarku };
})(typeof globalThis !== 'undefined' ? globalThis : this);
