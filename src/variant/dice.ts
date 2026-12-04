// Dice Chess: every turn starts with a roll. 1 pawn, 2 knight, 3 bishop, 4 rook, 5 queen, 6 king:
// you must move a piece of the kind you rolled. If no piece of that kind has a legal move, the turn
// is skipped. There is no check or checkmate (royal: null): you win by capturing the enemy king.
// Pawns promote to any piece. Two-dice mode: roll two dice and make one move per die, in either
// order; a die that has no legal move is lost.
//
// The roll is a turn action ("roll"). The dice come from a seeded generator kept in the game
// state, so a game is reproducible, undo can't re-roll, and the state stays plain JSON.
import { defineVariant, findKind, opponentOf, playerName, type GameState, type Move, type PieceKind, type Player, type StdRules } from "../engine";

// Die face (1-6) to piece kind, and back.
export const FACE_KINDS: readonly PieceKind[] = ["pawn", "knight", "bishop", "rook", "queen", "king"];
export const faceOf = (kind: PieceKind) => FACE_KINDS.indexOf(kind) + 1;
export const kindOf = (face: number) => FACE_KINDS[face - 1];

export type DiceMode = 1 | 2;

export type DiceRoll = {
  // Counts rolls in the game: a fresh number means a fresh roll (the UI animates it).
  id: number;
  player: Player;
  faces: number[];
  // Faces that had no legal move and were lost. All of them: the whole turn was skipped.
  lost: number[];
};

export type DiceExtra = {
  mode: DiceMode;
  // Seeded generator state (mulberry32).
  seed: number;
  // Faces the side to move still has to play. Empty: the side to move must roll.
  dice: number[];
  // The most recent roll, by either player.
  roll: DiceRoll | null;
};

export type DiceState = GameState<DiceExtra>;

