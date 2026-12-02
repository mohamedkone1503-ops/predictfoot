import { test } from "node:test";
import assert from "node:assert/strict";
import { fullName } from "../lib/data/footballData.ts";

test("team names are shown in full, in French where the name differs", () => {
  assert.equal(fullName("FC Barcelona"), "FC Barcelone");
  assert.equal(fullName("Club Atlético de Madrid"), "Atlético de Madrid");
  assert.equal(fullName("Manchester United FC"), "Manchester United FC");
  assert.equal(fullName("Paris Saint-Germain FC"), "Paris Saint-Germain FC");
  assert.equal(fullName("FC Bayern München"), "Bayern Munich");
});
