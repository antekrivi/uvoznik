/* Uvoznik – parsiranje stranica Carinske uprave, Excel cjenika i traženje modela. */
(function (root) {
  const ALIASI_MARKI = {
    'mercedes': 'mercedes-benz', 'mercedes benz': 'mercedes-benz', 'mb': 'mercedes-benz',
    'vw': 'volkswagen', 'volkswagen': 'volkswagen',
    'alfa': 'alfa romeo', 'land rover': 'land rover', 'range rover': 'land rover',
    'citroen': 'citroen', 'ds': 'ds', 'mini': 'mini', 'seat': 'seat', 'cupra': 'cupra',
    'skoda': 'skoda', 'kia': 'kia', 'bmw': 'bmw'
  };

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

  function ocistiHtml(s) {
    return (s || '').replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
      .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d))
      .replace(/&scaron;/g, 'š').replace(/&Scaron;/g, 'Š').replace(/&ccaron;/g, 'č')
      .replace(/\s+/g, ' ').trim();
  }

  /** Vrati sve linkove iz HTML-a kao {href (apsolutni), tekst}. */
  function linkovi(html, baseUrl) {
    const out = [];
    const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html))) {
      const h = /href\s*=\s*(["'])(.*?)\1/i.exec(m[1]);
      if (!h) continue;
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

  /** Pronađi link marke na glavnoj stranici. */
  function nadjiMarku(links, marka, baseUrl) {
    const cilj = kanonskaMarka(marka);
    const base = new URL(baseUrl);
    let najbolji = null, najboljiScore = 0;
    for (const l of links) {
      let u;
      try { u = new URL(l.href); } catch (e) { continue; }
      if (u.hostname !== base.hostname) continue;
      const t = kanonskaMarka(l.tekst.replace(/\(.*?\)/g, ''));
      const slug = normaliziraj(decodeURIComponent(u.pathname.split('/').slice(-2, -1)[0] || '')).replace(/-/g, ' ');
      let score = 0;
      if (t === cilj) score = 100;
      else if (slug === cilj.replace(/-/g, ' ')) score = 90;
      else if (t.replace(/[-\s]/g, '') === cilj.replace(/[-\s]/g, '')) score = 95;
      else if (t.startsWith(cilj + ' ') || t.split(' ')[0] === cilj) score = 60;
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

  /** Sortiraj linkove od najnovijeg (datum u tekstu/URL-u, pa ID stranice). */
  function najnovijiPrvo(links) {
    return links.slice().sort((a, b) => {
      const da = Math.max(datumKljuc(a.tekst), datumKljuc(decodeURIComponent(a.href)));
      const db = Math.max(datumKljuc(b.tekst), datumKljuc(decodeURIComponent(b.href)));
      if (da !== db) return db - da;
      return idKljuc(b.href) - idKljuc(a.href);
    });
  }

  /** Podmape stranice marke: linkovi na istom hostu čiji put počinje putem stranice marke. */
  function podmape(links, stranicaUrl) {
    const s = new URL(stranicaUrl);
    const prefix = s.pathname.replace(/\/\d+\/?$/, '/');
    const vidjeno = new Set();
    return links.filter(l => {
      let u; try { u = new URL(l.href); } catch (e) { return false; }
      if (u.hostname !== s.hostname || jeExcel(l.href)) return false;
      if (u.pathname === s.pathname) return false;
      if (!u.pathname.startsWith(prefix) || u.pathname.length <= prefix.length) return false;
      if (vidjeno.has(u.pathname)) return false;
      vidjeno.add(u.pathname);
      return true;
    });
  }

  // ---------------- Excel ----------------

  const STUPCI = {
    model: /^(model|naziv|komercijalni naziv|naziv modela|opis|tip vozila|varijanta|verzija|izvedba)/,
    marka: /^marka/,
    tip: /^(tip|oznaka tipa|varijanta|verzija|izvedba|oprema|paket)/,
    co2: /co2|emisij/,
    cijena: /cijen|price|mpc|iznos.*(pdv|eur)/,
    ppmv: /ppmv|posebn\w* porez/,
    kw: /\bkw\b|snag/,
    ccm: /obujam|ccm|cm3|zapremin/,
    gorivo: /goriv|pogon/,
    euro: /euro|norm/
  };

  function broj(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return v;
    let s = String(v).replace(/[€\s]|eur|kn/gi, '');
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/[.,](?=\d{3}(\D|$))/g, '');
    const n = parseFloat(s.replace(',', '.'));
    return isNaN(n) ? null : n;
  }

  /** Pronađi red zaglavlja i mapiranje stupaca. rows = 2D polje (sheet_to_json header:1). */
  function nadjiZaglavlje(rows) {
    let najbolje = null;
    for (let i = 0; i < Math.min(rows.length, 25); i++) {
      const red = rows[i] || [];
      const map = {};
      red.forEach((c, j) => {
        const t = normaliziraj(c);
        if (!t) return;
        for (const [k, re] of Object.entries(STUPCI)) {
          if (map[k] == null && re.test(t)) {
            // "co2" ima prednost pred "euro norma" ako ćelija sadrži oboje
            if (k === 'euro' && /co2/.test(t)) continue;
            if (k === 'cijena' && /ppmv|porez/.test(t)) continue;
            map[k] = j;
            break;
          }
        }
      });
      const score = Object.keys(map).length + (map.cijena != null ? 2 : 0) + (map.model != null || map.tip != null ? 2 : 0);
      if (!najbolje || score > najbolje.score) najbolje = { red: i, map, score };
    }
    return najbolje && najbolje.score >= 4 ? najbolje : null;
  }

  function parsirajList(rows, izvor) {
    const z = nadjiZaglavlje(rows);
    const zapisi = [];
    if (!z) return zapisi;
    const zag = rows[z.red];
    for (let i = z.red + 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.every(c => c == null || c === '')) continue;
      const get = k => (z.map[k] != null ? r[z.map[k]] : null);
      const cijenaNovo = broj(get('cijena'));
      const tekstModel = [get('marka'), get('model'), z.map.tip !== z.map.model ? get('tip') : null]
        .filter(x => x != null && x !== '').join(' ');
      if (!tekstModel || !cijenaNovo) continue;
      zapisi.push({
        naziv: String(tekstModel).replace(/\s+/g, ' ').trim(),
        cijenaNovo,
        co2: broj(get('co2')),
        ppmvNovo: broj(get('ppmv')),
        kw: broj(get('kw')),
        ccm: broj(get('ccm')),
        gorivo: get('gorivo') != null ? String(get('gorivo')) : null,
        euro: get('euro') != null ? String(get('euro')) : null,
        sirovo: r.map((c, j) => (zag[j] ? `${zag[j]}: ` : '') + (c == null ? '' : c)).filter(x => !/:\s*$/.test(x)).join(' | '),
        izvor
      });
    }
    return zapisi;
  }

  // ---------------- Traženje modela ----------------

  function tokeni(s) {
    return normaliziraj(s)
      .replace(/(\d),(\d)/g, '$1.$2')
      .split(/[^a-z0-9.+]+/)
      .filter(t => t && t.length > 0 && !['the', 'mit', 'und', 'with'].includes(t));
  }

  /**
   * Bodovanje zapisa iz cjenika u odnosu na oglas.
   * oglas: {marka, model, naslov, kw, gorivo, ccm}
   */
  function bodovi(zapis, oglas) {
    const zt = new Set(tokeni(zapis.naziv));
    const modelTok = tokeni(oglas.model || '');
    const naslovTok = tokeni(oglas.naslov || '').filter(t => !tokeni(oglas.marka || '').includes(t));
    let b = 0;
    // model (npr. "golf", "3er" → "3", "a4") – ključno
    let modelPogodak = 0;
    for (const t of modelTok) if (zt.has(t)) modelPogodak++;
    if (modelTok.length) b += modelPogodak / modelTok.length * 40;
    // ostatak naslova (varijanta, motor, oprema)
    for (const t of new Set(naslovTok)) if (zt.has(t) && !modelTok.includes(t)) b += /^\d/.test(t) ? 6 : 4;
    // snaga
    if (oglas.kw && zapis.kw) {
      const d = Math.abs(oglas.kw - zapis.kw);
      b += d === 0 ? 30 : d <= 2 ? 22 : d <= 5 ? 8 : -15;
    }
    // gorivo
    if (oglas.gorivo && zapis.gorivo) {
      const a = root.UvoznikCalc ? root.UvoznikCalc.vrstaGoriva(oglas.gorivo) : oglas.gorivo;
      const c = root.UvoznikCalc ? root.UvoznikCalc.vrstaGoriva(zapis.gorivo) : zapis.gorivo;
      b += a === c ? 8 : -10;
    }
    if (oglas.ccm && zapis.ccm) b += Math.abs(oglas.ccm - zapis.ccm) <= 30 ? 6 : -4;
    return b;
  }

  function najboljiModeli(zapisi, oglas, n) {
    return zapisi
      .map(z => ({ z, b: bodovi(z, oglas) }))
      .filter(x => x.b > 0)
      .sort((a, b) => b.b - a.b)
      .slice(0, n || 8)
      .map(x => Object.assign({ bodovi: Math.round(x.b) }, x.z));
  }

  root.UvoznikMatch = {
    normaliziraj, kanonskaMarka, linkovi, jeExcel, nadjiMarku, datumKljuc, najnovijiPrvo,
    podmape, broj, nadjiZaglavlje, parsirajList, tokeni, bodovi, najboljiModeli
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
