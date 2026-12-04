import assert from "node:assert/strict";
import test from "node:test";
import {
  buildResultsHeading,
  DEFAULT_SEARCH_SORT,
  parseSearchSort,
} from "./search-filters.ts";

test("buildResultsHeading names a single vehicle type and joins multiple types", () => {
  assert.equal(buildResultsHeading(6, []), "6 vehicles");
  assert.equal(buildResultsHeading(1, []), "1 vehicle");
  assert.equal(buildResultsHeading(6, ["SEDAN"]), "6 sedans");
  assert.equal(buildResultsHeading(1, ["SUV"]), "1 SUV");
  assert.equal(buildResultsHeading(23, ["SUV", "SEDAN"]), "23 SUVs and sedans");
  assert.equal(buildResultsHeading(1, ["SUV", "SEDAN"]), "1 SUV or sedan");
});

test("parseSearchSort normalizes valid values and falls back to RECOMMENDED", () => {
  assert.equal(parseSearchSort(undefined), DEFAULT_SEARCH_SORT);
  assert.equal(parseSearchSort("price_asc"), "PRICE_ASC");
  assert.equal(parseSearchSort("PRICE_DESC"), "PRICE_DESC");
  assert.equal(parseSearchSort(["NEWEST"]), "NEWEST");
  assert.equal(parseSearchSort("FASTEST"), DEFAULT_SEARCH_SORT);
});
