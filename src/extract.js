/* Uvoznik – izvlačenje podataka iz oglasa (mobile.de, AutoUncle). */
(function (root) {
  const MARKE = [
    'Alfa Romeo', 'Aston Martin', 'Audi', 'Bentley', 'BMW', 'BYD', 'Cadillac', 'Chevrolet', 'Chrysler',
    'Citroën', 'Citroen', 'Cupra', 'Dacia', 'Daewoo', 'Dodge', 'DS Automobiles', 'DS', 'Ferrari', 'Fiat', 'Ford',
    'Genesis', 'Honda', 'Hyundai', 'Infiniti', 'Isuzu', 'Iveco', 'Jaguar', 'Jeep', 'Kia', 'Lada',
    'Lamborghini', 'Lancia', 'Land Rover', 'Lexus', 'Lotus', 'Lynk & Co', 'Maserati', 'Mazda', 'McLaren',
    'Mercedes-Benz', 'Mercedes', 'MG', 'MINI', 'Mitsubishi', 'Nissan', 'Opel', 'Peugeot', 'Polestar',
    'Porsche', 'Renault', 'Rolls-Royce', 'Saab', 'SEAT', 'Škoda', 'Skoda', 'Smart', 'SsangYong', 'KGM',
    'Subaru', 'Suzuki', 'Tesla', 'Toyota', 'Volkswagen', 'VW', 'Volvo'
  ];

  const LABELE = {
    prvaReg: /^(erstzulassung|first registration|ez|1\.? ?registracija|prva registracija|registration|year)\b/i,
    km: /^(kilometerstand|mileage|kilometri|km-stand|kilometres|odometer)\b/i,
    snaga: /^(leistung|power|snaga|motorleistung)\b/i,
    gorivo: /^(kraftstoffart|kraftstoff|fuel|fuel type|gorivo)\b/i,
    co2: /^(co[₂2][- ]?emission\w*|co[₂2]|co2 emissions?)/i,
    ccm: /^(hubraum|cubic capacity|engine size|obujam)\b/i,
    euro: /^(schadstoffklasse|emission class|emissionsklasse|euro)/i,
    pdv: /mwst|vat|ust\./i
  };

  function broj(s) {
    if (s == null) return null;
    const m = /(\d{1,3}(?:[.,\s  ]\d{3})+|\d+)/.exec(String(s));
    return m ? parseInt(m[1].replace(/[.,\s  ]/g, ''), 10) : null;
  }

  function parsirajDatum(s) {
    if (!s) return null;
    let m = /(\d{1,2})\s*[/.\-]\s*(\d{4})/.exec(s);
    if (m) return { mjesec: +m[1], godina: +m[2] };
    m = /(\d{4})-(\d{2})(?:-\d{2})?/.exec(s);
    if (m) return { mjesec: +m[2], godina: +m[1] };
    m = /\b(19\d{2}|20\d{2})\b/.exec(s);
    if (m) return { mjesec: 6, godina: +m[1] };
    return null;
  }

  function parsirajSnagu(s) {
    if (!s) return null;
    let m = /(\d{2,4})\s*kW/i.exec(s);
    if (m) return +m[1];
    m = /(\d{2,4})\s*(PS|hp|KS|CV|ch|HK)\b/i.exec(s);
    if (m) return Math.round(+m[1] / 1.35962);
    return null;
  }

  function nadjiMarku(tekst) {
    const t = (tekst || '').trim();
    const sort = MARKE.slice().sort((a, b) => b.length - a.length);
    for (const mk of sort) {
      const re = new RegExp('(^|\\s)' + mk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(\\s|$)', 'i');
      const m = re.exec(t);
      if (m && m.index < 20) {
        const ostatak = t.slice(m.index + m[0].length).trim();
        return { marka: mk, ostatak };
      }
    }
    return null;
  }

  /** Iz redaka teksta stranice (label/vrijednost) izvuci podatke. */
  function izTeksta(linije) {
    const r = {};
    const vrijednost = (i, re) => {
      const l = linije[i];
      const ist = l.replace(re, '').replace(/^[\s:]+/, '').trim();
      if (ist && ist.length < 60 && /\d|[a-z]{3}/i.test(ist.replace(/\((komb|comb|kombiniert|combined)\.?\)/i, ''))) return ist;
      for (let j = i + 1; j < Math.min(i + 3, linije.length); j++) if (linije[j].trim()) return linije[j].trim();
      return null;
    };
    for (let i = 0; i < linije.length; i++) {
      const l = linije[i].trim();
      if (!l || l.length > 80) continue;
      for (const [k, re] of Object.entries(LABELE)) {
        if (k === 'pdv' || r[k] != null || !re.test(l)) continue;
        const v = vrijednost(i, re);
        if (!v) continue;
        if (k === 'prvaReg') { const d = parsirajDatum(v); if (d) r.prvaReg = d; }
        else if (k === 'km') { const n = broj(v); if (n != null && /km/i.test(v + l)) r.km = n; }
        else if (k === 'snaga') { const n = parsirajSnagu(v); if (n) r.kw = n; }
        else if (k === 'co2') { const m = /(\d{1,3}(?:[.,]\d+)?)\s*g\s*\/\s*km/i.exec(v); if (m) r.co2 = Math.round(parseFloat(m[1].replace(',', '.'))); }
        else if (k === 'ccm') { const n = broj(v); if (n && n > 500 && n < 9000) r.ccm = n; }
        else if (k === 'gorivo') r.gorivo = v;
        else if (k === 'euro') r.euro = v;
      }
    }
    const sve = linije.join('\n');
    if (r.kw == null) r.kw = parsirajSnagu((/\d{2,4}\s*kW\s*\(\d{2,4}\s*(PS|hp|KS)\)/i.exec(sve) || [])[0]);
    if (r.co2 == null) {
      const m = /CO[₂2][^\n]{0,40}?(\d{2,3})\s*g\s*\/\s*km/i.exec(sve);
      if (m) r.co2 = +m[1];
    }
    if (r.prvaReg == null) {
      const m = /\b(EZ|Erstzulassung|First registration)\s*:?\s*(\d{1,2}\/\d{4})/i.exec(sve);
      if (m) r.prvaReg = parsirajDatum(m[2]);
    }
    if (r.km == null) {
      const m = /(\d{1,3}(?:[.,  ]\d{3})+|\d{1,6})\s*km\b(?!\s*\/)/i.exec(sve);
      if (m) r.km = broj(m[1]);
    }
    r.pdvIskaziv = /MwSt\.?\s*ausweisbar|VAT deductible|Mehrwertsteuer ausweisbar|USt\.? ausweisbar|Netto/i.test(sve);
    return r;
  }

  function izJsonLd(dokument) {
    const out = {};
    for (const s of dokument.querySelectorAll('script[type="application/ld+json"]')) {
      let data; try { data = JSON.parse(s.textContent); } catch (e) { continue; }
      const lista = [].concat(data['@graph'] || data);
      for (const d of lista) {
        if (!d || typeof d !== 'object') continue;
        const tip = [].concat(d['@type'] || []).join(' ');
        if (!/car|vehicle|product|offer/i.test(tip)) continue;
        const marka = d.brand && (d.brand.name || d.brand) || d.manufacturer && (d.manufacturer.name || d.manufacturer);
        if (marka && typeof marka === 'string') out.marka = out.marka || marka;
        if (d.model && typeof d.model === 'string') out.model = out.model || d.model;
        if (d.name) out.naslov = out.naslov || d.name;
        const ponuda = [].concat(d.offers || [])[0];
        const cijena = ponuda && (ponuda.price || (ponuda.priceSpecification && ponuda.priceSpecification.price));
        if (cijena) out.cijena = out.cijena || +String(cijena).replace(/[^\d.]/g, '');
        if (d.mileageFromOdometer) out.km = out.km || broj(d.mileageFromOdometer.value || d.mileageFromOdometer);
        if (d.dateVehicleFirstRegistered) out.prvaReg = out.prvaReg || parsirajDatum(d.dateVehicleFirstRegistered);
        if (d.productionDate && !out.prvaReg) out.prvaReg = parsirajDatum(String(d.productionDate));
        if (d.fuelType) out.gorivo = out.gorivo || d.fuelType;
        const motor = [].concat(d.vehicleEngine || [])[0];
        if (motor) {
          const p = [].concat(motor.enginePower || [])[0];
          if (p && p.value) out.kw = out.kw || (/kw|kwt/i.test(p.unitCode || p.unitText || '') ? +p.value : Math.round(+p.value / 1.35962));
          if (motor.fuelType && !out.gorivo) out.gorivo = motor.fuelType;
        }
        if (d.emissionsCO2) out.co2 = out.co2 || +d.emissionsCO2;
      }
    }
    return out;
  }

  function cijenaIzTeksta(tekst) {
    const m = /(?:€\s*(\d{1,3}(?:[.,  ]\d{3})+|\d{4,6}))|(?:(\d{1,3}(?:[.,  ]\d{3})+|\d{4,6})\s*(?:,-\s*)?€)/.exec(tekst);
    return m ? broj(m[1] || m[2]) : null;
  }

  /** Kompletno izvlačenje s trenutne stranice detalja oglasa. */
  function izvuciOglas(dokument) {
    const ld = izJsonLd(dokument);
    const h1 = dokument.querySelector('h1');
    const naslov = ((h1 && h1.innerText) || ld.naslov || (dokument.querySelector('meta[property="og:title"]') || {}).content || dokument.title || '').trim();
    const linije = (dokument.body.innerText || '').split('\n');
    const tx = izTeksta(linije);

    let cijena = ld.cijena;
    if (!cijena) {
      const el = dokument.querySelector('[data-testid*="price" i], [class*="price" i], [class*="Price"]');
      cijena = cijenaIzTeksta(el ? el.innerText : '') || cijenaIzTeksta(linije.slice(0, 200).join(' '));
    }
    const pm = nadjiMarku(ld.marka ? ld.marka + ' ' + (ld.model || '') : naslov) || nadjiMarku(naslov);
    const marka = (pm && pm.marka) || ld.marka || '';
    let model = ld.model || (pm ? pm.ostatak.split(/\s+/).slice(0, 2).join(' ') : '');
    if (!ld.model && pm) {
      // prvi token modela (npr. "Golf", "X5", "A4", "3er" → "3")
      const prvi = pm.ostatak.split(/\s+/)[0] || '';
      model = prvi.replace(/er$/i, '').replace(/-Klasse$|-Class$/i, '') || model;
    }

    return Object.assign({}, tx, {
      marka, model, naslov,
      cijena: cijena || null,
      km: ld.km != null ? ld.km : tx.km,
      prvaReg: ld.prvaReg || tx.prvaReg,
      kw: ld.kw || tx.kw,
      gorivo: tx.gorivo || ld.gorivo,
      co2: tx.co2 || ld.co2 || null
    });
  }

  /** Brzo izvlačenje iz teksta kartice u popisu rezultata. */
  function izvuciKarticu(tekst) {
    const linije = tekst.split('\n').map(l => l.trim()).filter(Boolean);
    const tx = izTeksta(linije);
    const naslovLinija = linije.find(l => nadjiMarku(l)) || linije[0] || '';
    const pm = nadjiMarku(naslovLinija);
    const prvi = pm ? (pm.ostatak.split(/\s+/)[0] || '') : '';
    return Object.assign({}, tx, {
      naslov: naslovLinija,
      marka: pm ? pm.marka : '',
      model: prvi.replace(/er$/i, ''),
      cijena: cijenaIzTeksta(tekst)
    });
  }

  root.UvoznikExtract = { izvuciOglas, izvuciKarticu, izTeksta, parsirajDatum, parsirajSnagu, nadjiMarku, cijenaIzTeksta, broj };
})(typeof globalThis !== 'undefined' ? globalThis : this);
