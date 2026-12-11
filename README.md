# 🇭🇷 Uvoznik

Chrome/Edge ekstenzija koja na oglasima **mobile.de** i **AutoUncle** prikazuje koliko bi auto koštao
kad ga uvezete i registrirate u Hrvatskoj.

## Što radi

1. Na stranici oglasa iz oglasa izvuče marku, model, cijenu, prvu registraciju, kilometre, snagu (kW/KS), gorivo, CO2 i je li PDV iskaziv.
2. Ode na [stranicu Carinske uprave s cjenicima](https://carina.gov.hr/trosarinsko-postupanje/dodatne-informacije-o-trosarinama-i-posebnim-porezima/posebni-porez-na-motorna-vozila-3650/informativni-kalkulator-za-izracun-ppmv-a/prodajne-cijene-od-01-07-2013/4841),
   pronađe marku, uđe u **najnoviju mapu** (po datumu u nazivu, zatim po ID-u stranice), skine Excel cjenik(e) i pretraži ih.
3. Iz Excela uzme **cijenu vozila kao novog** i **CO2 emisiju** modela koji najbolje odgovara oglasu
   (bodovanje po nazivu modela/varijante, snazi u kW, gorivu, obujmu). Možete odabrati drugi red ili ručno pretražiti cjenik.
4. Izračuna:
   - PPMV (komponenta po cijeni novog + CO2 komponenta, × postotak za rabljeno prema starosti),
   - PDV u RH ako je vozilo "novo" (≤ 6 mj. ili ≤ 6000 km) ili kupujete na tvrtku,
   - prijevoz, ispitivanje vozila za uvoz (CVH),
   - **tehnički pregled + registraciju** i **obvezno (AO) osiguranje** procijenjeno po snazi motora.
5. Na popisu rezultata svaki oglas dobije gumb **🇭🇷 Cijena u RH**.

Cjenik se sprema lokalno (zadano 7 dana) pa je sljedeći oglas iste marke trenutan.

## Instalacija

1. Preuzmite repozitorij (ili ZIP) na računalo.
2. Chrome → `chrome://extensions` → uključite **Developer mode** → **Load unpacked** → odaberite mapu `uvoznik`.
3. Otvorite oglas na mobile.de ili AutoUncle – panel se pojavi dolje desno.

Postavke (ikona ekstenzije): fizička osoba / tvrtka, PDV zemlje prodavatelja, trošak prijevoza, bonus u AO osiguranju,
te napredno uređivanje svih tarifa (JSON).

## ⚠️ Točnost

- **Tablice PPMV-a** u `src/tarife.js` rekonstruirane su iz javnih opisa: prag od 26.544,56 €, stope od 3 % do 17 %,
  postoci za rabljena vozila 96 % → 65 % (2 god.) → 41,56 % (5 god.) → 22,66 % (10 god.). Međuvrijednosti i CO2 razredi
  su **procjena** – uskladite ih sa službenom Uredbom/Pravilnikom (Postavke → Napredno) i provjerite rezultat u službenom kalkulatoru.
- Ako Excel ima stupac s iznosom PPMV-a za novo vozilo, koristi se on (točnije od izračuna).
- Registracija i AO su okvirne procjene po kW; stvarna premija ovisi o osiguravatelju, mjestu i bonusu.
- Struktura stranica mobile.de/AutoUncle i Carinske uprave može se promijeniti – sve izvučene vrijednosti mogu se ispraviti u panelu.

## Razvoj

```
src/background.js  dohvat stranica Carinske uprave, Excel (SheetJS), cache
src/match.js       parsiranje linkova, najnovija mapa, zaglavlje Excela, traženje modela
src/extract.js     izvlačenje podataka iz oglasa (JSON-LD + tekst stranice)
src/calc.js        izračun troškova
src/tarife.js      zadane tarife i postavke
src/content.js     panel i gumbi na stranici
```

Testovi: `npm test`
