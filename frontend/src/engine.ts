import Papa from "papaparse";
import type { AnalysisResult, Metrics } from "./types";

export type Dataset = { name: string; cols: string[]; rows: string[][] };
export type Mapping = {
  truth: string;
  model: string;
  other: string;
  group: string;
};

export function parseCSV(text: string, name: string): Dataset {
  const parsed = Papa.parse<string[]>(text, {
    delimiter: ",",
    skipEmptyLines: true,
  });
  if (parsed.errors.length)
    throw Error("Invalid CSV: " + parsed.errors[0].message);
  const [header, ...rows] = parsed.data;
  const cols = header?.map((s) => s.trim()) ?? [];
  if (
    cols.length < 2 ||
    cols.length > 100 ||
    cols.some((s) => !s) ||
    new Set(cols).size !== cols.length
  )
    throw Error(
      "Provide 2–100 uniquely named columns, including true labels and predictions.",
    );
  if (!rows.length || rows.length > 100000)
    throw Error("Include 1–100,000 data rows.");
  rows.forEach((r, i) => {
    if (r.length !== cols.length)
      throw Error("Check the column count in record " + (i + 2) + ".");
    r.forEach((v, j) => (r[j] = v.trim()));
  });
  return { name, cols, rows };
}

export function interval(k: number, n: number): [number, number] {
  const p = k / n,
    z = 1.96,
    d = 1 + (z * z) / n,
    c = (p + (z * z) / (2 * n)) / d;
  const margin = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / d;
  return [Math.max(0, c - margin), Math.min(1, c + margin)];
}

export function metrics(y: string[], pred: string[]): Metrics {
  const n = y.length;
  if (!n || n !== pred.length || y.includes("") || pred.includes(""))
    throw Error("Both label columns must be complete.");
  const labels = Array.from(new Set([...y, ...pred])).sort();
  if (labels.length > 50)
    throw Error(
      "Choose classification columns with at most 50 distinct labels.",
    );
  const index = new Map(labels.map((v, i) => [v, i]));
  const matrix = labels.map(() => labels.map(() => 0));
  y.forEach((v, i) => matrix[index.get(v)!][index.get(pred[i])!]++);
  let correct = 0;
  const per_class = labels.map((label, i) => {
    const tp = matrix[i][i],
      support = matrix[i].reduce((a, b) => a + b, 0);
    const positives = matrix.reduce((a, row) => a + row[i], 0);
    correct += tp;
    return {
      label,
      support,
      precision: tp / (positives || 1),
      recall: tp / (support || 1),
      f1: (2 * tp) / (support + positives || 1),
    };
  });
  const weighted = (key: "precision" | "recall" | "f1") =>
    per_class.reduce((a, c) => a + c[key] * c.support, 0) / n;
  return {
    labels,
    per_class,
    sample_count: n,
    accuracy: correct / n,
    accuracy_ci95: interval(correct, n),
    confusion_matrix: matrix,
    precision_weighted: weighted("precision"),
    recall_weighted: weighted("recall"),
    f1_weighted: weighted("f1"),
  };
}

// Exact two-sided binomial tail for McNemar's test, summed in log space.
export function pairedP(a: number, b: number) {
  const n = a + b;
  if (a === b) return 1;
  let log = -n * Math.LN2,
    sum = 0;
  for (let k = 0; k <= Math.min(a, b); k++) {
    sum += Math.exp(log);
    log += Math.log((n - k) / (k + 1));
  }
  return Math.min(1, 2 * sum);
}

