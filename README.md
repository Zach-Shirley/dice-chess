# Dice Chess

Chess where the dice decide. Every turn you roll, and you must move the piece the die names. There is no check and no checkmate: you win by capturing the king.

**Live:** https://dice-chess.vercel.app

**Status:** Playable v1.0 (2026-12-04): full rules with one or two dice, an animated dice tray, a dice-aware bot at three strengths, pass-and-play and offline install.

![The dice tray under the board: White rolled a knight, and the knights that can move are lit](docs/screenshots/roll.jpg)

## How to play

1. **Roll.** Press **Roll** (or Space or R). 1 is a pawn, 2 a knight, 3 a bishop, 4 a rook, 5 a queen, 6 a king.
2. **Move a piece of that kind.** The pieces you may move are lit on the board.
3. **No legal move? Your turn is skipped,** and your opponent rolls.
4. **Capture the king to win.** There is no check: kings may stand on attacked squares, and a king the other side can reach is pulsing red, so watch it.
5. **Pawns promote** to a queen, rook, bishop or knight. Castling is a king move (a 6) and is allowed even when the king is attacked. En passant is a pawn move and only works as your very next move.
6. **Two dice** (pick it on the home screen): roll two dice and make two moves, one per die, in any order. A die with no legal move is lost.
7. **Draws:** 100 moves in a row without a capture or pawn move. There is no stalemate or repetition draw.

## What it is

- **Full dice-chess rules** on a standard board, with one or two dice.
- **An animated dice tray** under the board: the dice tumble and land, show the piece they name, dim once used and get crossed out when they can't be played. Rolling and skipped turns have their own sounds.
- **A bot that plays the roll it gets.** It lists every way to play its dice and weighs each result against the opponent's next roll: Hard averages over all of them, Easy and Medium use a chance-weighted look at what each roll could capture. It always takes a king it can reach and keeps its own king away from likely captures.
- **Play modes:** vs bot (Easy, Medium, Hard) as either colour, or pass-and-play. Undo (it can't re-roll: the dice come from a seed in the game state), resign, a move list that shows each roll, material counts.
- **Installable and offline** (web app manifest and service worker). It works at a domain root or under any sub-path (`/play/dice-chess/` in the Foundry Arcade). The game in progress is saved.

## Run it locally

```powershell
npm install
npm run dev        # http://127.0.0.1:5173
npm test           # rules, perft, bot and Dice Chess tests
npm run build      # type-check and build to dist/ (with the offline service worker)
```

Build for a sub-path: `npx vite build --base=/play/dice-chess/`.

## How it works

Copied from the [Foundry chess starter](https://github.com/Zach-Shirley/chess-starter).

- `src/variant/dice.ts` holds the rules:
  - **`royal: null`** turns off check, so king capture ends the game in **`outcome`**.
  - The roll is a turn action (**`extraActions`**, **`applyAction`**). Its faces come from a seeded generator in **`extra`**, so a game is reproducible and the state stays plain JSON.
  - **`isLegal`** allows only the rolled piece kinds.
  - **`applyMove`** spends a die, keeps the same player to move while a die is left, and passes the turn when the dice are used up or can't be played.
- `src/variant/dice-bot.ts` is the bot's expectimax over rolls, plugged in through `botChoice`. The starter's alpha-beta search assumes every move is chosen, which dice break.
- `src/variant/ui.tsx` draws the dice tray, the lit pieces and the king warnings.
- Small starter changes:
  - an `actionNotation` hook, so the log shows `[N]` or `[R] skip`;
  - `botChoice` now receives the bot level;
  - a `boardFooter` slot under the board;
  - variant sounds.

## Verification

PENDING

## Known limitations

- No online multiplayer, clocks or PGN export.
- Hard looks one full roll ahead; it does not plan several turns of dice.
- Two-dice mode doesn't force you to use both dice when an ordering would allow it (common house rules differ).

## Story

Zach is building a family of chess variants for the Foundry Arcade, one repo per variant, each copied from a shared chess starter. Dice Chess adds luck to chess: every roll is a puzzle, and a lucky 6 next to the enemy king ends the game. Built in one session on 2026-12-04.

## AI assistance and Zach's role

Built by Claude (Anthropic) coding agents in Zach's Foundry workflow. Zach picked the variant and set the requirements and publication standard. The agent wrote the variant, bot, tests and docs, and an AI browser tester (Claude Haiku) played the live build.

## License

None. All rights reserved; source is public to read.
