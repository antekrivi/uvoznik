/* Uvoznik – panel na stranici oglasa i gumbi na popisu rezultata. */
(function () {
  const C = globalThis.UvoznikCalc;
  const X = globalThis.UvoznikExtract;
  const M = globalThis.UvoznikMatch;
  const fmt = C.fmt;
  const KALKULATOR = 'https://carina.gov.hr/propisi-i-sporazumi/trosarinsko-postupanje/dodatne-informacije-o-trosarinama-i-posebnim-porezima/posebni-porez-na-motorna-vozila-3650/informativni-kalkulator-za-izracun-ppmv-a/4838';

  let host, shadow, stanje = null;

  function posalji(msg) {
    return new Promise(res => chrome.runtime.sendMessage(msg, r => res(r || { ok: false, greska: chrome.runtime.lastError && chrome.runtime.lastError.message })));
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function jeDetalj() {
    const u = location.href;
    if (/mobile\.de/.test(location.hostname)) return /details\.html|\/fahrzeuge\/details|\/auto-inserat\//.test(u);
    if (/autouncle/.test(location.hostname)) {
      if (document.querySelector('script[type="application/ld+json"]') && /"(Car|Vehicle)"/.test([...document.querySelectorAll('script[type="application/ld+json"]')].map(s => s.textContent).join(''))) return true;
      return /\/(cars|autos|gebrauchtwagen|auto|bil|biler|voitures?|coches|samochody)\/[^/]+-\w*\d+/i.test(location.pathname) && document.querySelectorAll('h1').length === 1 && !kartice().length;
    }
    return false;
  }

  // ---------------- Panel ----------------

  function osigurajPanel() {
    if (host) return;
    host = document.createElement('div');
    host.id = 'uvoznik-host';
    host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483646;';
    shadow = host.attachShadow({ mode: 'open' });
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = chrome.runtime.getURL('src/panel.css');
    shadow.appendChild(css);
    const root = document.createElement('div');
    root.className = 'uv';
    shadow.appendChild(root);
    document.documentElement.appendChild(host);
  }

  function polje(id, label, vrijednost, tip) {
    return `<label>${label}<input data-k="${id}" type="${tip || 'text'}" value="${esc(vrijednost)}"></label>`;
  }

  function render() {
    osigurajPanel();
    const root = shadow.querySelector('.uv');
    if (!stanje) { root.innerHTML = ''; return; }
    if (stanje.gumb && stanje.rezultat && !stanje.ppmvCeka) stanje.gumb.textContent = '🇭🇷 ' + fmt(stanje.rezultat.ukupno);
    const o = stanje.oglas;
    if (stanje.zatvoreno) {
      root.innerHTML = `<button class="fab" data-a="otvori">🇭🇷 ${stanje.rezultat ? fmt(stanje.rezultat.ukupno) : 'Uvoznik'}</button>`;
      return;
    }
    const r = stanje.rezultat;
    const odabrani = stanje.kandidati && stanje.kandidati[stanje.odabran];
    root.innerHTML = `
      <div class="panel">
        <div class="hdr"><b>🇭🇷 Uvoznik</b><span>
          <button data-a="osvjezi" title="Ponovno dohvati cjenik">↻</button>
          <button data-a="zatvori" title="Smanji">–</button></span></div>
        ${stanje.ucitava ? '<div class="info">Dohvaćam cjenik Carinske uprave… (prvi put za marku može potrajati 10–20 s)</div>' : ''}
        ${stanje.greska ? `<div class="err">${esc(stanje.greska)}</div>` : ''}
        ${stanje.ppmvCeka ? '<div class="info">Računam PPMV službenim kalkulatorom Carinske uprave…</div>' : ''}
        ${r ? `
          <div class="total">${fmt(r.ukupno)}<small>ukupno u RH, registrirano</small></div>
          <table>${r.stavke.map(s => `<tr><td>${esc(s.naziv)}${s.info ? `<div class="sub">${esc(s.info)}</div>` : ''}</td><td class="n">${fmt(s.iznos)}</td></tr>`).join('')}</table>
          ${r.upozorenja.map(u => `<div class="warn">⚠ ${esc(u)}</div>`).join('')}` : ''}

        <details ${stanje.kandidati && stanje.kandidati.length ? 'open' : ''}>
          <summary>Model iz cjenika ${stanje.cjenik ? `(${esc(stanje.cjenik.grupa)}, ${stanje.cjenik.ukupnoZapisa} redaka)` : ''}</summary>
          <div class="kand">
            ${(stanje.kandidati || []).map((k, i) => `
              <label class="k ${i === stanje.odabran ? 'sel' : ''}"><input type="radio" name="k" data-i="${i}" ${i === stanje.odabran ? 'checked' : ''}>
                <span><b>${esc(k.naziv)}</b>${k.puni && k.puni !== k.naziv ? `<br><i>${esc(k.puni)}</i>` : ''}<br>${k.kw ? k.kw + ' kW · ' : ''}${k.co2 ? k.co2 + ' g/km · ' : ''}${fmt(k.cijenaNovo)}${k.ppmvNovo ? ' · PPMV ' + fmt(k.ppmvNovo) : ''}${k.gorivo ? ' · ' + esc(k.gorivo) : ''}${k.vrijediOd ? ' · od ' + M.formatDatum(k.vrijediOd) : ''}${k.napomena ? `<br><span class="nap">${esc(k.napomena)}</span>` : ''}</span></label>`).join('')}
            <label class="k ${stanje.odabran === -1 ? 'sel' : ''}"><input type="radio" name="k" data-i="-1" ${stanje.odabran === -1 ? 'checked' : ''}><span>Bez cjenika (samo CO2 iz oglasa)</span></label>
          </div>
          <div class="row"><input data-k="upit" placeholder="Traži u cjeniku (npr. golf 1.5 tsi)"><button data-a="trazi">Traži</button></div>
          ${odabrani ? `<div class="sub raw">Cijena novog ${fmt(odabrani.cijenaNovo)}${odabrani.vrijediOd ? ` (vrijedi od ${M.formatDatum(odabrani.vrijediOd)})` : ''}, CO2 ${odabrani.co2 || '–'} g/km${odabrani.euro ? ', ' + esc(odabrani.euro) : ''}<br>Izvor: <a href="${esc(odabrani.izvor.url)}" target="_blank">${esc(odabrani.izvor.datoteka)}</a> · list ${esc(odabrani.izvor.list)}</div>` : ''}
          ${stanje.cjenik ? `<div class="sub">Cjenici: ${stanje.cjenik.datoteke.map(d => `<a href="${esc(d.url)}" target="_blank">${esc(d.naziv)}</a>`).join(', ')}</div>` : ''}
        </details>

        <details>
          <summary>Podaci iz oglasa (možete ispraviti)</summary>
          <div class="grid">
            ${polje('marka', 'Marka', o.marka)}
            ${polje('model', 'Model', o.model)}
            ${polje('naslov', 'Naziv/varijanta', o.naslov)}
            ${polje('cijena', 'Cijena €', o.cijena, 'number')}
            ${polje('prvaReg', 'Prva reg. (MM/GGGG)', o.prvaReg ? `${o.prvaReg.mjesec}/${o.prvaReg.godina}` : '')}
            ${polje('km', 'Kilometri', o.km, 'number')}
            ${polje('kw', 'Snaga kW', o.kw, 'number')}
            ${polje('co2', 'CO2 g/km (oglas)', o.co2, 'number')}
            ${polje('gorivo', 'Gorivo', o.gorivo)}
            <label class="chk"><input type="checkbox" data-k="pdvIskaziv" ${o.pdvIskaziv ? 'checked' : ''}> PDV iskaziv (MwSt. ausweisbar)</label>
          </div>
          <div class="row"><button data-a="primijeni">Primijeni i ponovno traži</button></div>
        </details>
        <div class="foot">${r && r.ppmv && r.ppmv.sluzbeni ? 'PPMV: službeni informativni kalkulator Carinske uprave (iznos u carinskom uredu može se razlikovati ovisno o opremi).' : 'PPMV je procjena – provjerite u <a href="' + KALKULATOR + '" target="_blank">službenom kalkulatoru</a>.'} Registracija i AO su procjene.</div>
      </div>`;
  }

  function kljucModela(m) {
    const o = stanje.oglas;
    return [m.cijenaNovo, m.co2 || o.co2, m.gorivo || o.gorivo, o.prvaReg ? o.prvaReg.mjesec + '/' + o.prvaReg.godina : ''].join('|');
  }

  /** PPMV preko službenog kalkulatora Carinske uprave (asinkrono; do tada se prikazuje procjena). */
  async function dohvatiSluzbeni(model, k) {
    stanje.sluzbeni[k] = { ceka: true };
    const r = await posalji({ tip: 'ppmv', model, oglas: stanje.oglas });
    stanje.sluzbeni[k] = r.ok ? r.rezultat : { greska: r.greska };
    preracunaj();
    render();
  }

  function preracunaj() {
    if (!stanje || !stanje.tarife) return;
    const model = stanje.odabran >= 0 && stanje.kandidati ? stanje.kandidati[stanje.odabran] : null;
    stanje.sluzbeni = stanje.sluzbeni || {};
    const k = model ? kljucModela(model) : null;
    const sl = k ? stanje.sluzbeni[k] : null;
    stanje.ppmvCeka = !!(sl && sl.ceka);
    stanje.rezultat = C.izracunaj(stanje.oglas, model || null, stanje.tarife, stanje.postavke, undefined, sl && !sl.ceka ? sl : null);
    if (model && !sl) { dohvatiSluzbeni(model, k); stanje.ppmvCeka = true; }
  }

  async function pokreni(oglas, osvjezi) {
    stanje = Object.assign(stanje || {}, { oglas, ucitava: true, greska: null, zatvoreno: false });
    render();
    if (!oglas.marka) {
      const p = await posalji({ tip: 'postavke' });
      Object.assign(stanje, { ucitava: false, greska: 'Marka nije prepoznata – upišite je pod "Podaci iz oglasa".', kandidati: [], odabran: -1, postavke: p.postavke, tarife: p.tarife });
      preracunaj(); render(); return;
    }
    const r = await posalji({ tip: 'trazi', oglas, osvjezi });
    stanje.ucitava = false;
    if (!r.ok) {
      const p = await posalji({ tip: 'postavke' });
      Object.assign(stanje, { greska: r.greska, kandidati: [], odabran: -1, postavke: p.postavke, tarife: p.tarife });
    } else {
      Object.assign(stanje, { cjenik: r.cjenik, kandidati: r.kandidati, odabran: r.kandidati.length ? 0 : -1, postavke: r.postavke, tarife: r.tarife });
    }
    preracunaj();
    render();
  }

  function procitajPolja() {
    const o = Object.assign({}, stanje.oglas);
    shadow.querySelectorAll('[data-k]').forEach(el => {
      const k = el.dataset.k;
      if (k === 'upit') return;
      if (el.type === 'checkbox') o[k] = el.checked;
      else if (k === 'prvaReg') o.prvaReg = X.parsirajDatum(el.value);
      else if (el.type === 'number') o[k] = el.value === '' ? null : +el.value;
      else o[k] = el.value;
    });
    return o;
  }

  function naKlik(e) {
    const t = e.composedPath()[0];
    const a = t.closest && t.closest('[data-a]');
    if (t.matches && t.matches('input[type=radio][data-i]')) {
      stanje.odabran = +t.dataset.i; preracunaj(); render(); return;
    }
    if (!a) return;
    const akcija = a.dataset.a;
    if (akcija === 'zatvori') { stanje.zatvoreno = true; render(); }
    else if (akcija === 'otvori') { stanje.zatvoreno = false; render(); }
    else if (akcija === 'osvjezi') pokreni(stanje.oglas, true);
    else if (akcija === 'primijeni') pokreni(procitajPolja(), false);
    else if (akcija === 'trazi') {
      const upit = shadow.querySelector('[data-k=upit]').value;
      posalji({ tip: 'pretrazi', oglas: stanje.oglas, upit }).then(r => {
        if (r.ok) { stanje.kandidati = r.kandidati; stanje.odabran = r.kandidati.length ? 0 : -1; preracunaj(); render(); }
        else { stanje.greska = r.greska; render(); }
      });
    }
  }

  // ---------------- Popis rezultata ----------------

  function kartice() {
    const sel = /mobile\.de/.test(location.hostname)
      ? 'a[href*="details.html"], a[href*="/fahrzeuge/details"], a[href*="/auto-inserat/"]'
      : 'a[href]';
    const out = new Set();
    for (const a of document.querySelectorAll(sel)) {
      if (a.closest('#uvoznik-host')) continue;
      let el = a, n = 0;
      while (el && n < 8) {
        const t = el.innerText || '';
        if (t.length > 1500) break;
        if (/€/.test(t) && /\d\s*(kW|PS|hp|KS)\b/i.test(t) && /\d\s*km\b/i.test(t)) { out.add(el); break; }
        el = el.parentElement; n++;
      }
    }
    // ukloni ugniježđene
    return [...out].filter(el => ![...out].some(o => o !== el && o.contains(el)));
  }

  function oznaciKartice() {
    if (jeDetalj()) return;
    for (const k of kartice()) {
      if (k.querySelector('.uvoznik-btn')) continue;
      const b = document.createElement('button');
      b.className = 'uvoznik-btn';
      b.textContent = '🇭🇷 Cijena u RH';
      b.style.cssText = 'all:initial;font:600 12px system-ui,sans-serif;background:#0b5;color:#fff;border-radius:6px;padding:4px 8px;cursor:pointer;margin:4px;display:inline-block;position:relative;z-index:5;';
      b.addEventListener('click', ev => {
        ev.preventDefault(); ev.stopPropagation();
        const oglas = X.izvuciKarticu(k.innerText);
        if (stanje) stanje.gumb = b; else stanje = { gumb: b };
        pokreni(oglas, false);
      }, true);
      k.appendChild(b);
    }
  }

  // ---------------- Pokretanje ----------------

  let zadnjiUrl = null;
  function provjeri() {
    if (location.href !== zadnjiUrl) {
      zadnjiUrl = location.href;
      if (jeDetalj()) {
        setTimeout(() => {
          const oglas = X.izvuciOglas(document);
          if (oglas.marka || oglas.kw || oglas.cijena) pokreni(oglas, false);
        }, 1200);
      } else if (stanje) {
        stanje.zatvoreno = true; render();
      }
    }
    oznaciKartice();
  }

  osigurajPanel();
  shadow.addEventListener('click', naKlik);
  provjeri();
  setInterval(provjeri, 2000);
})();
