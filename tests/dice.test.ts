// Dice Chess: rolling, moving what you rolled, skipped turns, king capture, two-dice turns and the bot.
import { describe, expect, it } from "vitest";
import { chooseBotMove } from "../src/bot";
import { createEngine, type GameState, type Variant } from "../src/engine";
import { createDiceChess, faceOf, rollFaces, withRoll, type DiceExtra, type DiceOptions, type DiceState } from "../src/variant/dice";
import { chooseDiceMove, rollOutcomes } from "../src/variant/dice-bot";

function makeEngine(options: DiceOptions = {}) {
  const variant: Variant<DiceExtra> = {
    ...createDiceChess({ seed: 1, ...options }),
    botChoice: (state, me, random, std, level) => chooseDiceMove(state, me, random, std, level)
  };
  return createEngine(variant);
}

const engine = makeEngine();
const engine2 = makeEngine({ mode: 2 });
type Engine = typeof engine;
const ids = (state: GameState, e: Engine = engine) => e.legalMoves(state).map((move) => move.id).sort();
const extra = (state: GameState) => (state as DiceState).extra;
// A position with the side to move holding `faces`, with the status brought up to date.
function rolled(fen: string, faces: number[], e: Engine = engine): DiceState {
  const base = e.fromFen(fen) as DiceState;
  const next = withRoll(base, faces, e.std);
  const status = e.outcome(next);
  return { ...next, status: status ? (status.winner ? { phase: "won", ...status } : { phase: "draw", ...status }) : base.status } as DiceState;
}
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
function seeded(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
}

describe("rolling", () => {
  it("every turn starts with a roll and no move", () => {
    const state = engine.createInitialState();
    expect(engine.legalMoves(state)).toEqual([]);
    expect(engine.actions(state).map((action) => action.id)).toEqual(["roll"]);
    expect(state.status).toMatchObject({ phase: "playing", message: "White to roll" });
  });

  it("the roll comes from the seed in the game state: same state, same roll; undo can't re-roll", () => {
    const a = makeEngine({ seed: 99 }).createInitialState();
    const b = makeEngine({ seed: 99 }).createInitialState();
    const first = makeEngine({ seed: 99 }).apply(a, "roll");
    expect(extra(first).roll?.faces).toEqual(extra(makeEngine({ seed: 99 }).apply(b, "roll")).roll?.faces);
    expect(extra(engine.apply(a, "roll")).roll?.faces).toEqual(extra(first).roll?.faces);
    expect(extra(first).seed).not.toBe(extra(a).seed);
  });

  it("the die is fair: each face about a sixth of the time", () => {
    const counts = [0, 0, 0, 0, 0, 0];
    let seed = 12345;
    for (let i = 0; i < 12000; i += 1) {
      const step = rollFaces(seed, 1);
      seed = step.seed;
      counts[step.faces[0] - 1] += 1;
    }
    for (const count of counts) expect(count).toBeGreaterThan(1800), expect(count).toBeLessThan(2200);
  });

  it("new games get a fresh random seed", () => {
    const random = createDiceChess();
    const seeds = new Set(Array.from({ length: 5 }, () => createEngine(random).createInitialState().extra.seed));
    expect(seeds.size).toBeGreaterThan(1);
  });

  it("the move log records the roll", () => {
    let state: GameState = engine.createInitialState();
    state = engine.apply(state, "roll");
    expect(state.moveLog.at(-1)).toMatchObject({ tag: "action", id: "roll" });
    expect(state.moveLog.at(-1)?.notation).toMatch(/^\[[PNBRQK]\]/);
  });
});

