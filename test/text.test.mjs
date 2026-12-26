import assert from "node:assert/strict";
import { test } from "node:test";
import { encode, formatDuration, inspect } from "../js/text.js";
import { charKey, COMBOS, MOD } from "../js/keys.js";
import { TEST_TEXT } from "../js/testtext.js";

test("Testtext ist vollständig tippbar", () => {
  assert.deepEqual(inspect(TEST_TEXT), { replaced: [], missing: [] });
});
test("Handyzeichen werden als vereinfacht gemeldet, Emoji als nicht tippbar", () => {
  assert.deepEqual(inspect("„Ja“ … 👍"), { replaced: ["„", "“", "…"], missing: ["👍"] });
});
test("zerlegte Umlaute und Windows-Zeilenenden werden vereinheitlicht", () => {
  assert.equal(new TextDecoder().decode(encode("a\u0308\r\nb")), "ä\nb");
});
test("QWERTZ: Strg+Z und Strg+Y nicht vertauscht", () => {
  assert.equal(charKey("z"), 0x1c);
  assert.equal(charKey("y"), 0x1d);
  const undo = COMBOS.find((c) => c.hint === "Strg+Z");
  assert.deepEqual([undo.mod, undo.key], [MOD.ctrl, 0x1c]);
});
test("Dauer", () => assert.equal(formatDuration(75), "1 min 15 s"));