// mulberry32: tiny, fast and good enough for dice.
export function nextRandom(seed: number): { seed: number; value: number } {
  const next = (seed + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { seed: next, value: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
}

export function rollFaces(seed: number, count: number): { seed: number; faces: number[] } {
  const faces: number[] = [];
  let current = seed;
  for (let i = 0; i < count; i += 1) {
    const step = nextRandom(current);
    current = step.seed;
    faces.push(1 + Math.floor(step.value * 6));
  }
  return { seed: current, faces };
}

export function randomSeed(): number {
  try {
    return crypto.getRandomValues(new Uint32Array(1))[0];
  } catch {
    return Math.floor(Math.random() * 2 ** 32) >>> 0;
  }
}

const removeOne = (faces: number[], face: number) => {
  const index = faces.indexOf(face);
  return index < 0 ? faces : [...faces.slice(0, index), ...faces.slice(index + 1)];
};

export const kingCaptured = (state: GameState) => !findKind(state.board, "white", "king") || !findKind(state.board, "black", "king");

// Ends the side to move's turn: the opponent is to move and must roll.
function passTurn(state: DiceState): DiceState {
  const mover = state.currentPlayer;
  return {
    ...state,
    currentPlayer: opponentOf(mover),
    fullmoveNumber: state.fullmoveNumber + (mover === "black" ? 1 : 0),
    // An en passant chance lasts only for the opponent's very next move.
    enPassant: null,
    extra: { ...state.extra, dice: [] }
  };
}

// After a roll or a move: drop the faces the side to move can't use and pass the turn once no
// face is left.
function settle(state: DiceState, std: StdRules): DiceState {
  if (kingCaptured(state)) return { ...state, extra: { ...state.extra, dice: [] } };
  let dice = state.extra.dice;
  const lost: number[] = [];
  const movable = new Set(std.pseudoLegalMoves(state, state.currentPlayer).map((move) => faceOf(move.pieceKind)));
  for (const face of dice) if (!movable.has(face)) lost.push(face);
  for (const face of lost) dice = removeOne(dice, face);
  const roll = lost.length && state.extra.roll ? { ...state.extra.roll, lost: [...state.extra.roll.lost, ...lost] } : state.extra.roll;
  const next = { ...state, extra: { ...state.extra, dice, roll } };
  return dice.length ? next : passTurn(next);
}

// The side to move rolled `faces`. Exported so tests and the bot can set a roll directly.
export function withRoll(state: DiceState, faces: number[], std: StdRules, seed = state.extra.seed): DiceState {
  const id = (state.extra.roll?.id ?? 0) + 1;
  const roll: DiceRoll = { id, player: state.currentPlayer, faces: [...faces], lost: [] };
  return settle({ ...state, extra: { ...state.extra, seed, dice: [...faces], roll } }, std);
}

export function applyDiceMove(state: DiceState, move: Move, std: StdRules): DiceState {
  const next = std.applyBoardMove(state, move) as DiceState;
  const dice = removeOne(state.extra.dice, faceOf(move.pieceKind));
  if (kingCaptured(next) || dice.length === 0) return { ...next, extra: { ...state.extra, dice: [] } };
  // Another die to play: same player, same move number.
  return settle({ ...next, currentPlayer: move.player, fullmoveNumber: state.fullmoveNumber, enPassant: null, extra: { ...state.extra, dice } }, std);
}

const FACE_LETTERS = ["P", "N", "B", "R", "Q", "K"];
export const rollNotation = (roll: DiceRoll) => {
  const faces = `[${roll.faces.map((face) => FACE_LETTERS[face - 1]).join(" ")}]`;
  return roll.lost.length === roll.faces.length ? `${faces} skip` : faces;
};

const PIECE_WORDS: Record<PieceKind, string> = { pawn: "pawn", knight: "knight", bishop: "bishop", rook: "rook", queen: "queen", king: "king" };
export const faceWord = (face: number) => PIECE_WORDS[kindOf(face)];

export type DiceOptions = { mode?: DiceMode; seed?: number };

export function createDiceChess(options: DiceOptions = {}) {
  return defineVariant<DiceExtra>({
    id: "dice-chess",
    name: "Dice Chess",
    tagline: "Foundry Chess",
    summary: "Roll the die, move what it tells you. No check, no checkmate: capture the king to win.",
    rules: [
      { title: "Roll, then move", text: "Every turn starts with a roll: 1 pawn, 2 knight, 3 bishop, 4 rook, 5 queen, 6 king. You must move a piece of the kind you rolled." },
      { title: "Skipped turns", text: "If no piece of the rolled kind can move, your turn is skipped and your opponent rolls." },
      { title: "Capture the king", text: "There is no check and no checkmate. Kings may stand on attacked squares and move into danger. You win by capturing the enemy king." },
      { title: "Special moves", text: "Castling is a king move, so it needs a 6; with no check it is allowed even when the king is attacked. En passant is a pawn move and only possible as your very next move. A pawn that reaches the last rank promotes to a queen, rook, bishop or knight." },
      { title: "Two dice", text: "In two-dice mode you roll two dice and make two moves, one per die, in any order. The same piece may move twice. A die with no legal move is lost." },
      { title: "Draws", text: "A hundred moves in a row with no capture and no pawn move is a draw. There is no stalemate or repetition draw: the dice keep the game moving." }
    ],
    credit: "Dice Chess is a traditional chess variant played in many forms. This app is an independent implementation of the common rules.",
    hideStandardRules: true,

    royal: null,
    initExtra: () => ({ mode: options.mode ?? 1, seed: options.seed ?? 1, dice: [], roll: null }),
    setup: (state) => ({ ...state, extra: { ...state.extra, mode: options.mode ?? preferredMode(), seed: options.seed ?? randomSeed() } }),

    // Only pieces of a rolled kind may move.
    isLegal: (state, move) => state.extra.dice.includes(faceOf(move.pieceKind)),
    applyMove: applyDiceMove,

    extraActions: (state) =>
      state.extra.dice.length === 0 && !kingCaptured(state)
        ? [{ id: "roll", player: state.currentPlayer, label: state.extra.mode === 2 ? "Roll the dice" : "Roll the die" }]
        : [],
    applyAction(state, _action, std) {
      const { seed, faces } = rollFaces(state.extra.seed, state.extra.mode);
      return withRoll(state, faces, std, seed);
    },
    actionNotation: (_state, next) => (next.extra.roll ? rollNotation(next.extra.roll) : "roll"),

    outcome(state) {
      const white = findKind(state.board, "white", "king");
      const black = findKind(state.board, "black", "king");
      if (!black) return { winner: "white", reason: "king-captured", message: "White captured the king" };
      if (!white) return { winner: "black", reason: "king-captured", message: "Black captured the king" };
      if (state.halfmoveClock >= 100) return { winner: null, reason: "fifty-move", message: "Draw: 100 moves without a capture or pawn move" };
      return null;
    },

    turnPrompt(state) {
      const name = playerName(state.currentPlayer);
      const dice = state.extra.dice;
      if (!dice.length) return `${name} to roll`;
      const kinds = [...new Set(dice.map(faceWord))];
      return `${name}: move a ${kinds.join(" or a ")}`;
    },

    // Kings are the prize but never stand still on the material count.
    pieceValues: { king: 0 }
  });
}

// The dice mode chosen on the home screen (kept per device). Workers have no storage: default 1.
const MODE_KEY = "dice-chess:mode";
export function preferredMode(): DiceMode {
  try {
    return localStorage.getItem(MODE_KEY) === "2" ? 2 : 1;
  } catch {
    return 1;
  }
}
export function setPreferredMode(mode: DiceMode) {
  try {
    localStorage.setItem(MODE_KEY, String(mode));
  } catch {
    // Private mode: the choice lasts for this page load.
  }
}

export const diceChess = createDiceChess();
