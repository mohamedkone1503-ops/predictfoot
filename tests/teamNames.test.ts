import { test } from "node:test";
import assert from "node:assert/strict";
import { fullName } from "../lib/data/footballData.ts";

test("team names are shown in full, without legal suffixes", () => {
  assert.equal(fullName("FC Barcelona"), "Barcelona");
  assert.equal(fullName("Club Atlético de Madrid"), "Atlético Madrid");
  assert.equal(fullName("Manchester United FC"), "Manchester United");
  assert.equal(fullName("Paris Saint-Germain FC"), "Paris Saint-Germain");
  assert.equal(fullName("AC Milan"), "AC Milan");
  assert.equal(fullName("FC Internazionale Milano"), "Inter Milan");
});
