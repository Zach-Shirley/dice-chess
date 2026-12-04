// The Dice Chess bot. The starter's alpha-beta search assumes both sides choose every move, which
// is wrong when a die decides what may move, so this bot runs its own small expectimax:
//
//   - It lists every way to play its current roll (one move, or two in two-dice mode).
//   - Each resulting position is scored for the opponent's next roll: averaged over every roll
//     (Hard), or from a chance-weighted estimate of what that roll can capture (Easy, Medium).
//   - A capture of the king ends the game, so it is always taken, and a king standing where the
//     opponent's likely roll can take it is treated as the danger it is.
import { findKind, opponentOf, type Move, type Player, type StdRules } from "../engine";
import { applyDiceMove, faceOf, kingCaptured, withRoll, type DiceState } from "./dice";

const WIN = 1_000_000;
// What a king in reach is worth when weighing chances (a capture there ends the game).
const KING_STAKE = 6_000;

type Level = "easy" | "medium" | "hard";
const LEVELS: Record<Level, { depth: number; noise: number; randomChance: number }> = {
  easy: { depth: 0, noise: 260, randomChance: 0.35 },
  medium: { depth: 0, noise: 40, randomChance: 0.05 },
  hard: { depth: 1, noise: 0, randomChance: 0 }
};

type TurnEnd = { first: Move; end: DiceState };

