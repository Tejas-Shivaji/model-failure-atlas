import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  allErrorsCSV,
  analyze,
  parseCSV,
  interval,
  pairedP,
  metrics,
} from "../src/engine.ts";

const mapping = {
  truth: "actual",
  model: "predicted",
  other: "second_model_prediction",
  group: "region",
};
const sample = parseCSV(
  readFileSync("../sample-data/sample_classification.csv", "utf8"),
  "sample.csv",
);
test("16-row sample agrees with the Python reference", () => {
  const r = analyze(sample, mapping);
  assert.equal(r.error_count, 6);
  assert.equal(r.metrics.accuracy, 0.625);
  assert.deepEqual(r.metrics.confusion_matrix, [
    [6, 2],
    [4, 4],
  ]);
  assert.equal(r.comparison.comparison.accuracy, 1);
  assert.ok(Math.abs(r.comparison.paired_test.p_value - 0.03125) < 1e-9);
  assert.equal(r.slices[0].slice, "West");
  assert.equal(r.errors[0].features.record_id, "002");
});
test("UTF-8 BOM, escaped quotes, commas, leading zeros and NA labels survive parsing", () => {
  const d = parseCSV('\uFEFFid,label,note\r\n001,NA,"a, ""quote"""', "x");
  assert.deepEqual(d.rows[0], ["001", "NA", 'a, "quote"']);
});
test("bad headers, uneven records and duplicate roles fail", () => {
  for (const text of ["a,a\n1,2", "a,\n1,2", "a,b\n1", "a,b\n1,2,3"])
    assert.throws(() => parseCSV(text, "test"));
  assert.throws(() => analyze(sample, { ...mapping, other: "predicted" }));
  assert.throws(() => metrics([""], ["y"]));
});
test("unseen predicted classes and zero support", () => {
  const m = metrics(["A", "A"], ["B", "A"]);
  assert.equal(m.per_class[1].support, 0);
  assert.equal(m.f1_weighted, 2 / 3);
});
test("Wilson interval and exact paired tails", () => {
  assert.deepEqual(
    interval(10, 16).map((v) => +v.toFixed(4)),
    [0.3864, 0.8152],
  );
  assert.equal(pairedP(0, 0), 1);
  assert.ok(Math.abs(pairedP(1000, 1000) - 1) < 1e-8);
});
test("numeric slices and preview limits", () => {
  const d = {
    ...sample,
    rows: Array.from({ length: 250 }, (_, i) => [
      String(i),
      "x",
      i ? String(i) : "",
      "3",
      "yes",
      "no",
      "yes",
    ]),
  };
  const r = analyze(d, mapping);
  assert.equal(r.slices.length, 5);
  assert.equal(r.error_count, 250);
  assert.equal(r.errors.length, 200);
  assert.equal(r.missing_feature_values.region, 1);
});

test("full error export includes rows beyond the preview and escapes formulas", () => {
  const data = {
    cols: ["actual", "predicted", "value"],
    rows: Array.from({ length: 220 }, () => ["A", "B", "=1+1"]),
  };
  const csv = allErrorsCSV(data, mapping);
  assert.equal(csv.split("\n").length, 221);
  assert.ok(csv.includes("'=1+1"));
});
