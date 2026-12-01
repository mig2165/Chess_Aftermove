import { Chess } from "chess.js";
import { whiteAdvantageShare } from "./advantage.js";

const STARTING_COUNTS = { q: 1, r: 2, b: 2, n: 2, p: 8 };
const PIECE_POINTS = { q: 9, r: 5, b: 3, n: 3, p: 1, k: 0 };
const PIECE_ORDER = ["q", "r", "b", "n", "p"];
const CAPTURED_GLYPHS = {
  w: { q: "♕", r: "♖", b: "♗", n: "♘", p: "♙" },
  b: { q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" }
};

export function squareEdgeLabels(gridRow, gridCol, flipped = false) {
  const boardRow = flipped ? 7 - gridRow : gridRow;
  const boardCol = flipped ? 7 - gridCol : gridCol;
  return {
    rankLabel: gridCol === 0 ? String(8 - boardRow) : "",
    fileLabel: gridRow === 7 ? String.fromCharCode(97 + boardCol) : ""
  };
}

export function computeMaterialState(fen) {
  let chess;
  try {
    chess = new Chess(fen);
  } catch {
    return {
      whitePoints: 0,
      blackPoints: 0,
      diff: 0,
      capturedByWhite: [],
      capturedByBlack: [],
      capturedByWhiteText: "",
      capturedByBlackText: ""
    };
  }

  const counts = {
    w: { q: 0, r: 0, b: 0, n: 0, p: 0 },
    b: { q: 0, r: 0, b: 0, n: 0, p: 0 }
  };

  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.type === "k") continue;
      counts[cell.color][cell.type] = (counts[cell.color][cell.type] || 0) + 1;
    }
  }

  let whitePoints = 0;
  let blackPoints = 0;
  const capturedByWhite = [];
  const capturedByBlack = [];

  for (const type of PIECE_ORDER) {
    whitePoints += counts.w[type] * PIECE_POINTS[type];
    blackPoints += counts.b[type] * PIECE_POINTS[type];

    const missingBlack = Math.max(0, STARTING_COUNTS[type] - counts.b[type]);
    for (let i = 0; i < missingBlack; i += 1) {
      capturedByWhite.push(CAPTURED_GLYPHS.b[type]);
    }

    const missingWhite = Math.max(0, STARTING_COUNTS[type] - counts.w[type]);
    for (let i = 0; i < missingWhite; i += 1) {
      capturedByBlack.push(CAPTURED_GLYPHS.w[type]);
    }
  }

  return {
    whitePoints,
    blackPoints,
    diff: whitePoints - blackPoints,
    capturedByWhite,
    capturedByBlack,
    capturedByWhiteText: capturedByWhite.join(""),
    capturedByBlackText: capturedByBlack.join("")
  };
}

export function buildEvalGraphData(entries = [], width = 320, height = 68) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return null;
  }

  const padX = 6;
  const padY = 6;
  const usableW = Math.max(10, width - padX * 2);
  const usableH = Math.max(10, height - padY * 2);
  const midY = height / 2;

  const points = [];
  const totalPlies = entries.length;

  // Ply 0 starting point
  const firstBefore = entries[0]?.beforeScore;
  const startShare = firstBefore ? whiteAdvantageShare(firstBefore) : 0.5;
  points.push({
    ply: 0,
    x: padX,
    y: padY + (1 - startShare) * usableH,
    share: startShare,
    category: null
  });

  for (let i = 0; i < totalPlies; i += 1) {
    const e = entries[i];
    let share = 0.5;
    if (e.checkmate) {
      share = e.turn === "w" ? 0.98 : 0.02;
    } else if (e.afterScore) {
      share = whiteAdvantageShare(e.afterScore);
    } else if (e.beforeScore) {
      share = whiteAdvantageShare(e.beforeScore);
    }

    const x = padX + ((i + 1) / totalPlies) * usableW;
    const y = padY + (1 - share) * usableH;
    points.push({
      ply: e.ply || i + 1,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      share,
      category: e.category || null,
      checkmate: Boolean(e.checkmate),
      san: e.actualSan || ""
    });
  }

  const lineCoords = points.map((p) => `${p.x},${p.y}`).join(" L ");
  const linePath = `M ${lineCoords}`;
  const lastX = points[points.length - 1].x;
  const whiteAreaPath = `M ${padX},${midY} L ${lineCoords} L ${lastX},${midY} Z`;

  const markers = points.filter((p) =>
    p.ply > 0 && ["blunder", "mistake", "miss", "brilliant"].includes(p.category)
  );

  return {
    width,
    height,
    midY,
    padX,
    usableW,
    totalPlies,
    points,
    linePath,
    whiteAreaPath,
    markers
  };
}
