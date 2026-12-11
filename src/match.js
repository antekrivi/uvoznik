/* Uvoznik – parsiranje stranica Carinske uprave, Excel cjenika i traženje modela. */
(function (root) {
  const KN_U_EUR = 7.5345;

  const ALIASI_MARKI = {
    'mercedes': 'mercedes-benz', 'mercedes benz': 'mercedes-benz', 'mb': 'mercedes-benz',
    'vw': 'volkswagen', 'alfa': 'alfa romeo', 'range rover': 'land rover',
    'ds automobiles': 'ds', 'lynk & co': 'lynk&co', 'lynk co': 'lynk&co', 'kgm': 'ssangyong'
  };
  // dodatni nazivi pod kojima se marka može pojaviti u nazivu datoteke / lista
  const SINONIMI = { 'volkswagen': ['vw'], 'mercedes-benz': ['mercedes', 'mb', 'm-b'], 'ssangyong': ['kgm'], 'citroen': ['citroën'] };

  function normaliziraj(s) {
    return (s || '').toString()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/đ/gi, 'd')
      .toLowerCase()
      .replace(/[_/]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function kanonskaMarka(m) {
    const n = normaliziraj(m).replace(/-/g, ' ');
    return ALIASI_MARKI[n] || normaliziraj(m);
  }

  /** Svi nazivi marke (normalizirani) – za usporedbu s tekstom/nazivom datoteke. */
  function naziviMarke(m) {
    const k = kanonskaMarka(m);
    return [k, k.replace(/-/g, ' '), ...(SINONIMI[k] || [])];
  }

  /** Spominje li tekst marku (kao zasebnu riječ)? */
  function spominjeMarku(tekst, marka) {
    const t = ' ' + normaliziraj(tekst).replace(/[^a-z0-9&-]+/g, ' ') + ' ';
    return naziviMarke(marka).some(n => t.includes(' ' + n + ' ') || t.includes(' ' + n.replace(/[- ]/g, '') + ' '));
  }

  function ocistiHtml(s) {
    return (s || '').replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
      .replace(/&laquo;/g, '«').replace(/&raquo;/g, '»')
      .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d))
      .replace(/&scaron;/g, 'š').replace(/&Scaron;/g, 'Š').replace(/&ccaron;/g, 'č')
      .replace(/\s+/g, ' ').trim();
  }

  /** Samo glavni sadržaj stranice (bez izbornika i podnožja), ako se može prepoznati. */
  function sadrzaj(html) {
    const i = html.indexOf('page_content');
    if (i < 0) return html;
    let kraj = html.length;
    for (const m of ['article_right', 'id="footer"', 'class="footer', 'Ispiši stranicu']) {
      const j = html.indexOf(m, i);
      if (j > 0 && j < kraj) kraj = j;
    }
    return html.slice(i, kraj);
  }

  /** Vrati sve linkove iz HTML-a kao {href (apsolutni), tekst}. */
  function linkovi(html, baseUrl) {
    const out = [];
    const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html))) {
      const h = /href\s*=\s*(["'])(.*?)\1/i.exec(m[1]);
      if (!h || /^(javascript|mailto|#)/i.test(h[2])) continue;
      let href;
      try { href = new URL(h[2].replace(/&amp;/g, '&'), baseUrl).href; } catch (e) { continue; }
      const title = /title\s*=\s*(["'])(.*?)\1/i.exec(m[1]);
      out.push({ href, tekst: ocistiHtml(m[2]) || (title ? ocistiHtml(title[2]) : '') });
    }
    return out;
  }

  function jeExcel(href) {
    return /\.(xlsx|xls|xlsm)(\?|#|$)/i.test(href);
  }

  /** Pronađi link marke (ili grupe marki, npr. "AUDI, PORSCHE, SEAT, ŠKODA, VOLKSWAGEN, CUPRA"). */
  function nadjiMarku(links, marka, baseUrl) {
    const cilj = kanonskaMarka(marka);
    const base = new URL(baseUrl);
    let najbolji = null, najboljiScore = 0;
    for (const l of links) {
      let u;
      try { u = new URL(l.href); } catch (e) { continue; }
      if (u.hostname !== base.hostname || jeExcel(l.href)) continue;
      const dijelovi = l.tekst.replace(/\(.*?\)/g, '').split(/\s*[,;]\s*/).map(kanonskaMarka).filter(Boolean);
      let score = 0;
      if (dijelovi.length === 1 && dijelovi[0] === cilj) score = 100;
      else if (dijelovi.includes(cilj)) score = 90;
      else if (dijelovi.some(d => d.replace(/[-\s]/g, '') === cilj.replace(/[-\s]/g, ''))) score = 85;
      else if (dijelovi.some(d => d.split(' ')[0] === cilj)) score = 50;
      if (score > najboljiScore) { najboljiScore = score; najbolji = l; }
    }
    return najbolji;
  }

  /** Iz teksta/URL-a izvuci datum (kao broj YYYYMMDD) za sortiranje mapa/datoteka. */
  function datumKljuc(tekst) {
    const s = tekst || '';
    let m = /(20\d{2})[.\-_](\d{1,2})[.\-_](\d{1,2})(?!\d)/.exec(s);
    if (m) return (+m[1]) * 10000 + (+m[2]) * 100 + (+m[3]);
    m = /(?:^|\D)(\d{1,2})[.\-_ ](\d{1,2})[.\-_ ](20\d{2}|\d{2})(?!\d)/.exec(s);
    if (m) {
      let g = +m[3]; if (g < 100) g += 2000;
      return g * 10000 + (+m[2]) * 100 + (+m[1]);
    }
    const mjeseci = ['sijec', 'velja', 'ozuj', 'trav', 'svib', 'lip', 'srp', 'kolov', 'ruj', 'listop', 'studen', 'prosin'];
    const n = normaliziraj(s);
    for (let i = 0; i < 12; i++) {
      const r = new RegExp(mjeseci[i] + '\\w*\\s+(20\\d{2})').exec(n);
      if (r) return (+r[1]) * 10000 + (i + 1) * 100 + 1;
    }
    m = /(?:^|\D)(20\d{2})(?!\d)/.exec(s);
    if (m) return (+m[1]) * 10000 + 1231;
    return 0;
  }

  function idKljuc(href) {
    const m = /\/(\d+)\/?(?:[?#].*)?$/.exec(href);
    return m ? +m[1] : 0;
  }

  /** Samo potpuni datum (dd.mm.gggg ili gggg-mm-dd), bez nagađanja iz godine. */
  function tocanDatum(s) {
    const k = datumKljuc(s);
    return /(\d{1,2})[.\-_ ](\d{1,2})[.\-_ ](20\d{2}|\d{2})(?!\d)|(20\d{2})[.\-_](\d{1,2})[.\-_](\d{1,2})/.test(s || '') ? k : 0;
  }

  function datumLinka(l) {
    const ime = decodeURIComponent(l.href.split('/').pop());
    return tocanDatum(l.tekst) || tocanDatum(ime) || datumKljuc(l.tekst) || datumKljuc(ime);
  }

  /** Sortiraj linkove od najnovijeg (datum u tekstu/URL-u, pa ID stranice). */
  function najnovijiPrvo(links) {
    return links.slice().sort((a, b) => {
      const da = datumLinka(a), db = datumLinka(b);
      if (da !== db) return db - da;
      return idKljuc(b.href) - idKljuc(a.href);
    });
  }

  /** Mape po godinama na stranici marke: {2026: url, 2025: url, ...}. */
  function godisnjeMape(links) {
    const out = {};
    for (const l of links) {
      const m = /^(20\d{2})\.?$/.exec(l.tekst.trim());
      if (m && !jeExcel(l.href) && !out[m[1]]) out[m[1]] = l.href;
    }
    return out;
  }

  /** Linkovi na ostale stranice popisa (paginacija). */
  function stranicePaginacije(links) {
    const vidjeno = new Set();
    return links.filter(l => /[?&]page=\d+/.test(l.href) && !vidjeno.has(l.href) && vidjeno.add(l.href));
  }

  /** Excel datoteke koje se odnose na marku (datoteka grupe ili "Cjenik - datum"). */
  function datotekeZaMarku(datoteke, marka, sveMarke) {
    const tekst = d => d.tekst + ' ' + decodeURIComponent(d.href.split('/').pop());
    // cjenici gospodarskih vozila samo ako nema drugih
    const osobna = datoteke.filter(d => !/gospodarsk|teretn/i.test(tekst(d)));
    if (osobna.length) datoteke = osobna;
    const izravno = datoteke.filter(d => spominjeMarku(tekst(d), marka));
    if (izravno.length) return izravno;
    // generičke ("Cjenik - 01.02.2026.") – one koje ne spominju neku drugu marku
    const druge = (sveMarke || []).filter(m => kanonskaMarka(m) !== kanonskaMarka(marka));
    return datoteke.filter(d => !druge.some(m => spominjeMarku(tekst(d), m)));
  }

  /** Podmape stranice (zadržano za stranice koje nemaju mape po godinama). */
  function podmape(links, stranicaUrl) {
    const s = new URL(stranicaUrl);
    const slug = s.pathname.split('/').filter(x => x && !/^\d+$/.test(x)).pop() || '';
    const vidjeno = new Set();
    return links.filter(l => {
      let u; try { u = new URL(l.href); } catch (e) { return false; }
      if (u.hostname !== s.hostname || jeExcel(l.href) || u.pathname === s.pathname) return false;
      if (!slug || !u.pathname.includes('/' + slug + '/')) return false;
      if (vidjeno.has(u.pathname)) return false;
      vidjeno.add(u.pathname);
      return true;
    });
  }

  // ---------------- Excel ----------------

  // Redoslijed je bitan: prvi uzorak koji odgovara zaglavlju "uzima" stupac.
  const STUPCI = [
    ['marka', /^marka$/],
    ['trgNaziv', /trgovack\w* naziv|komercijaln\w* naziv/],
    ['izvedba', /^izvedba/],
    ['oprema', /razina opreme|^oprema/],
    ['kompletno', /kompletno ime|puni naziv/],
    ['ppmv', /^(?!.*bez (ppmv|posebn)).*(ppmv|posebn\w* porez)/],
    ['cijenaEur', /cijen.*(eur|€)|(eur|€).*cijen|preporucen\w* \((eur|€)\)/],
    ['cijenaKn', /cijen.*\bkn\b/],
    ['cijena', /cijen|preporucen/],
    ['vrijediOd', /vrijedi od|vazi od|datum/],
    ['co2', /c[o0]2|emisij/],
    ['kw', /\bkw\b|snaga/],
    ['ccm', /obujam|ccm|cm3/],
    ['gorivo', /^gorivo|vrsta goriva/],
    ['my', /model year|^my\b/],
    ['euro', /euro norm/],
    ['karoserija', /^karoserija$/],
    ['motor', /^motor$|^motor \(|^motorizacija/],
    ['model', /^(model|naziv|naziv modela|opis|tip vozila)$/],
    ['tip', /^(tip|varijanta|verzija)$/]
  ];

  function broj(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return v;
    let s = String(v).replace(/[€\s]|eur|kn/gi, '');
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/[.,](?=\d{3}(\D|$))/g, '');
    const n = parseFloat(s.replace(',', '.'));
    return isNaN(n) ? null : n;
  }

  /** Excel serijski broj / Date / "dd.mm.yyyy" → YYYYMMDD. */
  function datumCelije(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number' && v > 20000 && v < 80000) {
      const d = new Date(Math.round((v - 25569) * 864e5));
      return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
    }
    if (v instanceof Date) return v.getFullYear() * 10000 + (v.getMonth() + 1) * 100 + v.getDate();
    const k = datumKljuc(String(v));
    return k || null;
  }

  const GORIVO_KODOVI = { B: 'Benzin', D: 'Dizel', E: 'Električni', H: 'Hibrid', MH: 'Benzin (blagi hibrid)', MHD: 'Dizel (blagi hibrid)', PH: 'Plug-in hibrid', G: 'Plin', LPG: 'Plin (LPG)', CNG: 'Plin (CNG)' };

  /** Pronađi red zaglavlja i mapiranje stupaca. rows = 2D polje (sheet_to_json header:1). */
  function nadjiZaglavlje(rows) {
    let najbolje = null;
    for (let i = 0; i < Math.min(rows.length, 25); i++) {
      const red = rows[i] || [];
      const map = {};
      red.forEach((c, j) => {
        const t = normaliziraj(c);
        if (!t) return;
        for (const [k, re] of STUPCI) {
          if (map[k] == null && re.test(t)) { map[k] = j; break; }
        }
      });
      const imaCijenu = map.cijenaEur != null || map.cijenaKn != null || map.cijena != null;
      const imaNaziv = map.trgNaziv != null || map.kompletno != null || map.model != null || map.oprema != null || map.motor != null;
      const score = Object.keys(map).length + (imaCijenu ? 3 : 0) + (imaNaziv ? 3 : 0);
      if (!najbolje || score > najbolje.score) najbolje = { red: i, map, score, ok: imaCijenu && imaNaziv };
    }
    return najbolje && najbolje.ok && najbolje.score >= 8 ? najbolje : null;
  }

  function tekstCelije(v) {
    return v == null ? '' : String(v).replace(/\s+/g, ' ').trim();
  }

  function parsirajList(rows, izvor) {
    izvor = izvor || {};
    const z = nadjiZaglavlje(rows);
    const zapisi = [];
    if (!z) return zapisi;
    const M = z.map;
    const get = (r, k) => (M[k] != null ? r[M[k]] : null);
    const zaglavlje = k => normaliziraj(M[k] != null ? rows[z.red][M[k]] : '');
    // Stari cjenici (prije 2023.) često nemaju oznaku valute, a cijene su u kunama.
    const genericnaUKn = M.cijena != null && !/eur|€/.test(zaglavlje('cijena')) &&
      (/\bkn\b|kuna/.test(zaglavlje('cijena')) || (izvor.datum && izvor.datum < 20230101));
    // Bez stupca s nazivom modela (npr. Renault: jedan list po modelu) → naziv lista je model.
    const modelIzLista = M.trgNaziv == null && M.model == null && M.kompletno == null && izvor.list ? izvor.list : null;
    const markaFilter = izvor.marka ? kanonskaMarka(izvor.marka) : null;
    const zadnje = {};
    const popuni = (r, k) => {
      const v = tekstCelije(get(r, k));
      if (v) { zadnje[k] = v; return v; }
      return zadnje[k] || '';
    };

    for (let i = z.red + 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r) continue;
      const markaRed = tekstCelije(get(r, 'marka'));
      let cijenaNovo = broj(get(r, 'cijenaEur'));
      if (cijenaNovo == null && get(r, 'cijenaKn') != null) cijenaNovo = broj(get(r, 'cijenaKn')) / KN_U_EUR;
      if (cijenaNovo == null && get(r, 'cijena') != null) {
        cijenaNovo = broj(get(r, 'cijena'));
        if (cijenaNovo != null && genericnaUKn) cijenaNovo /= KN_U_EUR;
      }
      if (cijenaNovo != null) cijenaNovo = Math.round(cijenaNovo * 100) / 100;
      const ppmvNovo = broj(get(r, 'ppmv'));
      // popuni "spojene" ćelije (razina opreme / model navedeni samo u prvom retku grupe)
      const oprema = popuni(r, 'oprema'), modelCel = popuni(r, 'model'), trg = popuni(r, 'trgNaziv');
      if (!cijenaNovo && !ppmvNovo) continue;
      if (markaFilter && markaRed && kanonskaMarka(markaRed) !== markaFilter && !spominjeMarku(markaRed, izvor.marka)) continue;

      const puni = tekstCelije(get(r, 'kompletno'));
      const kwCelija = get(r, 'kw');
      const kwTekst = typeof kwCelija === 'string' && /[a-z]/i.test(kwCelija) ? kwCelija : null; // npr. "1,0 VVT-i (53 kW)"
      const naziv = [modelIzLista, trg || modelCel, kwTekst, puni ? null : get(r, 'motor'), get(r, 'karoserija'),
        get(r, 'izvedba'), oprema, M.trgNaziv == null ? get(r, 'tip') : null]
        .map(tekstCelije).filter(Boolean).join(' ');
      const kw = kwTekst ? broj((/(\d+(?:[.,]\d+)?)\s*kw/i.exec(kwTekst) || [])[1]) : broj(kwCelija);
      if (!naziv && !puni) continue;
      const kod = tekstCelije(get(r, 'gorivo')).toUpperCase();
      const izPunog = (/\/\s*([A-Za-zčćšžđ\-]+(?:\s*\/\s*[A-Za-z]+)?)\s*\//.exec(puni) || [])[1];
      zapisi.push({
        naziv: naziv || puni,
        puni,
        cijenaNovo,
        ppmvNovo,
        co2: broj(get(r, 'co2')),
        kw,
        ccm: broj(get(r, 'ccm')),
        gorivo: (izPunog && izPunog.trim()) || GORIVO_KODOVI[kod] || kod || null,
        euro: tekstCelije(get(r, 'euro')) || null,
        my: broj(get(r, 'my')),
        vrijediOd: datumCelije(get(r, 'vrijediOd')) || izvor.datum || null,
        izvor: { datoteka: izvor.datoteka, url: izvor.url, list: izvor.list }
      });
    }
    return zapisi;
  }

  // ---------------- Traženje modela ----------------

  const RIMSKI = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9' };
  const SINONIMI_RIJECI = { hybrid: 'hibrid', hev: 'hibrid', diesel: 'dizel', petrol: 'benzin', turnier: 'karavan', kombi: 'combi' };

  function tokeni(s) {
    return normaliziraj(s)
      .replace(/(\d),(\d)/g, '$1.$2')
      .split(/[^a-z0-9.+]+/)
      .map(t => t.replace(/\.$/, ''))
      .map(t => RIMSKI[t] || SINONIMI_RIJECI[t] || t)
      .filter(t => t && !['the', 'mit', 'und', 'with', 'l', 'kw', 'ks', 'vrata'].includes(t));
  }

  // grupe sinonima; prva grupa = karavan (najčešća zabuna)
  const KAROSERIJE = [
    ['variant', 'touring', 'combi', 'kombi', 'avant', 'sportstourer', 'tourer', 'estate', 'karavan', 'sw', 'sportbrake', 't-modell', 'kombinacija', 'break', 'wagon', 'sportswagon', 'st', 'modell', 'shooting', 'ts'],
    ['cabrio', 'cabriolet', 'kabriolet', 'roadster', 'spider'],
    ['coupe', 'coupé', 'kupe'],
    ['sportback', 'gran', 'fastback'],
    ['4x4', '4motion', 'quattro', 'xdrive', '4matic', 'awd', 'allrad', 'allgrip', '4wd'],
    ['alltrack', 'allroad', 'cross', 'scout']
  ];

  function tekstZapisa(z) {
    return z.naziv + ' ' + (z.puni || '');
  }

  /**
   * Bodovanje zapisa iz cjenika u odnosu na oglas.
   * oglas: {marka, model, naslov, kw, gorivo, ccm}
   */
  function bodovi(zapis, oglas) {
    const zt = new Set(tokeni(tekstZapisa(zapis)));
    const markaTok = tokeni(oglas.marka || '');
    const modelTok = tokeni(oglas.model || '').filter(t => !markaTok.includes(t));
    const naslovTok = tokeni(oglas.naslov || '').filter(t => !markaTok.includes(t));
    let b = 0;
    let modelPogodak = 0;
    for (const t of modelTok) if (zt.has(t)) modelPogodak++;
    if (modelTok.length) b += modelPogodak / modelTok.length * 40;
    for (const t of new Set(naslovTok)) if (zt.has(t) && !modelTok.includes(t)) b += /\d/.test(t) ? 6 : 4;
    const C = root.UvoznikCalc;
    const hibridZapis = /hibrid|hybrid/i.test(tekstZapisa(zapis) + ' ' + (zapis.gorivo || ''));
    const hibrid = hibridZapis || /hibrid|hybrid/i.test((oglas.gorivo || '') + ' ' + (oglas.naslov || ''));
    if (oglas.kw && zapis.kw) {
      const d = Math.abs(oglas.kw - zapis.kw);
      // kod hibrida cjenik ponekad navodi snagu benzinskog motora, a oglas snagu sustava
      b += d === 0 ? 30 : d <= 2 ? 22 : d <= 5 ? 8 : hibrid ? -3 : -15;
    }
    if (oglas.gorivo && zapis.gorivo && C) {
      const a = C.vrstaGoriva(oglas.gorivo), c = hibridZapis && C.vrstaGoriva(zapis.gorivo) === 'benzin' ? 'hibrid' : C.vrstaGoriva(zapis.gorivo);
      const sl = (x, y) => x === y || (x === 'hibrid' && y === 'benzin') || (x === 'benzin' && y === 'hibrid');
      b += a === c ? 8 : sl(a, c) ? 3 : -10;
    }
    if (oglas.ccm && zapis.ccm) b += Math.abs(oglas.ccm - zapis.ccm) <= 30 ? 6 : -4;
    // karoserija / pogon: ako ih cjenik navodi, a oglas ne (ili obrnuto), to je druga izvedba
    const oglasSet = new Set(naslovTok.concat(modelTok));
    for (const grupa of KAROSERIJE) {
      const uZapisu = grupa.some(t => zt.has(t));
      const uOglasu = grupa.some(t => oglasSet.has(t));
      if (uZapisu && uOglasu) b += 5;
      else if (uZapisu !== uOglasu) b -= grupa === KAROSERIJE[0] ? 6 : 3;
    }
    return b;
  }

  function datumPrveReg(oglas) {
    if (!oglas.prvaReg || !oglas.prvaReg.godina) return null;
    return oglas.prvaReg.godina * 10000 + (oglas.prvaReg.mjesec || 12) * 100 + 31;
  }

  /**
   * Najbolji modeli. Ista varijanta može imati više redaka (promjene cijene kroz vrijeme):
   * uzima se cijena koja je vrijedila na dan prve registracije (zadnja s "vrijedi od" ≤ datum),
   * a bez datuma najnovija.
   */
  function najboljiModeli(zapisi, oglas, n, opcije) {
    const svi = opcije && opcije.svi;
    const cilj = datumPrveReg(oglas);
    const grupe = new Map();
    for (const z of zapisi) {
      const kljuc = normaliziraj(tekstZapisa(z)) + '|' + (z.kw || '') + '|' + (z.ccm || '');
      let g = grupe.get(kljuc);
      if (!g) { g = []; grupe.set(kljuc, g); }
      g.push(z);
    }
    const out = [];
    for (const g of grupe.values()) {
      const b = bodovi(g[0], oglas) + (svi ? 100 : 0);
      if (b <= 0) continue;
      g.sort((x, y) => (x.vrijediOd || 0) - (y.vrijediOd || 0));
      let izbor = g[g.length - 1], kazna = 0, napomena = null;
      if (cilj && g[0].vrijediOd) {
        const prije = g.filter(z => z.vrijediOd && z.vrijediOd <= cilj);
        if (prije.length) izbor = prije[prije.length - 1];
        else {
          izbor = g[0];
          // varijanta se u cjeniku pojavila tek nakon registracije vozila → vjerojatno druga generacija
          const razlikaMj = (Math.floor(g[0].vrijediOd / 10000) - Math.floor(cilj / 10000)) * 12 + (Math.floor(g[0].vrijediOd / 100) % 100 - Math.floor(cilj / 100) % 100);
          kazna = razlikaMj > 6 ? Math.min(30, razlikaMj) : 0;
          napomena = 'U cjeniku tek od ' + formatDatum(g[0].vrijediOd);
        }
      }
      out.push(Object.assign({}, izbor, { bodovi: Math.round(b - kazna), napomena }));
    }
    return out.filter(x => x.bodovi > 0).sort((a, b) => b.bodovi - a.bodovi).slice(0, n || 8);
  }

  function formatDatum(k) {
    if (!k) return '';
    const d = k % 100, m = Math.floor(k / 100) % 100, g = Math.floor(k / 10000);
    return `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${g}.`;
  }

  root.UvoznikMatch = {
    KN_U_EUR, normaliziraj, kanonskaMarka, spominjeMarku, sadrzaj, linkovi, jeExcel, nadjiMarku,
    datumKljuc, datumLinka, najnovijiPrvo, godisnjeMape, stranicePaginacije, datotekeZaMarku, podmape,
    broj, datumCelije, nadjiZaglavlje, parsirajList, tokeni, bodovi, najboljiModeli, formatDatum, datumPrveReg
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
