// THE ONE PLACE THAT PICKS THE GAME. The app, the bot (including its Web Worker) and the saved
// games all play whatever variant is exported here.
import type { Variant } from "../engine";
import { diceChess } from "./dice";
import { chooseDiceMove } from "./dice-bot";

export const VARIANT: Variant = {
  ...diceChess,
  // The dice bot makes every choice itself (rolling included); see dice-bot.ts.
  botChoice: (state, me, random, std, level) => chooseDiceMove(state, me, random, std, level)
};
