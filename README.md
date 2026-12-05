# Dice Chess

Chess where the dice decide. Every turn you roll, and you must move the piece the die names. There is no check and no checkmate: you win by capturing the king.

**Live:** https://zach-shirley.github.io/dice-chess/ (GitHub Pages, deployed by `.github/workflows/pages.yml` on every push to `main`)

**Status:** Playable v1.0 (2026-12-04): full rules with one or two dice, an animated dice tray, a dice-aware bot at three strengths, pass-and-play and offline install.

![The dice tray under the board: White rolled a knight, and the knights that can move are lit](docs/screenshots/roll.jpg)

<img src="docs/screenshots/phone.jpg" alt="Dice Chess on a phone: the dice tray and Roll button sit right under the board" width="260">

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

Build for a sub-path: `npx vite build --base=/play/dice-chess/`. GitHub Pages builds with `BASE_PATH=/dice-chess/`.

## How it works

Copied from the [Foundry chess starter](https://github.com/Zach-Shirley/chess-starter).

- `src/variant/dice.ts` holds the rules:
  - **`royal: null`** turns off check, so king capture ends the game in **`outcome`**.
  - The roll is a turn action (**`extraActions`**, **`applyAction`**). Its faces come from a seeded generator in **`extra`**, so a game is reproducible and the state stays plain JSON.
  - **`isLegal`** allows only the rolled piece kinds.
  - **`applyMove`** spends a die, keeps the same player to move while a die is left, and passes the turn when the dice are used up or can't be played.
- `src/variant/dice-bot.ts` is the bot's expectimax over rolls, plugged in through `botChoice`. The starter's alpha-beta search assumes every move is chosen, which dice break.
- `src/variant/ui.tsx` draws the dice tray, the lit pieces and the king warnings.
- Small starter changes (plus `scripts/e2e-bot-game.mjs` now rolls):
  - an `actionNotation` hook, so the log shows `[N]` or `[R] skip`;
  - `botChoice` now receives the bot level;
  - a `boardFooter` slot under the board;
  - variant sounds.

## Verification

- **Automated (`npm test`, 145 tests):**
  - Dice Chess (`tests/dice.test.ts`, 30 tests):
    - **Rolling:** every turn starts with a roll and no move. The roll comes from the seed in the state (the same state gives the same roll, so undo can't re-roll). The die is fair (12,000 rolls, each face within 10% of a sixth). New games get a fresh seed, and the log records the roll.
    - **Moves:** a knight roll offers exactly the four knight moves, a pawn roll all sixteen pawn moves, and promotion offers all four pieces.
    - **Skips:** bishop, rook, queen and king rolls skip at the start, including through the real roll action with `[R] skip` in the log. A boxed-in side just waits (no stalemate), and a skipped turn loses an en passant chance.
    - **King capture:** capturing the king wins. An attacked king may stay put, and a king may step onto an attacked square. Castling needs a 6 and is allowed while attacked. 100 quiet moves is a draw.
    - **Two dice:** one move per die in either order, doubles moving the same piece twice, a dead die lost, both dead skipping the turn (Black's skip advances the move number), and a king capture with the first die ending the game.
    - **Bot:** it rolls when it must, always takes the king (every level), takes a free queen with the piece it rolled, and walks its king out of reach. Hard beat Easy by at least three games in eight seeded one-die games, a Hard-vs-Medium two-dice game played legally to the end, and all games stayed plain JSON.
  - The starter's perft, rules and bot suites pass. Its timed tests can run out of time on a heavily loaded machine. They all passed once the load cleared.
- **Browser (headless Playwright, built app):**
  - On desktop (1280x860) and phone (390x844, touch), 40 pass-and-play turns rolled, moved and skipped through the UI. The lit pieces matched the movable ones, the log showed `[N]`, `[R] skip` and so on, and there was no horizontal overflow and no console errors.
  - A full game against the Hard bot (27 human rolls, 94 log entries) ended with the game-over dialog, also with no errors.
  - A `/dice-chess/` sub-path build references its assets under that path.
- **AI browser tester (Claude Haiku), live GitHub Pages site:** pass, no console errors.
  - The home screen's One die / Two dice toggle works, and the rules card covers the dice mapping, skips, king capture, castling, promotion, two dice and draws.
  - One die: the dice animate, land and name the piece, only that kind is lit, and skips show "Turn skipped" and `[Q] skip` in the log.
  - Two dice: two moves in one turn ("second move"), and a dead die is struck through with "lost the bishop roll".
  - Vs the Medium bot: it rolled and moved on its own and took a hanging pawn. When the tester left its king attacked by a pawn, the bot captured it as soon as it rolled a pawn, and the "You lose - Black captured the king" dialog appeared.
- **Not tested:** real phones (emulated only), sound on real speakers, installing the app on iOS.

- **Polish pass (2026-12-04):**
  - A second AI play-tester checked the bot levels, undo (it returns to before the roll and rolls the same again), two dice against the bot, and phones. It passed.
  - On phones the dice tray now fits on one row with a short "Roll" button.
  - The messages for a die with no legal move are clearer.
  - The game-over dialog labels its totals as material.

- **Polish pass 2 (2026-12-04): move list, undo, rules, sound and animation.**
  - Earlier moves in the move list are buttons that go back to that position (against a bot, to the start of your turn).
  - Undo and going back now feed a **Redo** button. Ctrl+Z undoes, Ctrl+Y or Ctrl+Shift+Z redoes, and `?` opens the rules.
  - The rules open automatically the first time a device starts a game.
  - New sounds for a game starting and for undo. A ring bursts from the square of a capture, the newest move pops into the list, and moves within one turn are spaced apart.
  - `src/ui/timeline.ts` holds the undo/redo/go-back logic as pure functions, with 6 tests in `tests/timeline.test.ts`.
  - A headless browser check of the built app passed with no console errors. It covered the first-game rules overlay (shown once only), Ctrl+Z, Ctrl+Y, the Redo button, clicking an earlier move, `?`, and Undo/Redo against the bot.
  - AI play-testers (Claude Haiku, one per game, on local builds of this code) passed every game, with no functional bugs:
    - the rules overlay shows once only;
    - clicking a move jumps back, and Redo returns;
    - Ctrl+Z, Ctrl+Y and the buttons work, and a new move clears Redo;
    - Undo against the Medium bot returns to your turn;
    - all five footer buttons fit on a phone;
    - the capture burst was confirmed only through the page's code: screenshots came too late to see it.
  - Fixes from that run:
    - each move button now has its own label for screen readers ("Go back to after e4");
    - the key handler ignores key events that don't come from an element;
    - Shift+/ also opens the rules.

## Timed games (clock pass)

- **Chess clocks.** Pick a clock on the home screen: Off, 3+2, 5+3 or 10+5 (minutes each, plus seconds added per turn). The choice is remembered on this device and used for new Pass & Play and bot games.
- Each player bar shows its side's time. The clock of the side to move runs from the first move, and finishing a turn adds the increment. It pauses while the rules, a dialog or the promotion picker is open. Under 20 seconds it turns red, and under 10 it shows tenths.
- Running out of time loses the game. Undo, Redo and going back to a move are locked after a timeout. Undo during a game does not refund time.
- A reload or closing the tab mid-game keeps both clocks.
- Verified by a headless check of the built app (picker, increment, reload, flag, Off) and `tests/clock.test.ts`.

## Hints, records and move export

- **Hint** (lightbulb in the game panel, or the H key): the hard bot's pick for your position. The status box names the move, the piece is outlined and selected, and its target square pulses, so one click plays it. The hint disappears as soon as the position changes. When the best step is a button (such as a roll), the hint names the button and never reveals a random result.
- **Record against the bots:** the Play a Bot dialog shows your wins, draws and losses against the chosen level, with a Reset. A finished bot game counts once, and the game-over dialog shows the updated record and how many hints you used.
- **Copy moves** (clipboard button in the game panel, or in the game-over dialog): copies the game as PGN-style text with a header (players, date, time control, result) and numbered moves.
- Verified by a headless check of the built app (hint, copy, record, game-over note), `tests/extras.test.ts` and a Haiku play-test.
- Play-test results: two Haiku testers played all five games with hints, copying, records, clocks, undo and Pass & Play. Fixed after their run: a bot game resigned before any move now counts toward the record; pressing H again on the same position no longer counts another hint; the hint stays shut while a dialog is open. A report of the clock running on the wrong side in Dice Chess did not reproduce (40 headless samples through rolls and bot turns).

## Known limitations

- No online multiplayer. Copied moves use this game's own notation, so standard chess apps may not import them. A timeout always wins for the other side, even when they could not checkmate.
- Hard looks one full roll ahead; it does not plan several turns of dice.
- Two-dice mode doesn't force you to use both dice when an ordering would allow it (common house rules differ).

## Story

Zach is building a family of chess variants for the Foundry Arcade, one repo per variant, each copied from a shared chess starter. Dice Chess adds luck to chess: every roll is a puzzle, and a lucky 6 next to the enemy king ends the game. Built in one session on 2026-12-04.

## AI assistance and Zach's role

Built by Claude (Anthropic) coding agents in Zach's Foundry workflow. Zach picked the variant and set the requirements and publication standard. The agent wrote the variant, bot, tests and docs, and an AI browser tester (Claude Haiku) played the live build.

## License

None. All rights reserved; source is public to read.
