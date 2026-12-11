# 🇭🇷 Uvoznik

Ekstenzija za Chrome, Edge i Firefox koja na oglasima **mobile.de** i **AutoUncle** prikazuje koliko bi auto koštao
kad ga uvezete i registrirate u Hrvatskoj.

## Što radi

1. Na stranici oglasa iz oglasa izvuče marku, model, cijenu, prvu registraciju, kilometre, snagu (kW/KS), gorivo, CO2 i je li PDV iskaziv.
2. Ode na [stranicu Carinske uprave s cjenicima](https://carina.gov.hr/trosarinsko-postupanje/dodatne-informacije-o-trosarinama-i-posebnim-porezima/posebni-porez-na-motorna-vozila-3650/informativni-kalkulator-za-izracun-ppmv-a/prodajne-cijene-od-01-07-2013/4841),
   pronađe marku (i kad je u grupi, npr. „AUDI, PORSCHE, SEAT, ŠKODA, VOLKSWAGEN, CUPRA”), uđe u mapu najnovije godine,
   prođe sve stranice popisa i skine **najnoviji Excel cjenik** (iz njega čita samo list tražene marke).
3. U Excelu traži model s oglasa (naziv, varijanta, karoserija – npr. Variant/Touring/Combi, pogon, snaga u kW, gorivo, obujam)
   i uzme **cijenu vozila kao novog** i **CO2 emisiju**. Ako ista izvedba ima više cijena kroz vrijeme (stupac „VRIJEDI OD”),
   uzima se cijena koja je vrijedila **na dan prve registracije** – tako to traži i zakon. Ako najnoviji cjenik ne pokriva
   to razdoblje (npr. BMW, Mercedes, Toyota objavljuju samo aktualnu ponudu), dodatno se skine cjenik važeći na taj datum.
   Stare cijene u kunama preračunavaju se po 7,5345. Možete odabrati drugi red ili ručno pretražiti cjenik.
4. Izračuna:
   - **PPMV preko službenog informativnog kalkulatora Carinske uprave** (cijena novog i CO2 iz cjenika, gorivo, datum prve
     registracije) – isti izračun kao na carina.gov.hr, s tablicama važećim na dan prve registracije i postotkom iz Tablice 1 Pravilnika,
   - PDV u RH ako je vozilo "novo" (≤ 6 mj. ili ≤ 6000 km) ili kupujete na tvrtku,
   - prijevoz, ispitivanje vozila za uvoz (CVH),
   - **tehnički pregled + registraciju** i **obvezno (AO) osiguranje** procijenjeno po snazi motora.
5. Na popisu rezultata svaki oglas dobije gumb **🇭🇷 Cijena u RH**.

Cjenik se sprema lokalno (zadano 7 dana). Prvo učitavanje marke traje 5–15 s (VW grupa ima Excel od ~7 MB), sljedeći oglasi su trenutni.

Provjereno na stvarnim cjenicima carine (prosinac 2026.): VW, Škoda, Audi, BMW, Mercedes-Benz, Peugeot, Renault, Dacia, Hyundai, Ford, Toyota.
Formati Excela razlikuju se po uvozniku; parser prepoznaje stupce po zaglavlju, pa ako neka marka ne radi, javite naziv datoteke.

## Instalacija

**Chrome / Edge / Brave**
1. Raspakirajte `uvoznik.zip` (ili preuzmite repozitorij).
2. `chrome://extensions` → uključite **Developer mode** → **Load unpacked** → odaberite mapu.

**Firefox (140+)**
- Brzo (do zatvaranja Firefoxa): `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → odaberite `manifest.json` (ili `uvoznik.zip`).
- Trajno: običan Firefox instalira samo potpisane dodatke. Besplatno potpisivanje bez objave: na
  [addons.mozilla.org/developers](https://addons.mozilla.org/developers/) → *Submit a New Add-on* → *On your own*, učitajte ZIP i
  dobit ćete potpisani `.xpi`. Druga mogućnost: Firefox Developer Edition / Nightly s `xpinstall.signatures.required = false` u `about:config`.
- Ako panel javi grešku pri dohvaćanju cjenika: `about:addons` → Uvoznik → *Dopuštenja* → uključite pristup stranicama (carina.gov.hr).
- Radi i na Firefoxu za Android (142+), nakon potpisivanja.

Zatim otvorite oglas na mobile.de ili AutoUncle – panel se pojavi dolje desno.

Postavke (ikona ekstenzije): fizička osoba / tvrtka, PDV zemlje prodavatelja, trošak prijevoza, bonus u AO osiguranju,
te napredno uređivanje svih tarifa (JSON).

## ⚠️ Točnost

- **PPMV** računa službeni informativni kalkulator Carinske uprave. U carinskom uredu iznos se može razlikovati jer se vozilo
  „individualizira” prema stvarnoj opremi – zato je važno da je u panelu odabran točan red iz cjenika (oprema, mjenjač, karoserija).
- Ako kalkulator nije dostupan, koristi se rezervni izračun po tablicama u `src/tarife.js` (očitane iz službenog kalkulatora
  u prosincu 2026.; za vozila registrirana prije 2023. stvarne tablice su bile drugačije pa procjena može odstupati).
- Nije uključeno umanjenje za plug-in hibride (po dosegu na struju), kampere i vozila sa 7+1/8+1 sjedala.
- Registracija i AO su okvirne procjene po kW; stvarna premija ovisi o osiguravatelju, mjestu i bonusu.
- Struktura stranica mobile.de/AutoUncle i Carinske uprave može se promijeniti – sve izvučene vrijednosti mogu se ispraviti u panelu.

## Razvoj

```
src/background.js  servisni radnik ekstenzije (poruke, fetch, chrome.storage)
src/carina.js      navigacija carina.gov.hr: marka → godina → paginacija → Excel, odabir lista
src/match.js       parsiranje linkova i Excela (više formata), traženje modela, cijena po datumu
src/extract.js     izvlačenje podataka iz oglasa (JSON-LD + tekst stranice)
src/calc.js        izračun troškova
src/tarife.js      zadane tarife i postavke
src/content.js     panel i gumbi na stranici
```

Testovi: `npm test`
