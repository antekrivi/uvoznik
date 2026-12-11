const { DEFAULT_POSTAVKE, DEFAULT_TARIFE } = globalThis.UvoznikTarife;
const $ = id => document.getElementById(id);
const poruka = (t, ok = true) => { $('poruka').textContent = t; $('poruka').className = ok ? 'ok' : 'err'; };

async function ucitaj() {
  const { postavke, tarife } = await chrome.storage.local.get(['postavke', 'tarife']);
  const p = Object.assign({}, DEFAULT_POSTAVKE, postavke || {});
  $('kupac').value = p.kupac;
  $('pdvZemlje').value = +(p.pdvZemlje * 100).toFixed(2);
  $('prijevoz').value = p.prijevoz;
  $('aoPopust').value = Math.round(p.aoPopust * 100);
  $('cacheDana').value = p.cacheDana;
  $('tarife').value = JSON.stringify(Object.assign({}, DEFAULT_TARIFE, tarife || {}), null, 2);
}

$('spremi').onclick = async () => {
  await chrome.storage.local.set({ postavke: {
    kupac: $('kupac').value,
    pdvZemlje: +$('pdvZemlje').value / 100,
    prijevoz: +$('prijevoz').value,
    aoPopust: Math.min(0.5, Math.max(0, +$('aoPopust').value / 100)),
    cacheDana: +$('cacheDana').value
  } });
  poruka('Spremljeno. Osvježite stranicu oglasa.');
};
$('ocisti').onclick = () => chrome.runtime.sendMessage({ tip: 'ocistiCache' }, () => poruka('Cjenici obrisani.'));
$('spremiTarife').onclick = async () => {
  try { await chrome.storage.local.set({ tarife: JSON.parse($('tarife').value) }); poruka('Tarife spremljene.'); }
  catch (e) { poruka('Neispravan JSON: ' + e.message, false); }
};
$('resetTarife').onclick = async () => { await chrome.storage.local.remove('tarife'); await ucitaj(); poruka('Vraćene zadane tarife.'); };
ucitaj();
