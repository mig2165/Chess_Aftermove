// Curated ECO Opening Book for Aftermove
// Maps exact SAN move sequences from the starting position to { eco, name }.

const OPENING_LINES = [
  // A00-A09: Uncommon & Reti / Bird / Nimzo-Larsen
  ["g3", "A00", "Benko Opening"],
  ["b3", "A01", "Nimzowitsch-Larsen Attack"],
  ["b3 e5", "A01", "Nimzowitsch-Larsen Attack: Modern Variation"],
  ["f4", "A02", "Bird's Opening"],
  ["f4 d5", "A03", "Bird's Opening: Dutch Variation"],
  ["Nf3", "A04", "Réti Opening"],
  ["Nf3 Nf6", "A05", "Réti Opening: King's Indian Attack"],
  ["Nf3 d5", "A06", "Réti Opening"],
  ["Nf3 d5 g3", "A07", "King's Indian Attack"],
  ["Nf3 d5 c4", "A09", "Réti Opening: Advance Variation"],

  // A10-A39: English Opening
  ["c4", "A10", "English Opening"],
  ["c4 e5", "A20", "English Opening: Reversed Sicilian"],
  ["c4 e5 Nc3", "A21", "English Opening: Reversed Sicilian"],
  ["c4 e5 Nc3 Nf6", "A22", "English Opening: Two Knights"],
  ["c4 e5 Nc3 Nf6 g3", "A25", "English Opening: Closed"],
  ["c4 c5", "A30", "English Opening: Symmetrical"],
  ["c4 c5 Nc3 Nc6", "A34", "English Opening: Symmetrical"],
  ["c4 Nf6", "A15", "English Opening: Anglo-Indian"],
  ["c4 e6", "A13", "English Opening: Agincourt Defense"],
  ["c4 c6", "A11", "English Opening: Caro-Kann Defensive System"],

  // A40-A49: Queen's Pawn / Modern / Benoni / Trompowsky
  ["d4", "A40", "Queen's Pawn Opening"],
  ["d4 e6", "A40", "Horwitz Defense"],
  ["d4 b6", "A40", "English Defense"],
  ["d4 g6", "A40", "Modern Defense"],
  ["d4 c5", "A43", "Old Benoni Defense"],
  ["d4 Nf6", "A45", "Indian Defense"],
  ["d4 Nf6 Bg5", "A45", "Trompowsky Attack"],
  ["d4 Nf6 Nf3", "A46", "Indian Defense: Knights Variation"],
  ["d4 Nf6 Nf3 e6", "A46", "Torre Attack"],
  ["d4 Nf6 Nf3 e6 Bg5", "A46", "Torre Attack"],
  ["d4 Nf6 c4", "A50", "Indian Defense"],
  ["d4 Nf6 c4 c5", "A56", "Benoni Defense"],
  ["d4 Nf6 c4 c5 d5", "A60", "Modern Benoni"],
  ["d4 Nf6 c4 c5 d5 b5", "A57", "Benko Gambit"],
  ["d4 Nf6 c4 e5", "A51", "Budapest Gambit"],
  ["d4 Nf6 c4 d6", "A53", "Old Indian Defense"],

  // A80-A99: Dutch Defense
  ["d4 f5", "A80", "Dutch Defense"],
  ["d4 f5 c4 Nf6", "A84", "Dutch Defense"],
  ["d4 f5 g3 Nf6 Bg2", "A81", "Dutch Defense: Fianchetto"],
  ["d4 f5 c4 Nf6 g3 e6", "A90", "Dutch Defense: Classical"],

  // B00-B09: King's Pawn Uncommon (Scandinavian, Alekhine, Pirc, Modern)
  ["e4", "B00", "King's Pawn Opening"],
  ["e4 Nc6", "B00", "Nimzowitsch Defense"],
  ["e4 d5", "B01", "Scandinavian Defense"],
  ["e4 d5 exd5 Qxd5", "B01", "Scandinavian Defense: Mieses-Kotroc"],
  ["e4 d5 exd5 Qxd5 Nc3 Qa5", "B01", "Scandinavian Defense: Main Line"],
  ["e4 d5 exd5 Nf6", "B01", "Scandinavian Defense: Modern Variation"],
  ["e4 Nf6", "B02", "Alekhine's Defense"],
  ["e4 Nf6 e5 Nd5", "B03", "Alekhine's Defense"],
  ["e4 Nf6 e5 Nd5 d4 d6", "B04", "Alekhine's Defense: Modern"],
  ["e4 g6", "B06", "Modern Defense"],
  ["e4 d6", "B07", "Pirc Defense"],
  ["e4 d6 d4 Nf6 Nc3", "B07", "Pirc Defense"],
  ["e4 d6 d4 Nf6 Nc3 g6", "B07", "Pirc Defense: Main Line"],
  ["e4 d6 d4 Nf6 Nc3 g6 Nf3", "B08", "Pirc Defense: Classical"],
  ["e4 d6 d4 Nf6 Nc3 g6 f4", "B09", "Pirc Defense: Austrian Attack"],

  // B10-B19: Caro-Kann Defense
  ["e4 c6", "B10", "Caro-Kann Defense"],
  ["e4 c6 d4", "B12", "Caro-Kann Defense"],
  ["e4 c6 d4 d5", "B12", "Caro-Kann Defense"],
  ["e4 c6 d4 d5 e5", "B12", "Caro-Kann Defense: Advance Variation"],
  ["e4 c6 d4 d5 e5 Bf5", "B12", "Caro-Kann Defense: Advance, Short/Main Line"],
  ["e4 c6 d4 d5 exd5", "B13", "Caro-Kann Defense: Exchange Variation"],
  ["e4 c6 d4 d5 exd5 cxd5 c4", "B14", "Caro-Kann Defense: Panov Attack"],
  ["e4 c6 d4 d5 Nc3", "B15", "Caro-Kann Defense: Main Line"],
  ["e4 c6 d4 d5 Nc3 dxe4 Nxe4", "B15", "Caro-Kann Defense: Main Line"],
  ["e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5", "B18", "Caro-Kann Defense: Classical Variation"],
  ["e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7", "B17", "Caro-Kann Defense: Karpov Variation"],
  ["e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6", "B15", "Caro-Kann Defense: Tartakower Variation"],

  // B20-B99: Sicilian Defense
  ["e4 c5", "B20", "Sicilian Defense"],
  ["e4 c5 c3", "B22", "Sicilian Defense: Alapin Variation"],
  ["e4 c5 c3 Nf6", "B22", "Sicilian Defense: Alapin Variation"],
  ["e4 c5 c3 d5", "B22", "Sicilian Defense: Alapin Variation"],
  ["e4 c5 Nc3", "B23", "Sicilian Defense: Closed"],
  ["e4 c5 Nc3 Nc6 g3", "B25", "Sicilian Defense: Closed"],
  ["e4 c5 d4", "B21", "Sicilian Defense: Smith-Morra Gambit"],
  ["e4 c5 d4 cxd4 c3", "B21", "Sicilian Defense: Smith-Morra Gambit"],
  ["e4 c5 d4 e6", "A43", "Old Benoni Defense: Franco-Benoni Defense"],
  ["e4 c5 d4 e6 d5", "A43", "Old Benoni Defense: Franco-Benoni Defense"],
  ["e4 c5 Nf3", "B27", "Sicilian Defense: Open"],
  ["e4 c5 Nf3 e6", "B40", "Sicilian Defense: French Variation"],
  ["e4 c5 Nf3 e6 d4 cxd4 Nxd4", "B44", "Sicilian Defense: Taimanov / Kan"],
  ["e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6", "B45", "Sicilian Defense: Taimanov Variation"],
  ["e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6", "B41", "Sicilian Defense: Kan Variation"],
  ["e4 c5 Nf3 Nc6", "B30", "Sicilian Defense: Old Sicilian"],
  ["e4 c5 Nf3 Nc6 Bb5", "B30", "Sicilian Defense: Rossolimo Variation"],
  ["e4 c5 Nf3 Nc6 d4", "B32", "Sicilian Defense: Open"],
  ["e4 c5 Nf3 Nc6 d4 cxd4 Nxd4", "B32", "Sicilian Defense: Open"],
  ["e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 e5", "B33", "Sicilian Defense: Sveshnikov Variation"],
  ["e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6", "B34", "Sicilian Defense: Accelerated Dragon"],
  ["e4 c5 Nf3 d6", "B50", "Sicilian Defense"],
  ["e4 c5 Nf3 d6 Bb5+", "B51", "Sicilian Defense: Moscow Variation"],
  ["e4 c5 Nf3 d6 d4 cxd4 Nxd4", "B54", "Sicilian Defense: Open"],
  ["e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3", "B56", "Sicilian Defense: Classical"],
  ["e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6", "B90", "Sicilian Defense: Najdorf Variation"],
  ["e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5", "B96", "Sicilian Defense: Najdorf, Bg5"],
  ["e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3", "B90", "Sicilian Defense: Najdorf, English Attack"],
  ["e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6", "B70", "Sicilian Defense: Dragon Variation"],
  ["e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3", "B76", "Sicilian Defense: Dragon, Yugoslav Attack"],
  ["e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6", "B80", "Sicilian Defense: Scheveningen Variation"],

  // C00-C19: French Defense
  ["e4 e6", "C00", "French Defense"],
  ["e4 e6 d4", "C00", "French Defense"],
  ["e4 e6 d4 d5", "C00", "French Defense"],
  ["e4 e6 d4 d5 exd5", "C01", "French Defense: Exchange Variation"],
  ["e4 e6 d4 d5 exd5 exd5", "C01", "French Defense: Exchange Variation"],
  ["e4 e6 d4 d5 e5", "C02", "French Defense: Advance Variation"],
  ["e4 e6 d4 d5 e5 c5", "C02", "French Defense: Advance Variation"],
  ["e4 e6 d4 d5 Nd2", "C03", "French Defense: Tarrasch Variation"],
  ["e4 e6 d4 d5 Nd2 Nf6", "C05", "French Defense: Tarrasch, Closed"],
  ["e4 e6 d4 d5 Nd2 c5", "C07", "French Defense: Tarrasch, Open"],
  ["e4 e6 d4 d5 Nc3", "C10", "French Defense: Paulsen / Classical"],
  ["e4 e6 d4 d5 Nc3 Nf6", "C11", "French Defense: Classical Variation"],
  ["e4 e6 d4 d5 Nc3 Nf6 Bg5", "C13", "French Defense: Classical, Burn/Main"],
  ["e4 e6 d4 d5 Nc3 Bb4", "C15", "French Defense: Winawer Variation"],
  ["e4 e6 d4 d5 Nc3 Bb4 e5", "C16", "French Defense: Winawer, Advance"],

  // C20-C99: Open Games (1. e4 e5)
  ["e4 e5", "C20", "King's Pawn Game"],
  ["e4 e5 Bc4", "C23", "Bishop's Opening"],
  ["e4 e5 Bc4 Nf6", "C24", "Bishop's Opening: Berlin Defense"],
  ["e4 e5 Nc3", "C25", "Vienna Game"],
  ["e4 e5 Nc3 Nf6", "C26", "Vienna Game: Falkbeer Variation"],
  ["e4 e5 f4", "C30", "King's Gambit"],
  ["e4 e5 f4 exf4", "C33", "King's Gambit Accepted"],
  ["e4 e5 f4 d5", "C31", "King's Gambit Declined: Falkbeer Countergambit"],
  ["e4 e5 f4 Bc5", "C30", "King's Gambit Declined: Classical"],
  ["e4 e5 Nf3", "C40", "King's Knight Opening"],
  ["e4 e5 Nf3 d6", "C41", "Philidor Defense"],
  ["e4 e5 Nf3 Nf6", "C42", "Petrov's Defense"],
  ["e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4", "C42", "Petrov's Defense: Classical"],
  ["e4 e5 Nf3 Nf6 d4", "C43", "Petrov's Defense: Steinitz Attack"],
  ["e4 e5 Nf3 Nc6", "C44", "King's Knight Opening"],
  ["e4 e5 Nf3 Nc6 d4", "C44", "Scotch Game"],
  ["e4 e5 Nf3 Nc6 d4 exd4 Nxd4", "C45", "Scotch Game"],
  ["e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5", "C45", "Scotch Game: Classical"],
  ["e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6", "C45", "Scotch Game: Schmidt Variation"],
  ["e4 e5 Nf3 Nc6 Nc3", "C46", "Three Knights Opening"],
  ["e4 e5 Nf3 Nc6 Nc3 Nf6", "C47", "Four Knights Game"],
  ["e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5", "C48", "Four Knights Game: Spanish Variation"],
  ["e4 e5 Nf3 Nc6 Bc4", "C50", "Italian Game"],
  ["e4 e5 Nf3 Nc6 Bc4 Bc5", "C50", "Italian Game: Giuoco Piano"],
  ["e4 e5 Nf3 Nc6 Bc4 Bc5 c3", "C53", "Italian Game: Giuoco Piano, Main Line"],
  ["e4 e5 Nf3 Nc6 Bc4 Bc5 b4", "C51", "Italian Game: Evans Gambit"],
  ["e4 e5 Nf3 Nc6 Bc4 Bc5 d3", "C50", "Italian Game: Giuoco Pianissimo"],
  ["e4 e5 Nf3 Nc6 Bc4 Nf6", "C55", "Italian Game: Two Knights Defense"],
  ["e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5", "C57", "Italian Game: Two Knights, Fried Liver / Traxler"],
  ["e4 e5 Nf3 Nc6 Bc4 Nf6 d3", "C55", "Italian Game: Two Knights, Modern"],
  ["e4 e5 Nf3 Nc6 Bb5", "C60", "Ruy Lopez"],
  ["e4 e5 Nf3 Nc6 Bb5 Nf6", "C65", "Ruy Lopez: Berlin Defense"],
  ["e4 e5 Nf3 Nc6 Bb5 a6", "C70", "Ruy Lopez: Morphy Defense"],
  ["e4 e5 Nf3 Nc6 Bb5 a6 Ba4", "C78", "Ruy Lopez: Morphy Defense"],
  ["e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6", "C78", "Ruy Lopez: Morphy Defense"],
  ["e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O", "C84", "Ruy Lopez: Closed"],
  ["e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7", "C84", "Ruy Lopez: Closed"],
  ["e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4", "C80", "Ruy Lopez: Open"],
  ["e4 e5 Nf3 Nc6 Bb5 f5", "C63", "Ruy Lopez: Schliemann Defense"],

  // D00-D69: Queen's Gambit & Closed Games
  ["d4 d5", "D00", "Queen's Pawn Game"],
  ["d4 d5 Bf4", "D00", "London System"],
  ["d4 d5 Bf4 Nf6 e3", "D00", "London System"],
  ["d4 d5 Nf3 Nf6 Bf4", "D02", "London System"],
  ["d4 d5 e3", "D00", "Queen's Pawn Game: Colle / Stonewall"],
  ["d4 d5 c4", "D06", "Queen's Gambit"],
  ["d4 d5 c4 c5", "D06", "Queen's Gambit: Symmetrical Defense"],
  ["d4 d5 c4 Nc6", "D07", "Queen's Gambit: Chigorin Defense"],
  ["d4 d5 c4 e5", "D08", "Queen's Gambit: Albin Countergambit"],
  ["d4 d5 c4 c6", "D10", "Slav Defense"],
  ["d4 d5 c4 c6 Nf3", "D11", "Slav Defense"],
  ["d4 d5 c4 c6 Nf3 Nf6", "D15", "Slav Defense: Three Knights"],
  ["d4 d5 c4 c6 Nf3 Nf6 Nc3", "D15", "Slav Defense: Main Line"],
  ["d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4", "D17", "Slav Defense: Czech Variation"],
  ["d4 d5 c4 c6 Nf3 Nf6 Nc3 e6", "D43", "Semi-Slav Defense"],
  ["d4 d5 c4 dxc4", "D20", "Queen's Gambit Accepted"],
  ["d4 d5 c4 dxc4 Nf3 Nf6", "D26", "Queen's Gambit Accepted: Classical"],
  ["d4 d5 c4 e6", "D30", "Queen's Gambit Declined"],
  ["d4 d5 c4 e6 Nc3", "D35", "Queen's Gambit Declined"],
  ["d4 d5 c4 e6 Nc3 Nf6", "D37", "Queen's Gambit Declined"],
  ["d4 d5 c4 e6 Nc3 Nf6 Bg5", "D50", "Queen's Gambit Declined: Modern"],
  ["d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7", "D53", "Queen's Gambit Declined: Orthodox"],
  ["d4 d5 c4 e6 Nc3 c5", "D32", "Tarrasch Defense"],

  // D70-D99: Grünfeld Defense
  ["d4 Nf6 c4 g6 Nc3 d5", "D80", "Grünfeld Defense"],
  ["d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5", "D85", "Grünfeld Defense: Exchange Variation"],
  ["d4 Nf6 c4 g6 Nc3 d5 Nf3 Bg7", "D90", "Grünfeld Defense: Three Knights"],

  // E00-E99: Indian Defenses (Catalan, Nimzo, Queen's Indian, King's Indian)
  ["d4 Nf6 c4 e6", "E00", "Indian Defense"],
  ["d4 Nf6 c4 e6 g3", "E01", "Catalan Opening"],
  ["d4 Nf6 c4 e6 g3 d5 Bg2", "E04", "Catalan Opening: Open / Closed"],
  ["d4 Nf6 c4 e6 Nf3", "E10", "Indian Defense"],
  ["d4 Nf6 c4 e6 Nf3 b6", "E12", "Queen's Indian Defense"],
  ["d4 Nf6 c4 e6 Nf3 Bb4+", "E11", "Bogo-Indian Defense"],
  ["d4 Nf6 c4 e6 Nc3", "E20", "Nimzo-Indian Defense"],
  ["d4 Nf6 c4 e6 Nc3 Bb4", "E20", "Nimzo-Indian Defense"],
  ["d4 Nf6 c4 e6 Nc3 Bb4 e3", "E40", "Nimzo-Indian Defense: Rubinstein"],
  ["d4 Nf6 c4 e6 Nc3 Bb4 Qc2", "E32", "Nimzo-Indian Defense: Classical"],
  ["d4 Nf6 c4 g6", "E60", "King's Indian Defense"],
  ["d4 Nf6 c4 g6 Nc3", "E60", "King's Indian Defense"],
  ["d4 Nf6 c4 g6 Nc3 Bg7", "E61", "King's Indian Defense"],
  ["d4 Nf6 c4 g6 Nc3 Bg7 e4", "E70", "King's Indian Defense"],
  ["d4 Nf6 c4 g6 Nc3 Bg7 e4 d6", "E70", "King's Indian Defense: Normal"],
  ["d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3", "E90", "King's Indian Defense: Classical"],
  ["d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3", "E80", "King's Indian Defense: Sämisch"],
  ["d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f4", "E76", "King's Indian Defense: Four Pawns Attack"]
];

