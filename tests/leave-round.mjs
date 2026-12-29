import assert from "node:assert/strict";
import { createRound } from "@unobash/game-engine";
import { withdrawPlayer } from "../apps/server/dist/routes/rooms.js";
for (const direction of [-1, 1]) {
  for (const id of ["a","b","c","d"]) {
    const round = createRound(["a","b","c","d"]);
    Object.assign(round, { direction, currentPlayerIndex: 1, phase: "AWAITING_PLAY" });
    const cards = s => s.drawPile.length + s.players.reduce((n,p) => n+p.hand.length,0);
    const count = cards(round);
    const next = withdrawPlayer(round, id);
    assert.equal(cards(next), count);
    assert.equal(next.players[next.currentPlayerIndex].id, id === "b" ? direction === 1 ? "c" : "a" : "b");
  }
}
assert.equal(withdrawPlayer(createRound(["a","b"]), "a").winnerId, "b");
console.log("Leave and turn order passed");
