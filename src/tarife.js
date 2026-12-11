/*
 * Uvoznik – tarife i procjene.
 *
 * PPMV se primarno računa SLUŽBENIM informativnim kalkulatorom Carinske uprave (src/carina.js),
 * koji primjenjuje tablice važeće na dan prve registracije. Tablice ispod koriste se samo kao
 * rezerva (kad kalkulator nije dostupan). Očitane su iz službenog kalkulatora u prosincu 2026.
 * i vrijede za vozila čija je prva registracija u razdoblju njihove primjene (WLTP, od 2023. u EUR);
 * za starija vozila stvarni iznos može se razlikovati.
 *
 * Sve vrijednosti mogu se pregaziti u postavkama ekstenzije (Options → "Napredno: tarife (JSON)").
 */
(function (root) {
  const DEFAULT_TARIFE = {
    verzija: 2,

    // Vrijednosna komponenta: prodajna cijena novog vozila (EUR, s PDV-om, bez PPMV-a).
    // Iznos = fiksno + stopa × (cijena − od), za od < cijena ≤ do.
    ppmvCijena: [
      { od: 0, do: 26544.56, fiksno: 0, stopa: 0 },
      { od: 26544.56, do: 33180.70, fiksno: 398.17, stopa: 0.03 },
      { od: 33180.70, do: 39816.84, fiksno: 597.25, stopa: 0.05 },
      { od: 39816.84, do: 46452.98, fiksno: 929.06, stopa: 0.07 },
      { od: 46452.98, do: 53089.12, fiksno: 1393.59, stopa: 0.09 },
      { od: 53089.12, do: 59725.26, fiksno: 1990.84, stopa: 0.11 },
      { od: 59725.26, do: 66361.40, fiksno: 2720.81, stopa: 0.13 },
      { od: 66361.40, do: 72997.54, fiksno: 3583.52, stopa: 0.15 },
      { od: 72997.54, do: 79633.69, fiksno: 4578.93, stopa: 0.16 },
      { od: 79633.69, do: null, fiksno: 5640.71, stopa: 0.17 }
    ],

    // Ekološka komponenta (CO2, g/km): iznos = fiksno + eurPoG × (CO2 − od), za od ≤ CO2 < do.
    ppmvCo2: {
      benzin: [
        { od: 0, do: 95, fiksno: 0, eurPoG: 0 },
        { od: 95, do: 125, fiksno: 3.32, eurPoG: 5.97 },
        { od: 125, do: 155, fiksno: 182.42, eurPoG: 18.58 },
        { od: 155, do: 175, fiksno: 739.82, eurPoG: 73.66 },
        { od: 175, do: 200, fiksno: 2213.02, eurPoG: 96.22 },
        { od: 200, do: 240, fiksno: 4618.52, eurPoG: 129.40 },
        { od: 240, do: null, fiksno: 9794.52, eurPoG: 218.99 }
      ],
      dizel: [
        { od: 0, do: 95, fiksno: 0, eurPoG: 0 },
        { od: 95, do: 125, fiksno: 11.28, eurPoG: 13.94 },
        { od: 125, do: 155, fiksno: 429.48, eurPoG: 24.55 },
        { od: 155, do: 190, fiksno: 1165.98, eurPoG: 146.00 },
        { od: 190, do: 215, fiksno: 6275.98, eurPoG: 165.90 },
        { od: 215, do: 255, fiksno: 10423.48, eurPoG: 179.18 },
        { od: 255, do: null, fiksno: 17590.68, eurPoG: 205.72 }
      ]
    },

    // Tablica 1 Pravilnika: postotak PPMV-a novog vozila koji se plaća za rabljeno, po punim mjesecima
    // od prve registracije (stepenasto: vrijedi zadnja točka ≤ broja mjeseci). Očitano iz službenog
    // kalkulatora; između očitanih točaka moguća su manja odstupanja. 30+ godina: paušal 265,45 €.
    postotakRabljeno: [
      [0, 96], [1, 93], [2, 90], [3, 88], [4, 86], [5, 84], [6, 82], [7, 81], [8, 80], [9, 79], [10, 78], [11, 77], [12, 76.04], [13, 75.08], [14, 74.12], [15, 73.16], [16, 72.2], [17, 71.24], [18, 70.28], [19, 69.32], [20, 68.36], [21, 67.4], [22, 66.44], [23, 65], [24, 63.58], [26, 62.16], [28, 60.74], [30, 59.32], [32, 57.9], [34, 56.48], [36, 55.06], [38, 53.64], [40, 52.22], [42, 50.8], [44, 49.38], [48, 46.36], [51, 44.76], [54, 43.16], [57, 41.56], [60, 40.06], [66, 38.56], [69, 37.06], [72, 35.26], [78, 33.46], [84, 31.66], [90, 29.86], [96, 28.06], [102, 26.26], [108, 24.46], [114, 22.66], [120, 21.72], [132, 21.12], [144, 20.52], [156, 19.92], [168, 19.32], [180, 18.72], [192, 18.12], [204, 17.52], [216, 16.92], [228, 16.32], [240, 15.72], [252, 15.12], [264, 14.52], [300, 12.72]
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
