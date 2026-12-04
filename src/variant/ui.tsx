// Presentation for Dice Chess: the dice tray under the board (roll button, tumbling dice, what the
// roll lets you move), a glow on the pieces the roll allows, a warning on kings that can be
// captured, and roll and skip sounds. Rules live in dice.ts.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Dices } from "lucide-react";
import { findKind, opponentOf, PLAYERS, playerName, type GameState, type MoveLogEntry, type Piece, type Player, type PlayerView, type Square, type TurnAction } from "../engine";
import { engine } from "../game";
import type { SoundName } from "../sound";
import { pieceSprite } from "../ui/PieceToken";
import { faceOf, faceWord, kindOf, type DiceExtra, type DiceState } from "./dice";

export type BoardFooterProps = {
  state: GameState;
  actions: TurnAction[];
  play: (id: string) => void;
  // The dice are still tumbling: moves wait until they land.
  rolling: boolean;
  // The bot plays this side (its rolls are automatic).
  botPlayer: Player | null;
};

export type VariantUi = {
  pieceBadge?: (view: PlayerView, piece: Piece, square: Square) => ReactNode;
  squareClassName?: (view: PlayerView, square: Square, piece: Piece | null, state: GameState) => string;
  panel?: (state: GameState, view: PlayerView, viewer: Player | null) => ReactNode;
  // Content right under the board.
  boardFooter?: (props: BoardFooterProps) => ReactNode;
  // True if boardFooter shows the turn actions, so the side panel does not repeat them.
  ownsActions?: boolean;
  // The sound for a move or action just played (`next` is the position after it). null: standard.
  sound?: (next: GameState, entry: MoveLogEntry) => SoundName | null;
};

// How long the dice tumble before they land.
export const ROLL_MS = 760;

// Pip positions on a 3x3 grid (0-8, row by row) for each face.
const PIPS: Record<number, number[]> = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

function Die({ face, player, status, tumbling, index }: { face: number | null; player: Player; status: "live" | "used" | "lost" | "idle"; tumbling: boolean; index: number }) {
  return (
    <span className={`die die-${player} die-${status} ${tumbling ? "tumbling" : ""}`} style={{ animationDelay: `${index * 70}ms` }} data-face={face ?? 0}>
      <span className="die-pips" aria-hidden="true">
        {Array.from({ length: 9 }, (_, cell) => (
          <span key={cell} className={face && PIPS[face].includes(cell) ? "pip on" : "pip"} />
        ))}
      </span>
    </span>
  );
}

// Marks each face of the roll as still to play, already played, or lost.
function faceStatuses(extra: DiceExtra, current: boolean): ("live" | "used" | "lost")[] {
  const roll = extra.roll!;
  const live = current ? [...extra.dice] : [];
  const lost = [...roll.lost];
  return roll.faces.map((face) => {
    const liveAt = live.indexOf(face);
    if (liveAt >= 0) {
      live.splice(liveAt, 1);
      return "live";
    }
    const lostAt = lost.indexOf(face);
    if (lostAt >= 0) {
      lost.splice(lostAt, 1);
      return "lost";
    }
    return "used";
  });
}

