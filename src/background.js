/* Uvoznik – pozadinski servis: dohvaća cjenike Carinske uprave i traži model. */
// Chrome: servisni radnik → učitaj ovisnosti ovdje.
// Firefox: pozadinska stranica → ovisnosti su već učitane preko "background.scripts" u manifestu.
if (typeof importScripts === 'function' && !self.UvoznikCarina) {
  importScripts('../lib/xlsx.full.min.js', 'tarife.js', 'calc.js', 'match.js', 'carina.js');
}

const M = self.UvoznikMatch;
const memorija = new Map();

const env = {
  XLSX: self.XLSX,
  async dohvatiTekst(url) {
    const r = await fetch(url, { credentials: 'omit' });
    if (!r.ok) throw new Error(`HTTP ${r.status} za ${url}`);
    return r.text();
  },
  async dohvatiBinarno(url) {
    const r = await fetch(url, { credentials: 'omit' });
    if (!r.ok) throw new Error(`HTTP ${r.status} za ${url}`);
    return r.arrayBuffer();
  },
  async posaljiFormu(url, polja) {
    const r = await fetch(url, { method: 'POST', credentials: 'omit', body: new URLSearchParams(polja) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.text();
  },
  spremiste: {
    async get(k) {
      if (memorija.has(k)) return memorija.get(k);
      const v = (await chrome.storage.local.get(k))[k];
      if (v) memorija.set(k, v);
      return v;
    },
    async set(k, v) {
      memorija.set(k, v);
      await chrome.storage.local.set({ [k]: v });
    }
  }
};

async function postavke() {
  const { postavke: p, tarife: t } = await chrome.storage.local.get(['postavke', 'tarife']);
  return {
    postavke: Object.assign({}, self.UvoznikTarife.DEFAULT_POSTAVKE, p || {}),
    // spremljene tarife starije verzije (procjena iz v0.1) se zanemaruju
    tarife: Object.assign({}, self.UvoznikTarife.DEFAULT_TARIFE,
      t && t.verzija === self.UvoznikTarife.DEFAULT_TARIFE.verzija ? t : {})
  };
}

async function cjenik(oglas) {
  const { postavke: p } = await postavke();
  return self.UvoznikCarina.zapisiZaMarku(env, oglas.marka, M.datumPrveReg(oglas), { cacheDana: p.cacheDana });
}

function opisCjenika(c) {
  return {
    grupa: c.grupa, url: c.url, ukupnoZapisa: c.zapisi.length,
    datoteke: c.datoteke.map(d => ({ url: d.href, naziv: d.tekst, datum: d.datum }))
  };
}

chrome.runtime.onMessage.addListener((msg, sender, odgovori) => {
  (async () => {
    if (msg.tip === 'trazi') {
      const c = await cjenik(msg.oglas);
      const { postavke: p, tarife: t } = await postavke();
      return { ok: true, cjenik: opisCjenika(c), kandidati: M.najboljiModeli(c.zapisi, msg.oglas, 10), postavke: p, tarife: t };
    }
    if (msg.tip === 'pretrazi') {
      const c = await cjenik(msg.oglas);
      const q = M.tokeni(msg.upit);
      const filtrirani = c.zapisi.filter(z => {
        const t = M.tokeni(z.naziv + ' ' + (z.puni || '') + ' ' + (z.kw || '')).join(' ');
        return q.every(x => t.includes(x));
      });
      // ista logika datuma kao kod automatskog traženja; svi rezultati pretrage ostaju u popisu
      return { ok: true, kandidati: M.najboljiModeli(filtrirani, msg.oglas, 30, { svi: true }) };
    }
    if (msg.tip === 'ppmv') {
      const m = msg.model || {};
      return { ok: true, rezultat: await self.UvoznikCarina.sluzbeniPpmv(env, {
        cijenaNovo: m.cijenaNovo, co2: m.co2 || msg.oglas.co2, gorivo: m.gorivo || msg.oglas.gorivo, prvaReg: msg.oglas.prvaReg
      }) };
    }
    if (msg.tip === 'postavke') {
      const { postavke: p, tarife: t } = await postavke();
      return { ok: true, postavke: p, tarife: t };
    }
    if (msg.tip === 'ocistiCache') {
      memorija.clear();
      const sve = await chrome.storage.local.get(null);
      await chrome.storage.local.remove(Object.keys(sve).filter(k => /^(idx|naj|na|xl|sl|cjenik):/.test(k)));
      return { ok: true };
    }
    return { ok: false, greska: 'Nepoznata poruka' };
  })().then(odgovori, e => odgovori({ ok: false, greska: String(e.message || e) }));
  return true;
});
