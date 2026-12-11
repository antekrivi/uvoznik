/* Uvoznik – izračun ukupne cijene uvoza vozila u RH. */
(function (root) {
  /** Iznos iz tablice razreda: fiksno + stopa × (x − od). `ukljucivoOd`: razred je [od, do), inače (od, do]. */
  function razred(x, razredi, kljucStope, ukljucivoOd) {
    for (const r of razredi) {
      const iznad = ukljucivoOd ? x >= r.od : x > r.od;
      const ispod = r.do == null || (ukljucivoOd ? x < r.do : x <= r.do);
      if (iznad && ispod) return (r.fiksno || 0) + (x - r.od) * r[kljucStope];
    }
    return 0;
  }

  function vrijednostIzTablice(x, tablica) {
    for (const [granica, iznos] of tablica) {
      if (granica == null || x <= granica) return iznos;
    }
    return tablica[tablica.length - 1][1];
  }

  function interpoliraj(x, tocke) {
    if (x <= tocke[0][0]) return tocke[0][1];
    for (let i = 1; i < tocke.length; i++) {
      const [x1, y1] = tocke[i];
      if (x <= x1) {
        const [x0, y0] = tocke[i - 1];
        return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
      }
    }
    return tocke[tocke.length - 1][1];
  }

  function stepenasto(x, tocke) {
    let v = tocke[0][1];
    for (const [m, p] of tocke) { if (x >= m) v = p; else break; }
    return v;
  }

  function mjeseciOd(prvaReg, danas) {
    if (!prvaReg || !prvaReg.godina) return null;
    const m = (danas.getFullYear() - prvaReg.godina) * 12 + (danas.getMonth() + 1 - (prvaReg.mjesec || 1));
    return Math.max(0, m);
  }

  function vrstaGoriva(g) {
    const s = (g || '').toLowerCase();
    if (/elektr|electric|^ev$|bev/.test(s) && !/hybrid|hibrid/.test(s)) return 'elektro';
    if (/plug|phev|steckdose/.test(s)) return 'plugin';
    if (/diesel|dizel/.test(s)) return 'dizel';
    if (/hybrid|hibrid/.test(s)) return 'hibrid';
    return 'benzin'; // benzin, LPG, CNG, ostalo – tablica za "ostala goriva"
  }

  function ppmvNovo(cijenaNovo, co2, gorivo, tarife) {
    const vrsta = vrstaGoriva(gorivo);
    if (vrsta === 'elektro') return { cijenaDio: 0, co2Dio: 0, ukupno: 0, napomena: 'Električna vozila oslobođena PPMV-a' };
    const cijenaDio = cijenaNovo ? razred(cijenaNovo, tarife.ppmvCijena, 'stopa', false) : 0;
    const tab = vrsta === 'dizel' ? tarife.ppmvCo2.dizel : tarife.ppmvCo2.benzin;
    const co2Dio = co2 ? razred(Math.round(co2), tab, 'eurPoG', true) : 0;
    return { cijenaDio, co2Dio, ukupno: cijenaDio + co2Dio };
  }

  /**
   * @param oglas  {cijena, pdvIskaziv, prvaReg:{mjesec,godina}, km, kw, gorivo, co2}
   * @param model  {cijenaNovo, co2, ppmvNovo} – red iz Excela Carinske uprave (može biti null)
   * @param sluzbeni rezultat službenog kalkulatora Carinske uprave ({iznos, osnova, postotak, ...}) ili null
   */
  function izracunaj(oglas, model, tarife, postavke, danas, sluzbeni) {
    danas = danas || new Date();
    const stavke = [];
    const upozorenja = [];

    // 1) Cijena vozila
    let cijena = oglas.cijena || 0;
    const mjeseci = mjeseciOd(oglas.prvaReg, danas);
    const novoVozilo = (mjeseci != null && mjeseci <= 6) || (oglas.km != null && oglas.km <= 6000);
    let neto = oglas.pdvIskaziv ? cijena / (1 + postavke.pdvZemlje) : null;

    if (oglas.pdvIskaziv && (novoVozilo || postavke.kupac === 'tvrtka')) {
      stavke.push({ naziv: 'Cijena bez stranog PDV-a', iznos: neto });
      stavke.push({ naziv: 'PDV u RH (25 %)', iznos: neto * tarife.pdvHr,
        info: novoVozilo ? '"Novo" prijevozno sredstvo (≤ 6 mj. ili ≤ 6000 km) – PDV se plaća u RH' : 'Kupnja na tvrtku – PDV se obračunava u RH' });
    } else {
      stavke.push({ naziv: 'Cijena vozila (s PDV-om/marža)', iznos: cijena });
      if (novoVozilo && !oglas.pdvIskaziv) upozorenja.push('Vozilo se smatra "novim" – PDV 25 % se plaća u RH; provjerite iskazuje li prodavatelj PDV.');
    }

    // 2) PPMV
    const co2 = (model && model.co2) || oglas.co2 || null;
    const cijenaNovo = model && model.cijenaNovo;
    const gorivo = (model && model.gorivo) || oglas.gorivo;
    let ppmv = null;
    if (!model) upozorenja.push('Model nije pronađen u cjeniku Carinske uprave – PPMV nije izračunat po cijeni novog vozila.');
    if (!co2 && vrstaGoriva(gorivo) !== 'elektro') upozorenja.push('Nepoznata CO2 emisija.');
    if (sluzbeni && sluzbeni.iznos != null) {
      ppmv = Object.assign({ sluzbeni: true, mjeseci, co2, cijenaNovo }, sluzbeni);
      stavke.push({ naziv: 'PPMV', iznos: sluzbeni.iznos,
        info: sluzbeni.osnova != null
          ? `službeni kalkulator Carinske uprave: novo ${fmt(sluzbeni.osnova)} (vrijednosna ${fmt(sluzbeni.vrijednosnaNovo)} + ekološka ${fmt(sluzbeni.ekoloskaNovo)})` +
            (sluzbeni.postotak != null ? ` × ${sluzbeni.postotak.toLocaleString('hr-HR')} %` : '')
          : 'službeni kalkulator Carinske uprave' + (sluzbeni.napomena ? ` – ${sluzbeni.napomena}` : '') });
    } else if (model || co2) {
      if (sluzbeni && sluzbeni.greska) upozorenja.push('Službeni kalkulator nije odgovorio (' + sluzbeni.greska + ') – PPMV je procjena po tablicama.');
      if (model && model.vrijediOd && model.vrijediOd < 20230101) upozorenja.push('Procjena PPMV-a koristi tablice iz 2026.; za vozila registrirana ranije vrijedile su druge tablice – iznos može odstupati.');
      let osnova;
      if (model && model.ppmvNovo) {
        osnova = { ukupno: model.ppmvNovo, cijenaDio: null, co2Dio: null, izExcela: true };
      } else {
        osnova = ppmvNovo(cijenaNovo, co2, gorivo, tarife);
      }
      const postotak = mjeseci == null ? 100 : stepenasto(mjeseci, tarife.postotakRabljeno);
      ppmv = { osnova, postotak, iznos: osnova.ukupno * postotak / 100, mjeseci, co2, cijenaNovo };
      stavke.push({ naziv: 'PPMV (procjena)', iznos: ppmv.iznos,
        info: (osnova.izExcela ? `PPMV novog (cjenik) ${fmt(osnova.ukupno)}` :
          `novo: cijena ${fmt(osnova.cijenaDio)} + CO2 ${fmt(osnova.co2Dio)}`) +
          ` × ${postotak.toFixed(2)} %` + (mjeseci != null ? ` (${mjeseci} mj.)` : '') + (osnova.napomena ? ` – ${osnova.napomena}` : '') });
    }

    // 3) Ostali troškovi
    stavke.push({ naziv: 'Prijevoz / izvozne tablice', iznos: postavke.prijevoz });
    stavke.push({ naziv: 'Ispitivanje vozila za uvoz (CVH)', iznos: tarife.homologacija });
    const kw = oglas.kw || (model && model.kw) || null;
    let registracija = null, ao = null;
    if (kw) {
      registracija = vrijednostIzTablice(kw, tarife.registracijaPoKw);
      ao = vrijednostIzTablice(kw, tarife.aoPoKw) * (1 - (postavke.aoPopust || 0));
      stavke.push({ naziv: 'Tehnički pregled + registracija', iznos: registracija, info: `procjena za ${kw} kW (${Math.round(kw * 1.35962)} KS)` });
      stavke.push({ naziv: 'Obvezno osiguranje (AO, 1 god.)', iznos: ao, info: `procjena za ${kw} kW` + (postavke.aoPopust ? `, bonus ${Math.round(postavke.aoPopust * 100)} %` : '') });
    } else {
      upozorenja.push('Nepoznata snaga – registracija i AO nisu procijenjeni.');
    }

    const ukupno = stavke.reduce((s, x) => s + (x.iznos || 0), 0);
    return { stavke, ukupno, ppmv, novoVozilo, mjeseci, upozorenja };
  }

  function fmt(n) {
    if (n == null || isNaN(n)) return '–';
    return n.toLocaleString('hr-HR', { maximumFractionDigits: 0 }) + ' €';
  }

  root.UvoznikCalc = { izracunaj, ppmvNovo, razred, stepenasto, interpoliraj, vrijednostIzTablice, mjeseciOd, vrstaGoriva, fmt };
})(typeof globalThis !== 'undefined' ? globalThis : this);