function DiceTray({ state, actions, play, rolling, botPlayer }: BoardFooterProps) {
  const dice = state as DiceState;
  const { roll, mode } = dice.extra;
  const toMove = dice.currentPlayer;
  const playing = dice.status.phase === "playing";
  // The roll on show belongs to the side to move (dice still to play) or is the previous one.
  const current = Boolean(roll && dice.extra.dice.length > 0 && roll.player === toMove);
  const shownPlayer = roll ? roll.player : toMove;
  const rollAction = actions.find((action) => action.id === "roll");

  // While tumbling, flash random faces.
  const [flicker, setFlicker] = useState<number[] | null>(null);
  useEffect(() => {
    if (!rolling || !roll) {
      setFlicker(null);
      return;
    }
    const timer = window.setInterval(() => setFlicker(roll.faces.map(() => 1 + Math.floor(Math.random() * 6))), 75);
    return () => window.clearInterval(timer);
  }, [rolling, roll]);

  // Space or R rolls, when rolling is the move.
  const rollRef = useRef(rollAction);
  rollRef.current = rollAction;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key !== " " && event.key.toLowerCase() !== "r") return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.closest("button, input, textarea, select, [role=dialog]") || target.isContentEditable)) return;
      if (!rollRef.current) return;
      event.preventDefault();
      play("roll");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [play]);

  const statuses = roll ? faceStatuses(dice.extra, current) : [];
  const faces: (number | null)[] = roll ? roll.faces : Array.from({ length: mode }, () => null);

  let message: ReactNode;
  if (!playing) message = dice.status.message;
  else if (rolling) message = `${playerName(shownPlayer)} rolls...`;
  else if (current && roll) {
    const live = dice.extra.dice;
    const kinds = [...new Set(live.map(faceWord))];
    const who = botPlayer === toMove ? `${playerName(toMove)} (bot) moves` : `${playerName(toMove)}, move`;
    message = (
      <>
        {who}{" "}
        {kinds.map((kind, i) => (
          <span key={kind}>
            {i ? " or " : ""}a <strong>{kind}</strong>
          </span>
        ))}
        {mode === 2 && roll.faces.length - live.length - roll.lost.length > 0 ? " (second move)" : null}
        {roll.lost.length ? <span className="dice-note"> · the {roll.lost.map(faceWord).join(" and ")} die has no legal move</span> : null}
      </>
    );
  } else if (roll && roll.lost.length === roll.faces.length) {
    message = (
      <>
        {playerName(roll.player)} rolled {roll.faces.map((face) => `a ${faceWord(face)}`).join(" and ")}: no legal move. <strong>Turn skipped.</strong>
      </>
    );
  } else if (roll && roll.lost.length) {
    message = `${playerName(roll.player)}'s ${roll.lost.map(faceWord).join(" and ")} die had no legal move, so it was skipped.`;
  } else message = botPlayer === toMove ? `${playerName(toMove)} (bot) is rolling.` : `${playerName(toMove)} to roll.`;

  return (
    <div className={`dice-tray ${current ? "has-roll" : ""}`} data-testid="dice-tray" aria-live="polite">
      <div className="dice-row">
        {faces.map((face, index) => {
          const shown = rolling && flicker ? flicker[index] ?? face : face;
          const status = !roll ? "idle" : rolling ? "live" : current ? statuses[index] : statuses[index] === "lost" ? "lost" : "used";
          return (
            <span className="die-slot" key={index}>
              <Die face={shown} player={shownPlayer} status={status} tumbling={rolling} index={index} />
              {roll && face && !rolling ? (
                <span className={`die-piece die-piece-${status}`} title={faceWord(face)}>
                  <img src={pieceSprite(shownPlayer, kindOf(face))} alt="" draggable="false" />
                  <span>{faceWord(face)}</span>
                </span>
              ) : (
                <span className="die-piece die-piece-blank" aria-hidden="true" />
              )}
            </span>
          );
        })}
      </div>
      <p className="dice-message" data-testid="dice-message">
        {message}
      </p>
      {rollAction ? (
        <button className="button primary dice-roll" type="button" data-action="roll" data-testid="roll" onClick={() => play("roll")} title="Roll (Space or R)">
          <Dices aria-hidden="true" size={20} />
          <span className="roll-long">{rollAction.label}</span>
          <span className="roll-short" aria-hidden="true">Roll</span>
        </button>
      ) : null}
    </div>
  );
}

// Ids of the pieces the side to move can move with its roll (cached per state).
const movableCache = new WeakMap<GameState, Set<string>>();
function movableIds(state: GameState): Set<string> {
  let ids = movableCache.get(state);
  if (!ids) {
    ids = new Set(engine.legalMoves(state).map((move) => move.pieceId));
    movableCache.set(state, ids);
  }
  return ids;
}

// The squares of each player's king that the other side attacks right now.
function kingsInDanger(state: GameState): Square[] {
  const out: Square[] = [];
  for (const player of PLAYERS) {
    const king = findKind(state.board, player, "king");
    if (king && engine.std.isSquareAttacked(state, king, opponentOf(player))) out.push(king);
  }
  return out;
}

export const VARIANT_UI: VariantUi = {
  squareClassName: (_view, square, piece, state) => {
    const classes: string[] = [];
    const dice = state as DiceState;
    if (state.status.phase === "playing" && piece && piece.player === state.currentPlayer && dice.extra.dice.includes(faceOf(piece.kind)) && movableIds(state).has(piece.id)) classes.push("dice-match");
    if (piece?.kind === "king" && state.status.phase === "playing" && kingsInDanger(state).some((king) => king.row === square.row && king.col === square.col)) classes.push("king-danger");
    if (piece && state.status.phase === "won" && state.status.reason === "king-captured") {
      // The piece that took the king.
      const last = state.moveLog[state.moveLog.length - 1];
      if (last?.to && last.to.row === square.row && last.to.col === square.col) classes.push("king-taker");
    }
    if (piece && state.status.phase === "won" && piece.kind === "king" && piece.player === state.status.winner) classes.push("king-victor");
    return classes.join(" ");
  },

  boardFooter: (props) => <DiceTray {...props} />,
  ownsActions: true,

  sound: (next, entry) => {
    if (entry.tag !== "action") return null;
    const roll = (next as DiceState).extra.roll;
    return roll && roll.lost.length === roll.faces.length ? "skip" : "roll";
  }
};
