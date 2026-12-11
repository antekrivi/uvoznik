/* Uvoznik – pozadinski servis: dohvaća cjenike Carinske uprave i parsira Excel. */
importScripts('../lib/xlsx.full.min.js', 'tarife.js', 'calc.js', 'match.js');

const POCETNA = 'https://carina.gov.hr/trosarinsko-postupanje/dodatne-informacije-o-trosarinama-i-posebnim-porezima/posebni-porez-na-motorna-vozila-3650/informativni-kalkulator-za-izracun-ppmv-a/prodajne-cijene-od-01-07-2013/4841';
const MAX_EXCELA = 12;
const M = self.UvoznikMatch;

async function dohvatiTekst(url) {
  const r = await fetch(url, { credentials: 'omit' });
  if (!r.ok) throw new Error(`HTTP ${r.status} za ${url}`);
  return r.text();
}

async function postavke() {
  const { postavke: p, tarife: t } = await chrome.storage.local.get(['postavke', 'tarife']);
  return {
    postavke: Object.assign({}, self.UvoznikTarife.DEFAULT_POSTAVKE, p || {}),
    tarife: Object.assign({}, self.UvoznikTarife.DEFAULT_TARIFE, t || {})
  };
}

/** Od stranice marke spusti se do najnovije mape i vrati linkove na Excel datoteke. */
async function nadjiExcele(url, dubina, trag) {
  const html = await dohvatiTekst(url);
  const links = M.linkovi(html, url);
  const exceli = links.filter(l => M.jeExcel(l.href));
  if (exceli.length) {
    trag.push({ url, opis: `${exceli.length} Excel datoteka` });
    // Ako su na istoj stranici datoteke s različitim datumima, uzmi samo najnoviji datum.
    const sort = M.najnovijiPrvo(exceli);
    const kljuc = l => Math.max(M.datumKljuc(l.tekst), M.datumKljuc(decodeURIComponent(l.href)));
    const najDatum = kljuc(sort[0]);
    const odabrani = najDatum ? sort.filter(l => kljuc(l) === najDatum || kljuc(l) === 0) : sort;
    return odabrani.slice(0, MAX_EXCELA);
  }
  if (dubina <= 0) return [];
  const mape = M.najnovijiPrvo(M.podmape(links, url));
  trag.push({ url, opis: `${mape.length} mapa` });
  for (const mapa of mape.slice(0, 3)) {
    const r = await nadjiExcele(mapa.href, dubina - 1, trag);
    if (r.length) { trag.push({ url: mapa.href, opis: `najnovija mapa: ${mapa.tekst}` }); return r; }
  }
  return [];
}

async function ucitajCjenik(marka, forsiraj) {
  const { postavke: p } = await postavke();
  const kljuc = 'cjenik:' + M.kanonskaMarka(marka);
  if (!forsiraj) {
    const spremljeno = (await chrome.storage.local.get(kljuc))[kljuc];
    if (spremljeno && Date.now() - spremljeno.vrijeme < p.cacheDana * 864e5) return spremljeno;
  }

  const html = await dohvatiTekst(POCETNA);
  const linkMarke = M.nadjiMarku(M.linkovi(html, POCETNA), marka, POCETNA);
  if (!linkMarke) throw new Error(`Marka "${marka}" nije pronađena na stranici Carinske uprave.`);

  const trag = [{ url: linkMarke.href, opis: `marka: ${linkMarke.tekst}` }];
  const exceli = await nadjiExcele(linkMarke.href, 3, trag);
  if (!exceli.length) throw new Error(`Za marku "${linkMarke.tekst}" nije pronađen Excel cjenik.`);

  const zapisi = [];
  const datoteke = [];
  for (const x of exceli) {
    try {
      const r = await fetch(x.href, { credentials: 'omit' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const wb = XLSX.read(new Uint8Array(await r.arrayBuffer()), { type: 'array' });
      let n = 0;
      for (const ime of wb.SheetNames) {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[ime], { header: 1, raw: true, defval: null });
        const z = M.parsirajList(rows, { datoteka: x.tekst || x.href, url: x.href, list: ime });
        n += z.length;
        zapisi.push(...z);
      }
      datoteke.push({ url: x.href, naziv: x.tekst, zapisa: n });
    } catch (e) {
      datoteke.push({ url: x.href, naziv: x.tekst, greska: String(e.message || e) });
    }
  }

  const rezultat = { marka: linkMarke.tekst, url: linkMarke.href, vrijeme: Date.now(), datoteke, trag, zapisi };
  try { await chrome.storage.local.set({ [kljuc]: rezultat }); } catch (e) { /* kvota */ }
  return rezultat;
}

chrome.runtime.onMessage.addListener((msg, sender, odgovori) => {
  (async () => {
    if (msg.tip === 'trazi') {
      const cjenik = await ucitajCjenik(msg.oglas.marka, msg.osvjezi);
      const kandidati = M.najboljiModeli(cjenik.zapisi, msg.oglas, 10);
      const { postavke: p, tarife: t } = await postavke();
      return {
        ok: true,
        cjenik: { marka: cjenik.marka, url: cjenik.url, vrijeme: cjenik.vrijeme, datoteke: cjenik.datoteke, ukupnoZapisa: cjenik.zapisi.length },
        kandidati, postavke: p, tarife: t
      };
    }
    if (msg.tip === 'postavke') {
      const { postavke: p, tarife: t } = await postavke();
      return { ok: true, postavke: p, tarife: t };
    }
    if (msg.tip === 'pretrazi') {
      const cjenik = await ucitajCjenik(msg.marka, false);
      const q = M.tokeni(msg.upit);
      const rez = cjenik.zapisi.filter(z => {
        const t = M.normaliziraj(z.naziv + ' ' + (z.kw || ''));
        return q.every(x => t.includes(x));
      }).slice(0, 30);
      return { ok: true, kandidati: rez };
    }
    if (msg.tip === 'ocistiCache') {
      const sve = await chrome.storage.local.get(null);
      await chrome.storage.local.remove(Object.keys(sve).filter(k => k.startsWith('cjenik:')));
      return { ok: true };
    }
    return { ok: false, greska: 'Nepoznata poruka' };
  })().then(odgovori, e => odgovori({ ok: false, greska: String(e.message || e) }));
  return true;
});