// Every way the side to move can play its dice, as the position after the whole turn.
export function turnEnds(state: DiceState, std: StdRules, firstMoveLimit = Infinity, me?: Player): TurnEnd[] {
  const mover = state.currentPlayer;
  let firsts = std.legalMoves(state);
  if (firsts.length > firstMoveLimit) {
    // Prune the first move by a quick look at the position it leaves.
    const judge = me ?? mover;
    const sign = judge === mover ? 1 : -1;
    firsts = firsts
      .map((move) => ({ move, score: sign * quick(applyDiceMove(state, move, std), judge, std) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, firstMoveLimit)
      .map((entry) => entry.move);
  }
  const out: TurnEnd[] = [];
  for (const first of firsts) {
    const next = applyDiceMove(state, first, std);
    if (kingCaptured(next) || next.currentPlayer !== mover) out.push({ first, end: next });
    else for (const second of std.legalMoves(next)) out.push({ first, end: applyDiceMove(next, second, std) });
  }
  return out;
}

function terminal(state: DiceState, me: Player): number | null {
  if (!findKind(state.board, opponentOf(me), "king")) return WIN;
  if (!findKind(state.board, me, "king")) return -WIN;
  return null;
}

function quick(state: DiceState, me: Player, std: StdRules): number {
  return terminal(state, me) ?? std.evaluate(state, me);
}

// For each die face, the best capture `player` could make with that piece kind right now
// (victim minus a share of the attacker if the square is defended; a king is the whole game).
function bestCaptures(state: DiceState, player: Player, std: StdRules): number[] {
  const best = [0, 0, 0, 0, 0, 0];
  const enemy = opponentOf(player);
  for (const move of std.pseudoLegalMoves(state, player, { tacticalOnly: true })) {
    let gain = 0;
    const capture = move.captures[0];
    if (capture) {
      const victim = state.board[capture.row][capture.col];
      if (!victim) continue;
      if (victim.kind === "king") gain = KING_STAKE;
      else {
        gain = std.pieceValue(victim.kind);
        // A defended square costs the attacker, if the defender rolls the right piece: half.
        if (std.isSquareAttacked(state, move.to, enemy)) gain -= std.pieceValue(move.pieceKind) * 0.5;
      }
    }
    if (move.promotion) gain += std.pieceValue(move.promotion) - std.pieceValue("pawn");
    const face = faceOf(move.pieceKind) - 1;
    if (gain > best[face]) best[face] = gain;
  }
  return best;
}

// The capture `player` expects from its next roll.
function expectedCapture(state: DiceState, player: Player, std: StdRules): number {
  const best = bestCaptures(state, player, std);
  if (state.extra.mode === 1) return best.reduce((sum, gain) => sum + gain, 0) / 6;
  let sum = 0;
  for (const a of best) for (const b of best) sum += Math.max(a, b);
  return sum / 36;
}

// Score for `me` of a position where a turn has just ended (the side to move must roll).
export function leafScore(state: DiceState, me: Player, std: StdRules): number {
  const done = terminal(state, me);
  if (done !== null) return done;
  const roller = state.currentPlayer;
  const other = opponentOf(roller);
  let score = std.evaluate(state, me);
  // The side about to roll gets its expected capture; the other side's threats wait a turn.
  score += (roller === me ? 1 : -1) * 0.9 * expectedCapture(state, roller, std);
  score += (other === me ? 1 : -1) * 0.25 * expectedCapture(state, other, std);
  return score;
}

// Every roll with its probability.
export function rollOutcomes(mode: 1 | 2): { faces: number[]; weight: number }[] {
  const out: { faces: number[]; weight: number }[] = [];
  for (let a = 1; a <= 6; a += 1) {
    if (mode === 1) out.push({ faces: [a], weight: 1 / 6 });
    else for (let b = a; b <= 6; b += 1) out.push({ faces: [a, b], weight: a === b ? 1 / 36 : 2 / 36 });
  }
  return out;
}

class Search {
  timedOut = false;
  constructor(
    private readonly std: StdRules,
    private readonly me: Player,
    private readonly deadline: number,
    private readonly now: () => number
  ) {}

  // A turn just ended: average over the next player's rolls.
  afterTurn(state: DiceState, depth: number): number {
    const done = terminal(state, this.me);
    if (done !== null) return done;
    if (depth <= 0) return leafScore(state, this.me, this.std);
    if (this.now() > this.deadline) {
      this.timedOut = true;
      return leafScore(state, this.me, this.std);
    }
    let sum = 0;
    for (const { faces, weight } of rollOutcomes(state.extra.mode)) sum += weight * this.bestTurn(withRoll(state, faces, this.std), depth - 1);
    return sum;
  }

  // The side to move holds a roll: it picks its best way to play it.
  bestTurn(state: DiceState, depth: number): number {
    const done = terminal(state, this.me);
    if (done !== null) return done;
    // The roll had no legal move: the turn was skipped.
    if (state.extra.dice.length === 0) return this.afterTurn(state, depth);
    const mine = state.currentPlayer === this.me;
    let best = mine ? -Infinity : Infinity;
    for (const { end } of turnEnds(state, this.std, state.extra.mode === 2 ? 5 : Infinity, this.me)) {
      const score = this.afterTurn(end, depth);
      best = mine ? Math.max(best, score) : Math.min(best, score);
    }
    return best;
  }
}

// The bot's choice for the side to move: "roll", or the id of the move to play now.
export function chooseDiceMove(
  state: DiceState,
  me: Player,
  random: () => number,
  std: StdRules,
  level: string,
  now: () => number = () => (typeof performance !== "undefined" ? performance.now() : Date.now()),
  timeLimitMs = 1500
): string | null {
  if (state.extra.dice.length === 0) return kingCaptured(state) ? null : "roll";
  const settings = LEVELS[(level as Level) in LEVELS ? (level as Level) : "medium"];
  const ends = turnEnds(state, std);
  if (ends.length === 0) return null;
  // Capturing the king wins on the spot.
  const winning = ends.find(({ first }) => first.captures.some((capture) => state.board[capture.row][capture.col]?.kind === "king"));
  if (winning) return winning.first.id;
  if (random() < settings.randomChance) return ends[Math.floor(random() * ends.length)].first.id;

  let scored = ends.map((entry) => ({ ...entry, score: leafScore(entry.end, me, std) }));
  if (settings.depth > 0) {
    // Search the most promising plans first and as many as the clock allows.
    scored.sort((a, b) => b.score - a.score);
    const search = new Search(std, me, now() + timeLimitMs, now);
    const limit = state.extra.mode === 2 ? 12 : scored.length;
    scored = scored.map((entry, index) => {
      if (index >= limit || search.timedOut) return { ...entry, score: entry.score - 1e7 };
      const deep = search.afterTurn(entry.end, settings.depth);
      return { ...entry, score: search.timedOut ? entry.score - 1e7 : deep };
    });
  }
  if (settings.noise > 0) scored = scored.map((entry) => ({ ...entry, score: entry.score + (random() * 2 - 1) * settings.noise }));
  scored.sort((a, b) => b.score - a.score);
  return scored[0].first.id;
}