function groupRows(values: string[]) {
  const usable = values.filter(Boolean);
  if (!usable.length) throw Error("This feature has no usable values.");
  const distinct = new Set(usable).size;
  const numeric = usable.every((v) => Number.isFinite(Number(v)));
  if (!numeric && distinct > 100)
    throw Error("Choose a feature with at most 100 categories.");
  const sorted =
    numeric && distinct > 5 ? usable.map(Number).sort((a, b) => a - b) : [];
  const cuts = sorted.length
    ? [1, 2, 3, 4].map((k) => {
        const x = ((sorted.length - 1) * k) / 5,
          i = Math.floor(x);
        return sorted[i] + (sorted[i + 1] - sorted[i]) * (x - i);
      })
    : [];
  const groups = new Map<string | number, number[]>();
  values.forEach((v, i) => {
    if (!v) return;
    const key = cuts.length ? cuts.filter((c) => Number(v) > c).length : v;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(i);
  });
  return Array.from(groups, ([key, ids]) => {
    if (typeof key === "string") return { slice: key, ids };
    const nums = ids.map((i) => Number(values[i]));
    return { slice: Math.min(...nums) + " – " + Math.max(...nums), ids };
  });
}

export function analyze(data: Dataset, m: Mapping): AnalysisResult {
  const { rows, cols } = data;
  const roles = Object.values(m).filter(Boolean);
  if (
    !m.truth ||
    !m.model ||
    new Set(roles).size !== roles.length ||
    roles.some((k) => !cols.includes(k))
  )
    throw Error("Use a different column for each role.");
  const column = (key: string) => {
    const i = cols.indexOf(key);
    return rows.map((r) => r[i]);
  };
  const y = column(m.truth),
    a = column(m.model);
  const primary = metrics(y, a);
  const errors: AnalysisResult["errors"] = [];
  const features = cols.filter((c) => ![m.truth, m.model, m.other].includes(c));
  let count = 0;
  y.forEach((v, i) => {
    if (v === a[i]) return;
    count++;
    if (count <= 200)
      errors.push({
        row_number: i + 2,
        actual: v,
        predicted: a[i],
        features: Object.fromEntries(
          features.map((c) => [c, rows[i][cols.indexOf(c)] || null]),
        ),
      });
  });
  const slices = m.group
    ? groupRows(column(m.group))
        .map(({ slice, ids }) => {
          const score = metrics(
            ids.map((i) => y[i]),
            ids.map((i) => a[i]),
          );
          const { labels, confusion_matrix, per_class, ...summary } = score;
          return {
            ...summary,
            slice,
            error_count: ids.filter((i) => y[i] !== a[i]).length,
          };
        })
        .sort(
          (x, z) => x.accuracy - z.accuracy || z.sample_count - x.sample_count,
        )
    : [];
  let comparison: AnalysisResult["comparison"] = null;
  if (m.other) {
    const b = column(m.other),
      second = metrics(y, b);
    let wins = 0,
      losses = 0;
    y.forEach((v, i) => {
      if (v === a[i] && v !== b[i]) wins++;
      if (v !== a[i] && v === b[i]) losses++;
    });
    const p = pairedP(wins, losses);
    comparison = {
      primary_name: m.model,
      comparison_name: m.other,
      primary,
      comparison: second,
      paired_test: {
        primary_only_correct: wins,
        comparison_only_correct: losses,
        discordant_pairs: wins + losses,
        p_value: p,
        interpretation:
          p < 0.05
            ? "The paired difference is detectable at the 5% level."
            : "Insufficient evidence of a paired difference at the 5% level.",
        caution:
          "This test assumes independent pairs and does not establish generalization.",
      },
    };
  }
  const missing = features
    .map((c) => [c, column(c).filter((v) => !v).length] as const)
    .filter(([, n]) => n > 0);
  return {
    dataset_id: "browser",
    dataset_name: data.name,
    metrics: primary,
    errors,
    error_count: count,
    error_display_limit: 200,
    comparison,
    slices,
    columns: cols,
    missing_feature_values: Object.fromEntries(missing),
    interpretation_note:
      "Small groups are uncertain. Slice differences are descriptive, not evidence of causation.",
  };
}

export function allErrorsCSV(data: Dataset, mapping: Mapping) {
  const truth = data.cols.indexOf(mapping.truth),
    model = data.cols.indexOf(mapping.model);
  const records: (string | number)[][] = [["Atlas record", ...data.cols]];
  data.rows.forEach((row, i) => {
    if (row[truth] !== row[model]) records.push([i + 2, ...row]);
  });
  return Papa.unparse(records, { escapeFormulae: true });
}
