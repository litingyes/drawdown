import assert from "node:assert/strict";
import test from "node:test";
import { isDrawdownRange, satisfiesDrawdownRange } from "@drawdown/extensions";

void test("the documented range subset matches", () => {
  assert.equal(satisfiesDrawdownRange("0.1.0", ">=0.1.0 <0.2.0"), true);

  assert.equal(satisfiesDrawdownRange("0.2.0", ">=0.1.0 <0.2.0"), false);

  assert.equal(satisfiesDrawdownRange("0.1.5", "^0.1.0"), true);

  assert.equal(satisfiesDrawdownRange("0.2.0", "^0.1.0"), false);

  assert.equal(satisfiesDrawdownRange("0.0.3", "^0.0.3"), true);

  assert.equal(satisfiesDrawdownRange("0.0.4", "^0.0.3"), false);

  assert.equal(satisfiesDrawdownRange("1.2.9", "~1.2.3"), true);

  assert.equal(satisfiesDrawdownRange("1.3.0", "~1.2.3"), false);

  assert.equal(satisfiesDrawdownRange("1.2.3", "1.2"), true);

  assert.equal(satisfiesDrawdownRange("1.3.0", "1.2"), false);

  assert.equal(satisfiesDrawdownRange("3.0.0", "1.0.0 || 3.0.0"), true);

  assert.equal(satisfiesDrawdownRange("2.0.0", "1.0.0 || 3.0.0"), false);

  assert.equal(satisfiesDrawdownRange("0.1.0", "*"), true);
});

void test("comparators use the next minor or major for partial versions", () => {
  assert.equal(satisfiesDrawdownRange("1.2.9", ">1.2"), false);

  assert.equal(satisfiesDrawdownRange("1.3.0", ">1.2"), true);

  assert.equal(satisfiesDrawdownRange("1.1.9", "<=1.2"), true);

  assert.equal(satisfiesDrawdownRange("1.3.0", "<=1.2"), false);

  assert.equal(satisfiesDrawdownRange("1.2.0", ">=1.2"), true);
});

void test("prerelease versions need an explicit prerelease range", () => {
  assert.equal(satisfiesDrawdownRange("1.0.0-alpha", ">=0.9.0"), false);

  assert.equal(satisfiesDrawdownRange("1.0.0-alpha", ">=1.0.0-alpha"), true);

  assert.equal(satisfiesDrawdownRange("1.0.0", ">=1.0.0-alpha"), true);
});

void test("invalid ranges and versions are rejected", () => {
  assert.equal(isDrawdownRange(">=0.1.0 <0.2.0"), true);

  assert.equal(isDrawdownRange("*"), true);

  assert.equal(isDrawdownRange("not a range"), false);

  assert.equal(isDrawdownRange("1.2.3 - 2.3.4"), false);

  assert.equal(satisfiesDrawdownRange("not-a-version", "*"), false);

  assert.equal(satisfiesDrawdownRange("0.1.0", "not a range"), false);
});