const OPENING_MAP = new Map();
for (const [line, eco, name] of OPENING_LINES) {
  OPENING_MAP.set(line, { eco, name, plies: line.split(" ").length });
}

function cleanSan(san) {
  return String(san || "").replace(/[+#?!]+$/, "");
}

function parseOpeningFromHeaders(headers = {}) {
  if (headers.Opening) {
    return { eco: headers.ECO || "", name: headers.Opening };
  }
  if (headers.ECOUrl) {
    // Example: https://www.chess.com/openings/Italian-Game-Giuoco-Piano-4.c3-Nf6
    const slug = headers.ECOUrl.split("/openings/")[1] || "";
    if (slug) {
      const cleaned = slug
        .split(/[?#]/)[0]
        .replace(/-\d+\..*$/, "")
        .replace(/-/g, " ")
        .trim();
      if (cleaned) {
        return { eco: headers.ECO || "", name: cleaned };
      }
    }
  }
  if (headers.ECO) {
    return { eco: headers.ECO, name: `ECO ${headers.ECO}` };
  }
  return null;
}

/**
 * Identifies the opening name, ECO code, and how many half-moves (plies)
 * belong to standard opening book theory.
 *
 * @param {string[]} sans - Array of SAN strings from move 1 onward.
 * @param {Record<string, string>} [headers] - Optional PGN headers (ECO, Opening, ECOUrl).
 * @returns {{ eco: string, name: string, bookPlies: number } | null}
 */
export function identifyOpening(sans = [], headers = {}) {
  let matched = null;
  let prefix = "";
  const maxCheck = Math.min(sans.length, 24);
  for (let i = 0; i < maxCheck; i += 1) {
    const move = cleanSan(sans[i]);
    prefix = i === 0 ? move : `${prefix} ${move}`;
    const entry = OPENING_MAP.get(prefix);
    if (entry) {
      matched = { eco: entry.eco, name: entry.name, bookPlies: entry.plies };
    }
  }

  const headerOpening = parseOpeningFromHeaders(headers);
  if (matched) {
    // Prefer header opening name if it's more specific while keeping our exact bookPlies
    if (headerOpening && headerOpening.name && headerOpening.name.length > matched.name.length && !headerOpening.name.startsWith("ECO ")) {
      return {
        eco: headerOpening.eco || matched.eco,
        name: headerOpening.name,
        bookPlies: matched.bookPlies
      };
    }
    return matched;
  }

  if (headerOpening) {
    return {
      eco: headerOpening.eco,
      name: headerOpening.name,
      bookPlies: Math.min(sans.length, 6)
    };
  }

  return null;
}
