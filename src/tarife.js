/*
 * Uvoznik – tarife i procjene.
 *
 * SVE vrijednosti ovdje mogu se pregaziti u postavkama ekstenzije (Options → "Napredno: tarife (JSON)").
 *
 * VAŽNO: tablice PPMV-a (prodajna cijena, CO2, postotak vrijednosti rabljenog vozila)
 * rekonstruirane su iz javno dostupnih opisa (prag 26.544,56 €, stope od 3 % do 17 %,
 * postoci 96 % → 65 % (2 g.) → 41,56 % (5 g.) → 22,66 % (10 g.)). Međuvrijednosti su
 * procjena. Prije kupnje provjerite iznos službenim kalkulatorom Carinske uprave.
 */
(function (root) {
  const DEFAULT_TARIFE = {
    verzija: 1,

    // Granični razredi prodajne cijene novog vozila (EUR, s PDV-om, bez PPMV-a).
    // Stopa se primjenjuje na dio cijene unutar razreda (fiksni iznosi računaju se kumulativno).
    ppmvCijena: [
      { od: 0, do: 26544.56, stopa: 0 },
      { od: 26544.56, do: 33180.70, stopa: 0.03 },
      { od: 33180.70, do: 39816.84, stopa: 0.05 },
      { od: 39816.84, do: 53089.12, stopa: 0.07 },
      { od: 53089.12, do: 66361.40, stopa: 0.09 },
      { od: 66361.40, do: 79633.69, stopa: 0.11 },
      { od: 79633.69, do: null, stopa: 0.17 }
    ],

    // CO2 komponenta (WLTP, g/km): € po gramu unutar razreda (kumulativno).
    ppmvCo2: {
      benzin: [
        { od: 0, do: 95, eurPoG: 0 },
        { od: 95, do: 120, eurPoG: 5 },
        { od: 120, do: 140, eurPoG: 15 },
        { od: 140, do: 155, eurPoG: 35 },
        { od: 155, do: 170, eurPoG: 50 },
        { od: 170, do: 190, eurPoG: 90 },
        { od: 190, do: 220, eurPoG: 130 },
        { od: 220, do: 250, eurPoG: 170 },
        { od: 250, do: null, eurPoG: 210 }
      ],
      dizel: [
        { od: 0, do: 85, eurPoG: 0 },
        { od: 85, do: 110, eurPoG: 8 },
        { od: 110, do: 130, eurPoG: 20 },
        { od: 130, do: 145, eurPoG: 45 },
        { od: 145, do: 160, eurPoG: 65 },
        { od: 160, do: 180, eurPoG: 110 },
        { od: 180, do: 210, eurPoG: 160 },
        { od: 210, do: 240, eurPoG: 200 },
        { od: 240, do: null, eurPoG: 250 }
      ]
    },

    // Postotak PPMV-a novog vozila koji se plaća za rabljeno, po mjesecima od prve registracije.
    // Točke se linearno interpoliraju.
    postotakRabljeno: [
      [0, 96], [1, 93], [2, 90], [3, 88], [4, 86], [5, 84], [6, 83], [7, 81],
      [12, 76], [24, 65], [36, 55], [48, 48], [60, 41.56], [84, 32],
      [120, 22.66], [180, 14], [240, 10.32]
    ],

    // Jednokratno: ispitivanje vozila / provjera sukladnosti pri uvozu (CVH) – procjena.
    homologacija: 150,

    // Tehnički pregled + prva registracija (pregled, naknada za ceste, porez na cestovna
    // vozila, ekološka naknada, tablice, prometna) – procjena po snazi (kW, gornja granica).
    registracijaPoKw: [
      [55, 150], [70, 180], [85, 210], [100, 240], [130, 290],
      [160, 350], [200, 420], [null, 500]
    ],

    // Obvezno osiguranje (AO), godišnje, osnovna premija prije bonusa – procjena po kW.
    aoPoKw: [
      [44, 230], [55, 260], [66, 290], [77, 320], [88, 350], [100, 380],
      [110, 410], [130, 450], [150, 500], [200, 580], [null, 680]
    ],

    pdvHr: 0.25
  };

  const DEFAULT_POSTAVKE = {
    kupac: 'privatno',        // 'privatno' | 'tvrtka'
    pdvZemlje: 0.19,          // PDV zemlje prodavatelja (DE 19 %)
    prijevoz: 400,            // € – šleper / izvozne tablice / gorivo
    aoPopust: 0,              // 0–0.5 (bonus u AO)
    cacheDana: 7
  };

  root.UvoznikTarife = { DEFAULT_TARIFE, DEFAULT_POSTAVKE };
})(typeof globalThis !== 'undefined' ? globalThis : this);