describe("moving what you rolled", () => {
  it("1 is a pawn, 2 a knight ... 6 a king", () => {
    expect(["pawn", "knight", "bishop", "rook", "queen", "king"].map((kind) => faceOf(kind as never))).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("a knight roll offers only knight moves, then the turn passes", () => {
    const state = rolled(START, [2]);
    expect(ids(state)).toEqual(["b1a3", "b1c3", "g1f3", "g1h3"]);
    expect(engine.variant.turnPrompt?.(state, engine.std)).toBe("White: move a knight");
    const next = engine.apply(state, "g1f3");
    expect(next.currentPlayer).toBe("black");
    expect(extra(next).dice).toEqual([]);
    expect(engine.actions(next).map((action) => action.id)).toEqual(["roll"]);
  });

  it("a pawn roll offers all sixteen pawn moves", () => {
    expect(ids(rolled(START, [1]))).toHaveLength(16);
  });

  it("a pawn that reaches the last rank promotes to any piece", () => {
    const state = rolled("4k3/P7/8/8/8/8/8/4K3 w - - 0 1", [1]);
    expect(ids(state)).toEqual(["a7a8b", "a7a8n", "a7a8q", "a7a8r"]);
    expect(engine.apply(state, "a7a8n").board[0][0]).toMatchObject({ kind: "knight", player: "white" });
  });
});

describe("skipped turns", () => {
  it("a roll with no legal move skips the turn", () => {
    for (const face of [3, 4, 5, 6]) {
      const state = rolled(START, [face]);
      expect(state.currentPlayer).toBe("black");
      expect(extra(state).dice).toEqual([]);
      expect(extra(state).roll).toMatchObject({ player: "white", faces: [face], lost: [face] });
    }
  });

  it("through the real roll action, with a 'skip' in the log", () => {
    // Find a seed whose first roll is a bishop, rook, queen or king: no move at the start.
    let seed = 1;
    while (rollFaces(seed, 1).faces[0] <= 2) seed += 1;
    const e = makeEngine({ seed });
    const next = e.apply(e.createInitialState(), "roll");
    expect(next.currentPlayer).toBe("black");
    expect(next.moveLog.at(-1)?.notation).toMatch(/^\[[BRQK]\] skip$/);
    expect(e.actions(next).map((action) => action.id)).toEqual(["roll"]);
  });

  it("there is no stalemate: a side with nothing to move just waits", () => {
    // Black's king is boxed in by its own pawns; a king roll is simply skipped.
    const state = rolled("6rk/6pp/8/8/8/8/8/K7 b - - 0 1", [6]);
    expect(state.status.phase).toBe("playing");
    expect(state.currentPlayer).toBe("white");
  });

  it("skipping a turn loses an en passant chance", () => {
    // White just played e2e4; Black's d4 pawn could take en passant with a pawn roll.
    const fen = "4k3/8/8/8/3pP3/8/8/4K3 b - e3 0 1";
    expect(ids(rolled(fen, [1]))).toContain("d4e3");
    const skipped = rolled(fen, [3]);
    expect(skipped.enPassant).toBeNull();
  });
});

describe("no check: capture the king", () => {
  it("capturing the king wins", () => {
    const state = rolled("4k3/8/8/8/8/8/8/R3K2R w - - 0 1", [4]);
    // The rook on a1 can't reach e8 in one move; put the king in its path instead.
    const direct = rolled("k7/8/8/8/8/8/8/R3K3 w - - 0 1", [4]);
    expect(ids(direct)).toContain("a1a8");
    const won = engine.apply(direct, "a1a8");
    expect(won.status).toMatchObject({ phase: "won", winner: "white", reason: "king-captured" });
    expect(state.status.phase).toBe("playing");
  });

  it("an attacked king may stay put while another piece moves", () => {
    // Black's rook attacks the white king; White rolled a knight and may move it anyway.
    const state = rolled("4k3/8/8/8/8/8/8/1N2K2r w - - 0 1", [2]);
    expect(ids(state)).toEqual(["b1a3", "b1c3", "b1d2"]);
  });

  it("a king may step onto an attacked square", () => {
    const state = rolled("4k3/8/8/8/8/8/8/r3K3 w - - 0 1", [6]);
    expect(ids(state)).toContain("e1d1");
  });

  it("castling is a king move (6) and allowed while attacked", () => {
    const fen = "4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1";
    expect(ids(rolled(fen, [6]))).toEqual(expect.arrayContaining(["e1g1", "e1c1"]));
    expect(ids(rolled(fen, [4]))).not.toContain("e1g1");
  });

  it("100 moves without a capture or pawn move is a draw", () => {
    const state = engine.fromFen("4k3/8/8/8/8/8/8/R3K3 w - - 100 80");
    expect(state.status).toMatchObject({ phase: "draw", reason: "fifty-move" });
  });
});

describe("two dice", () => {
  it("roll two dice, make one move per die, in either order", () => {
    const state = rolled(START, [2, 1], engine2);
    expect(ids(state, engine2)).toHaveLength(4 + 16);
    const afterPawn = engine2.apply(state, "e2e4");
    expect(afterPawn.currentPlayer).toBe("white");
    expect(afterPawn.fullmoveNumber).toBe(1);
    expect(extra(afterPawn).dice).toEqual([2]);
    expect(ids(afterPawn, engine2)).toEqual(["b1a3", "b1c3", "g1e2", "g1f3", "g1h3"]);
    const done = engine2.apply(afterPawn, "g1f3");
    expect(done.currentPlayer).toBe("black");
    expect(extra(done).roll).toMatchObject({ faces: [2, 1], lost: [] });
  });

  it("doubles: the same piece may move twice", () => {
    const state = engine2.apply(rolled(START, [2, 2], engine2), "g1f3");
    expect(ids(state, engine2)).toContain("f3e5");
    expect(engine2.apply(state, "f3e5").currentPlayer).toBe("black");
  });

  it("a die with no legal move is lost", () => {
    const state = rolled(START, [2, 4], engine2);
    expect(extra(state).dice).toEqual([2]);
    expect(extra(state).roll?.lost).toEqual([4]);
    expect(engine2.apply(state, "g1f3").currentPlayer).toBe("black");
  });

  it("both dice dead: the turn is skipped; Black's skip advances the move number", () => {
    const state = rolled("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1", [5, 6], engine2);
    expect(state.currentPlayer).toBe("white");
    expect(state.fullmoveNumber).toBe(2);
  });

  it("capturing the king with the first die ends the game at once", () => {
    const state = rolled("k7/8/8/8/8/8/8/R3K1N1 w - - 0 1", [4, 2], engine2);
    expect(engine2.apply(state, "a1a8").status).toMatchObject({ phase: "won", winner: "white" });
  });
});

describe("bot", () => {
  it("rolls when it has to", () => {
    expect(chooseBotMove(engine, engine.createInitialState(), "hard", { random: seeded(3) })).toBe("roll");
  });

  it("always takes the king", () => {
    const state = rolled("k7/8/8/8/8/8/8/R3K3 w - - 0 1", [4]);
    for (const level of ["easy", "medium", "hard"] as const) {
      for (let seed = 1; seed <= 5; seed += 1) expect(chooseBotMove(engine, state, level, { random: seeded(seed) })).toBe("a1a8");
    }
  });

  it("takes a free queen with the piece it rolled", () => {
    const state = rolled("4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1", [2]);
    expect(chooseBotMove(engine, state, "medium", { random: seeded(123456) })).toBe("c3d5");
    expect(chooseBotMove(engine, state, "hard", { random: seeded(7) })).toBe("c3d5");
  });

  it("walks its king out of reach of a likely capture", () => {
    // A black rook on the e-file eyes the white king; White rolled a king.
    const state = rolled("k3r3/8/8/8/8/8/8/4K3 w - - 0 1", [6]);
    const id = chooseBotMove(engine, state, "hard", { random: seeded(4) })!;
    const next = engine.apply(state, id);
    const king = next.board.flat().findIndex((piece) => piece?.kind === "king" && piece.player === "white");
    expect(engine.std.isSquareAttacked(next, { row: Math.floor(king / 8), col: king % 8 }, "black")).toBe(false);
  });

  it("weights every roll correctly", () => {
    for (const mode of [1, 2] as const) expect(rollOutcomes(mode).reduce((sum, roll) => sum + roll.weight, 0)).toBeCloseTo(1);
    expect(rollOutcomes(2)).toHaveLength(21);
  });

  it("Hard beats Easy over one-die games, which stay legal and plain JSON", { timeout: 240_000 }, () => {
    let hardWins = 0;
    let easyWins = 0;
    for (const seed of [11, 22, 33, 44, 55, 66, 77, 88]) {
      const e = makeEngine({ seed });
      const random = seeded(seed);
      const hard = seed % 2 ? "white" : "black";
      let state: GameState = e.createInitialState();
      while (state.status.phase === "playing" && state.ply < 700) {
        const id = chooseBotMove(e, state, state.currentPlayer === hard ? "hard" : "easy", { random });
        expect(id).not.toBeNull();
        state = e.apply(state, id!);
      }
      expect(JSON.parse(JSON.stringify(state))).toEqual(state);
      if (state.status.phase === "won") state.status.winner === hard ? (hardWins += 1) : (easyWins += 1);
    }
    expect(hardWins).toBeGreaterThanOrEqual(easyWins + 3);
  });

  it("plays legal two-dice games to the end", { timeout: 240_000 }, () => {
    const e = makeEngine({ seed: 5, mode: 2 });
    const random = seeded(5);
    let state: GameState = e.createInitialState();
    while (state.status.phase === "playing" && state.ply < 600) {
      const id = chooseBotMove(e, state, state.currentPlayer === "white" ? "hard" : "medium", { random });
      expect(id).not.toBeNull();
      state = e.apply(state, id!);
    }
    expect(state.status.phase).not.toBe("playing");
  });
});
