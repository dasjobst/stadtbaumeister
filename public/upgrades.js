/* Stadtbaumeister – Ausbaustufen einzelner Gebäude (ohne Grafik, läuft auch in Node) */
(function (root) {
  'use strict';

  /*
   * Je Gebäude drei Stufen. Die erste ist das Gebäude, wie es gebaut wird. Jede weitere nennt
   * Preis, Stadtstufe (`rank`), weitere Bedingungen (`needs`) und die Werte, die sich ändern
   * (`stats`); alles andere bleibt wie in der Stufe davor.
   * Die Stufen stehen als Zahl in Spielständen: nur hinten anfügen. Die Schlüssel sind die Gebäudenummern.
   *
   * Bedingungen: beds (Hotelbetten) · longDistance (Fernbahnhof oder Internationaler Flughafen) ·
   * intlAirport · building (läuft in der Stadt) · campus · neighbors (angeschlossene Nachbarstädte) ·
   * eco (Öko-Index) · renewable (Ökostrom) · value/transit (am Standort) · near (Gebäude in der Nähe)
   */
  function table(T) {
    return {
      [T.FAIRGROUND]: [
        { name: 'Messehallen', text: 'Wechselnde Messen bringen Gäste, Einnahmen und Nachfrage nach Gewerbe.' },
        {
          name: 'Internationale Messe', cost: 60000, rank: 6, needs: [{ longDistance: true }, { beds: 600 }],
          text: 'Aussteller aus aller Welt: weit mehr Gäste und Gewerbe.',
          stats: { upkeep: 650, use: 70, guests: 15000, bedNeed: 800, demand: { com: 70 }, trips: 600, attraction: 25 }
        },
        {
          name: 'Weltausstellung', cost: 250000, rank: 7,
          needs: [{ intlAirport: true }, { beds: 1500 }, { building: T.CONGRESS, label: 'Ein Kongresszentrum in Betrieb' }],
          text: 'Die Welt schaut auf deine Stadt: riesige Besucherzahlen und ein Wahrzeichen.',
          stats: { upkeep: 1300, use: 120, guests: 32000, bedNeed: 1600, demand: { com: 120 }, trips: 900, attraction: 60 }
        }
      ],
      [T.CONGRESS]: [
        { name: 'Kongresszentrum', text: 'Kongressgäste, und die Rathäuser fassen schneller Vertrauen.' },
        {
          name: 'Internationales Kongresszentrum', cost: 45000, rank: 6, needs: [{ beds: 400 }, { neighbors: 2 }],
          text: 'Mehr Gäste, das Vertrauen der Rathäuser wächst noch schneller.',
          stats: { upkeep: 380, use: 30, guests: 3000, bedNeed: 350, trust: 0.4, demand: { com: 40 }, trips: 300 }
        },
        {
          name: 'Gipfelzentrum', cost: 150000, rank: 7, needs: [{ beds: 900 }, { neighbors: 4 }],
          text: 'Hier finden die Gipfel der Region statt: die meisten Gäste und das stärkste Vertrauensplus.',
          stats: { upkeep: 700, use: 45, guests: 6000, bedNeed: 700, trust: 0.6, demand: { com: 60 }, appeal: [0.12, 6], trips: 360 }
        }
      ],
      [T.HOTEL]: [
        { name: 'Stadthotel', text: 'Betten für Messe, Kongresse und Besucher. Belegte Betten bringen Geld.' },
        {
          name: 'Hotelturm', cost: 14000, rank: 5, needs: [],
          text: 'Mehr als doppelt so viele Betten auf demselben Grundstück.',
          stats: { upkeep: 150, use: 18, beds: 700, trips: 100 }
        },
        {
          name: 'Grandhotel', cost: 45000, rank: 6, needs: [{ value: 0.6 }],
          text: 'Das erste Haus am Platz: viele Betten, und es wertet die Gegend auf.',
          stats: { upkeep: 250, use: 26, beds: 1200, trips: 140, appeal: [0.1, 5] }
        }
      ],
      [T.TECHPARK]: [
        { name: 'Technologiepark', text: 'Neue Verfahren: Die Industrie arbeitet sauberer, Lizenzen bringen Geld.' },
        {
          name: 'Innovationsviertel', cost: 40000, rank: 6, needs: [{ campus: true }],
          text: 'Noch sauberere Industrie, mehr Nachfrage und höhere Lizenzeinnahmen.',
          stats: { upkeep: 380, use: 32, cleanTech: 0.82, royalty: [0.1, 600], demand: { ind: 80, com: 25 }, trips: 220 }
        },
        {
          name: 'Zukunftslabor', cost: 120000, rank: 7,
          needs: [{ building: T.DATACENTER, label: 'Ein Rechenzentrum in Betrieb' }, { eco: 75 }],
          text: 'Forschung auf Weltniveau: die sauberste Industrie und die höchsten Lizenzen.',
          stats: { upkeep: 650, use: 50, cleanTech: 0.72, royalty: [0.16, 1200], demand: { ind: 130, com: 50 }, trips: 300 }
        }
      ],
      [T.DATACENTER]: [
        { name: 'Rechenzentrum', text: 'Gute Einnahmen bei viel Strombedarf. Die Abwärme heizt Wohnungen im Umkreis.' },
        {
          name: 'Großrechenzentrum', cost: 35000, rank: 5, needs: [],
          text: 'Doppelt so viel Rechenleistung und Abwärme, aber auch Strombedarf.',
          stats: { upkeep: 200, use: 260, revenue: 520, heat: 5000, heatRadius: 10 }
        },
        {
          name: 'KI-Rechenzentrum', cost: 120000, rank: 6, needs: [{ renewable: 0.9 }],
          text: 'Höchste Einnahmen und Abwärme. Genehmigt wird es nur mit Ökostrom.',
          stats: { upkeep: 380, use: 450, revenue: 1000, heat: 9000, heatRadius: 12 }
        }
      ],
      [T.CONCERTHALL]: [
        { name: 'Konzerthaus', text: 'Kultur, die das ganze Viertel deutlich aufwertet.' },
        {
          name: 'Philharmonie', cost: 35000, rank: 6, needs: [],
          text: 'Ein Saal von Rang: mehr Besucher, höherer Bodenwert und mehr Eintritt.',
          stats: { upkeep: 300, use: 16, leisure: [0.34, 14], appeal: [0.36, 9], tickets: [0.015, 280], attraction: 40, trips: 110 }
        },
        {
          name: 'Opernhaus', cost: 120000, rank: 7,
          needs: [{ near: ['THEATER', 'MUSEUM'], radius: 10, label: 'Kulturviertel: Theater oder Museum in der Nähe' }],
          text: 'Weltbühne: zieht Gäste von weit her an und macht das Viertel zur ersten Adresse.',
          stats: { upkeep: 520, use: 24, leisure: [0.4, 16], appeal: [0.44, 10], tickets: [0.02, 600], attraction: 70, trips: 150 }
        }
      ],
      [T.FUTUREHUB]: [
        { name: 'Zukunftszentrum', text: 'Ringsum entsteht ein Zukunftsquartier: Zonen dürfen auf Stufe 6 wachsen.' },
        {
          name: 'Klimaquartier-Zentrale', cost: 60000, rank: 8, needs: [{ renewable: 0.9 }],
          text: 'Das Quartier reicht deutlich weiter und wertet die Gegend auf.',
          stats: { upkeep: 260, use: 45, future: 12, appeal: [0.1, 8] }
        },
        {
          name: 'Zukunftsforum', cost: 180000, rank: 9, needs: [{ eco: 75 }],
          text: 'Das größte Zukunftsquartier. Fachleute aus aller Welt kommen, um es zu sehen.',
          stats: { upkeep: 420, use: 60, future: 16, appeal: [0.18, 10], attraction: 40 }
        }
      ],
      [T.SCHOOL]: [
        { name: 'Schule', text: 'Bildung für höhere Wohnstufen.' },
        {
          name: 'Gesamtschule', cost: 5000, rank: 4, needs: [],
          text: 'Größere Reichweite: Eine Gesamtschule ersetzt oft zwei Schulen.',
          stats: { upkeep: 75, use: 7, radius: 13 }
        },
        {
          name: 'Bildungscampus', cost: 25000, rank: 5, needs: [],
          text: 'Sehr große Reichweite, und der Campus wertet die Gegend auf.',
          stats: { upkeep: 130, use: 12, radius: 17, appeal: [0.1, 6] }
        }
      ],
      [T.MUSEUM]: [
        { name: 'Museum', text: 'Kultur mit großer Reichweite.' },
        {
          name: 'Museumsquartier', cost: 18000, rank: 5, needs: [],
          text: 'Neue Flügel: mehr Besucher, mehr Eintritt, bessere Lage.',
          stats: { upkeep: 180, use: 12, leisure: [0.32, 14], appeal: [0.24, 8], tickets: [0.012, 160], attraction: 26, trips: 90 }
        },
        {
          name: 'Nationalmuseum', cost: 110000, rank: 7, needs: [{ longDistance: true }],
          text: 'Sammlungen von Weltrang: Gäste reisen eigens dafür an.',
          stats: { upkeep: 340, use: 18, leisure: [0.38, 17], appeal: [0.32, 10], tickets: [0.018, 420], attraction: 55, trips: 130 }
        }
      ],
      [T.STADIUM]: [
        { name: 'Stadion', text: 'Großes Freizeitangebot und gute Einnahmen, aber voller Straßen.' },
        {
          name: 'Arena', cost: 40000, rank: 6, needs: [],
          text: 'Ein Dach und mehr Plätze: mehr Eintritt, mehr Gäste und mehr Nachfrage nach Gewerbe.',
          stats: { upkeep: 400, use: 34, leisure: [0.4, 17], tickets: [0.03, 480], attraction: 40, trips: 550, demand: { com: 35 } }
        },
        {
          name: 'Olympiapark', cost: 160000, rank: 7, needs: [{ transit: 0.25 }],
          text: 'Ein Sportpark mit Zeltdach und Turm: Wettkämpfe von Weltrang, weniger Lärm.',
          stats: {
            upkeep: 650, use: 48, leisure: [0.46, 22], appeal: [0.14, 8], noise: [0.09, 5], tickets: [0.04, 800],
            attraction: 75, trips: 650, demand: { com: 60 }
          }
        }
      ]
    };
  }

  // Die Messen wechseln jedes Vierteljahr; manche ziehen mehr Menschen an: [Name, Zulauf]
  const FAIRS = [
    ['Bau & Wohnen', 1], ['GreenTech', 1.15], ['Buchmesse', 0.95], ['Mobilität der Zukunft', 1.1], ['Spielemesse', 1.2],
    ['Genussmesse', 1.05], ['Industrieschau', 0.9], ['Gartentage', 0.85], ['Reisemesse', 1], ['Gesundheitstage', 0.9]
  ];

  root.Upgrades = { table, FAIRS };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Upgrades;
})(typeof globalThis !== 'undefined' ? globalThis : this);
