import { useEffect, useRef, useState } from "react";
import {
  Layers3,
  Upload,
  Download,
  Bookmark,
  History,
  Settings2,
  ArrowRight,
  ArrowDownRight,
  CheckCircle2,
  X,
  Printer,
  Trash2,
  Database,
  Search,
} from "lucide-react";
import Papa from "papaparse";
import sample from "../../sample-data/sample_classification.csv?raw";
import {
  allErrorsCSV,
  analyze,
  parseCSV,
  type Dataset,
  type Mapping,
} from "./engine";
import {
  uploadCsv,
  analyzeDataset,
  saveInvestigation,
  fetchInvestigations,
} from "./api";
import type { AnalysisResult, Metrics } from "./types";

const api = Boolean(import.meta.env.VITE_API_BASE_URL);
const example = parseCSV(sample, "sample_classification.csv");
const initial = {
  truth: "actual",
  model: "predicted",
  other: "second_model_prediction",
  group: "region",
};
const tabs = ["Overview", "Classes", "Slices", "Errors", "Compare"];
const roles = {
  truth: "Actual label",
  model: "Prediction",
  other: "Compare with",
  group: "Slice by",
};
const pct = (x: number) => (100 * x).toFixed(1) + "%";
const ci = (m: Pick<Metrics, "accuracy_ci95">) =>
  m.accuracy_ci95?.map(pct).join(" – ") || "Unavailable";
const key = "failure-atlas.reports.v2";
type Report = AnalysisResult & {
  mapping?: Mapping;
  created?: string;
  engine?: string;
};
type Entry = { name: string; summary: Report };
function read(): Entry[] {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]");
  } catch {
    return [];
  }
}
function download(name: string, text: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function guess(cols: string[]): Mapping {
  const truth =
    cols.find((c) => /^(actual|true|truth|label|target|y_true)$/i.test(c)) ||
    cols[0];
  const model =
    cols.find((c) => c !== truth && /pred|model/i.test(c)) ||
    cols.find((c) => c !== truth)!;
  return { truth, model, other: "", group: "" };
}

export default function App() {
  const [data, setData] = useState(example),
    [map, setMap] = useState(initial);
  const [report, setReport] = useState<Report>(() => ({
    ...analyze(example, initial),
    mapping: initial,
    engine: "Browser",
    created: new Date().toISOString(),
  }));
  const [source, remember] = useState({ data: example, map: initial });
  const [tab, go] = useState(0),
    [panel, open] = useState(""),
    [message, notify] = useState("");
  const [snapshot, locked] = useState(false);
  const [saved, setSaved] = useState<Entry[]>([]),
    [name, rename] = useState("");
  const [query, search] = useState(""),
    [pair, filter] = useState<string[]>([]);
  const [busy, wait] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const r = report,
    m = r.metrics,
    c = r.comparison,
    test = c?.paired_test;
  const config = r.mapping;
  const visible = r.errors.filter(
    (e) =>
      (!pair.length || (e.actual === pair[0] && e.predicted === pair[1])) &&
      JSON.stringify(e).toLowerCase().includes(query.toLowerCase()),
  );
  function configure() {
    if (snapshot) {
      input.current?.click();
      return;
    }
    setData(source.data);
    setMap(source.map);
    show("Configure analysis");
  }
  function navigate(i: number) {
    go(i);
    filter([]);
    search("");
    notify("");
  }
  function show(value: string) {
    notify("");
    open(value);
  }
  useEffect(() => {
    if (panel) dialog.current?.showModal();
    else dialog.current?.close();
  }, [panel]);
  function display(result: Report, archived = false) {
    locked(archived);
    setReport(result);
    navigate(0);
    show("");
  }
  async function load(file: File) {
    try {
      if (!/\.csv$/i.test(file.name) || file.size > 10 * 1024 * 1024)
        throw Error("Choose a UTF-8 CSV up to 10 MB.");
      const d = parseCSV(
        new TextDecoder("utf-8", { fatal: true }).decode(
          await file.arrayBuffer(),
        ),
        file.name,
      );
      setData(d);
      setMap(guess(d.cols));
      show("Configure analysis");
    } catch (e) {
      notify(String(e));
    }
  }
  async function run() {
    wait(true);
    notify("");
    try {
      let result = analyze(data, map);
      if (api) {
        const f = new File(
          [Papa.unparse([data.cols, ...data.rows])],
          data.name,
          { type: "text/csv" },
        );
        const info = await uploadCsv(f);
        result = await analyzeDataset({
          dataset_id: info.dataset_id,
          actual_column: map.truth,
          predicted_column: map.model,
          comparison_column: map.other || undefined,
          slice_column: map.group || undefined,
        });
      }
      remember({ data, map });
      display({
        ...result,
        mapping: map,
        created: new Date().toISOString(),
        engine: api ? "Python API" : "Browser",
      });
    } catch (e) {
      notify(String(e));
    } finally {
      wait(false);
    }
  }
  async function save() {
    if (!name.trim() || busy) return;
    wait(true);
    try {
      if (api) await saveInvestigation(name.trim(), r);
      else
        localStorage.setItem(
          key,
          JSON.stringify([{ name: name.trim(), summary: r }, ...read()]),
        );
      show("");
      notify("Saved to investigations.");
    } catch {
      notify("Save failed. Check available storage or export JSON.");
    } finally {
      wait(false);
    }
  }
  async function history() {
    try {
      setSaved(api ? await fetchInvestigations() : read());
      show("Investigations");
    } catch (e) {
      notify(String(e));
    }
  }
  function exportRows() {
    const cols = Object.keys(visible[0].features);
    const rows = visible.map((e) => [
      e.row_number,
      e.actual,
      e.predicted,
      ...cols.map((k) => e.features[k]),
    ]);
    download(
      "errors.csv",
      Papa.unparse([["record", "actual", "predicted", ...cols], ...rows], {
        escapeFormulae: true,
      }),
      "text/csv",
    );
  }
  function useExample() {
    remember({ data: example, map: initial });
    setData(example);
    setMap(initial);
    display({
      ...analyze(example, initial),
      mapping: initial,
      engine: "Browser",
      created: new Date().toISOString(),
    });
  }
  const controls = (
    <>
      <button onClick={() => input.current?.click()} className="primary">
        <Upload />
        Import CSV
      </button>
    </>
  );
  const worst = r.slices[0];
  const errorPct = r.error_count / m.sample_count;
  return (
    <>
      <header>
        <div className="wrap top">
          <div className="brand">
            <Layers3 />
            Model Failure Atlas
          </div>
          <span className="status">
            {api ? "API mode" : "In-browser analysis"}
          </span>
          <button onClick={useExample}>Example</button>
          <button onClick={history}>
            <History />
            Investigations
          </button>
          {controls}
        </div>
      </header>
      <input
        hidden
        ref={input}
        type="file"
        accept=".csv"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) load(f);
          e.target.value = "";
        }}
      />
      <main className="wrap">
        <div className="hero">
          <div>
            <small>Classification / {r.engine || "Saved analysis"}</small>
            <h1>Model performance</h1>
            <p className="filename">
              <Database />
              {r.dataset_name} · {m.sample_count.toLocaleString()} rows ·{" "}
              {m.labels.length} classes
            </p>
          </div>
          <div className="actions">
            <button onClick={() => configure()}>
              <Settings2 />
              {snapshot ? "Import to reanalyze" : "Configure"}
            </button>
            <button
              onClick={() => {
                rename(r.dataset_name.replace(/\.csv$/i, "").slice(0, 130));
                show("Save investigation");
              }}
            >
              <Bookmark />
              Save
            </button>
            <button onClick={() => show("Export report")}>
              <Download />
              Export
            </button>
          </div>
        </div>
        {message && !panel && (
          <div className="notice" role="status">
            {message}
            <button onClick={() => notify("")}>
              <X />
            </button>
          </div>
        )}
        <div className="stats">
          <article className="accuracy">
            <small>Accuracy</small>
            <strong>{pct(m.accuracy)}</strong>
            <p>95% CI · {ci(m)}</p>
          </article>
          <article>
            <small>Incorrect predictions</small>
            <strong className="orange">{r.error_count.toLocaleString()}</strong>
            <p>{pct(errorPct)} error rate</p>
          </article>
          <article>
            <small>Weighted F1</small>
            <strong>{pct(m.f1_weighted)}</strong>
            <p>Precision · {pct(m.precision_weighted)}</p>
          </article>
          <article>
            <small>Weighted recall</small>
            <strong>{pct(m.recall_weighted)}</strong>
            <p>{m.sample_count - r.error_count} correct predictions</p>
          </article>
        </div>
        <nav>
          {tabs.map((t, i) => (
            <button
              key={t}
              aria-pressed={tab === i}
              onClick={() => navigate(i)}
            >
              {t}
              {i === 3 && <b>{r.error_count}</b>}
            </button>
          ))}
        </nav>
        <div className="views" key={tab}>
          {(tab === 0 || tab === 1) && (
            <article className="matrix">
              <h2>Confusion matrix</h2>
              <p>Rows show actual labels. Columns show predictions.</p>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>
                        Actual <ArrowDownRight />
                      </th>
                      {m.labels.map((l) => (
                        <th key={l}>{l}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {m.confusion_matrix.map((row, i) => (
                      <tr key={i}>
                        <th>{m.labels[i]}</th>
                        {row.map((n, j) => (
                          <td key={j}>
                            <button
                              className={i === j ? "right" : "wrong"}
                              disabled={!n || i === j}
                              style={
                                {
                                  color:
                                    i === j && n < 0.65 * Math.max(1, ...row)
                                      ? "#08463e"
                                      : undefined,
                                  textShadow:
                                    i === j && n < 0.65 * Math.max(1, ...row)
                                      ? "none"
                                      : undefined,
                                  "--shade":
                                    0.06 + (0.84 * n) / Math.max(1, ...row),
                                } as React.CSSProperties
                              }
                              aria-label={
                                m.labels[i] +
                                " predicted as " +
                                m.labels[j] +
                                ": " +
                                n
                              }
                              onClick={() => {
                                navigate(3);
                                filter([m.labels[i], m.labels[j]]);
                              }}
                            >
                              {n}
                            </button>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="legend">
                <i /> Correct <i /> Incorrect · Select an error cell to inspect
                rows
              </p>
            </article>
          )}
          {(tab === 0 || tab === 2) && (
            <article className="groups">
              <div className="row">
                <h2>Slice accuracy</h2>
                <small>{config?.group}</small>
              </div>
              <p>Lowest accuracy first · sample size in brackets</p>
              {!worst && (
                <button onClick={() => configure()}>
                  Choose a slice feature
                </button>
              )}
              {r.slices.slice(0, tab === 0 ? 5 : undefined).map((s, i) => (
                <div className="bar" key={i}>
                  <div className="row">
                    <span>
                      {s.slice} <em>({s.sample_count})</em>
                    </span>
                    <b>{pct(s.accuracy)}</b>
                  </div>
                  <div className="rail">
                    <div style={{ width: pct(s.accuracy) }} />
                  </div>
                  {tab === 2 && (
                    <p>
                      {s.error_count} errors · 95% CI {ci(s)} · Weighted F1{" "}
                      {pct(s.f1_weighted)}
                    </p>
                  )}
                </div>
              ))}
              {worst && tab === 0 && (
                <button className="link" onClick={() => navigate(2)}>
                  Inspect all {r.slices.length} slices <ArrowRight />
                </button>
              )}
              {tab === 2 && (
                <p>
                  {r.interpretation_note}{" "}
                  {r.missing_feature_values[config?.group || ""] || 0} missing
                  feature values excluded.
                </p>
              )}
            </article>
          )}
          {tab === 1 && (
            <article>
              <h2>Class breakdown</h2>
              <p>
                Support counts true examples. Undefined scores display as zero.
              </p>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      {["Class", "Precision", "Recall", "F1", "Support"].map(
                        (t) => (
                          <th key={t}>{t}</th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {m.per_class?.map((z) => (
                      <tr key={z.label}>
                        <th>{z.label}</th>
                        <td>{pct(z.precision)}</td>
                        <td>{pct(z.recall)}</td>
                        <td>{pct(z.f1)}</td>
                        <td>{z.support}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          )}
          {tab === 3 && (
            <article>
              <div className="row">
                <h2>Incorrect predictions</h2>
                <button disabled={!visible.length} onClick={exportRows}>
                  <Download />
                  Filtered CSV
                </button>
                {!snapshot && (
                  <button
                    disabled={!r.error_count}
                    onClick={() =>
                      download(
                        "all-errors.csv",
                        allErrorsCSV(source.data, source.map),
                        "text/csv",
                      )
                    }
                  >
                    <Download />
                    All errors ({r.error_count})
                  </button>
                )}
              </div>
              <p>
                {visible.length} matches in the first {r.errors.length} of{" "}
                {r.error_count} errors. Record numbers include the header.
              </p>
              <div className="actions">
                <label className="search">
                  <Search />
                  <input
                    placeholder="Search records"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                {!!pair.length && (
                  <button onClick={() => filter([])}>
                    {pair.join(" → ")} <X />
                  </button>
                )}
              </div>
              {!visible.length ? (
                <p>No matching errors in this preview.</p>
              ) : (
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        {[
                          "Record",
                          "Actual",
                          "Predicted",
                          ...Object.keys(visible[0].features),
                        ].map((k, i) => (
                          <th key={i}>{k}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((e) => (
                        <tr key={e.row_number}>
                          <td>{e.row_number}</td>
                          <td>{e.actual}</td>
                          <td className="orange">{e.predicted}</td>
                          {Object.values(e.features).map((v, i) => (
                            <td key={i}>{v ?? "—"}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          )}
          {(tab === 4 || tab === 0) && (
            <article className="wide">
              <div className="row">
                <h2>Model comparison</h2>
                {tab === 0 && c && (
                  <button className="link" onClick={() => navigate(4)}>
                    Paired test <ArrowRight />
                  </button>
                )}
              </div>
              {!c ? (
                <button onClick={() => configure()}>
                  Choose a second prediction column
                </button>
              ) : (
                <>
                  <div className="scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Prediction column</th>
                          <th>Accuracy</th>
                          <th>Precision</th>
                          <th>Recall</th>
                          <th>F1</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[c.primary, c.comparison].map((v, i) => (
                          <tr key={i}>
                            <th>{i ? c.comparison_name : c.primary_name}</th>
                            {[
                              v.accuracy,
                              v.precision_weighted,
                              v.recall_weighted,
                              v.f1_weighted,
                            ].map((x, j) => (
                              <td key={j}>{pct(x)}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {tab === 4 && test && (
                    <div className="test">
                      <h3>
                        Exact McNemar test · p{" "}
                        {test.p_value < 0.000001
                          ? "< 0.000001"
                          : "= " + test.p_value.toPrecision(5)}
                      </h3>
                      <p>
                        Only {c.primary_name} correct:{" "}
                        {test.primary_only_correct}. Only {c.comparison_name}{" "}
                        correct: {test.comparison_only_correct}.
                      </p>
                      <p>
                        {test.interpretation} {test.caution}
                      </p>
                    </div>
                  )}
                </>
              )}
            </article>
          )}
        </div>
        <footer>
          Model Failure Atlas ·{" "}
          {api
            ? "Files sent to your configured API"
            : "CSV processing stays in this browser"}{" "}
          · {config?.truth} → {config?.model}
        </footer>
      </main>
      <dialog
        ref={dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault();
          else show("");
        }}
      >
        <div className="row">
          <h2>{panel}</h2>
          <button disabled={busy} aria-label="Close" onClick={() => show("")}>
            <X />
          </button>
        </div>
        {panel === "Configure analysis" && (
          <>
            <p>
              {data.name} · {data.rows.length} rows. Select distinct columns.
            </p>
            {(Object.keys(roles) as (keyof Mapping)[]).map((k) => (
              <label key={k}>
                {roles[k]}
                <select
                  disabled={busy}
                  value={map[k]}
                  onChange={(e) => setMap({ ...map, [k]: e.target.value })}
                >
                  {(k === "other" || k === "group") && (
                    <option value="">None</option>
                  )}
                  {data.cols.map((col) => (
                    <option key={col}>{col}</option>
                  ))}
                </select>
              </label>
            ))}
            <button disabled={busy} className="primary" onClick={run}>
              {busy
                ? "Analyzing…"
                : api
                  ? "Send to API and analyze"
                  : "Run analysis"}
              <ArrowRight />
            </button>
          </>
        )}
        {panel === "Save investigation" && (
          <>
            <p>
              Includes up to 200 incorrect rows and feature values. Save only
              data you can store {api ? "on this server" : "in this browser"}.
            </p>
            <input
              aria-label="Investigation name"
              value={name}
              maxLength={160}
              onChange={(e) => rename(e.target.value)}
            />
            <button
              disabled={!name.trim() || busy}
              onClick={save}
              className="primary"
            >
              <CheckCircle2 />
              Save report
            </button>
          </>
        )}
        {panel === "Investigations" && (
          <>
            {!saved.length && <p>No saved reports yet.</p>}
            {saved.map((entry, i) => (
              <div key={i} className="row">
                <button onClick={() => display(entry.summary, true)}>
                  {entry.name} · {pct(entry.summary.metrics.accuracy)}
                </button>
                {!api && (
                  <button
                    aria-label="Delete report"
                    onClick={() => {
                      if (confirm("Delete this saved report?")) {
                        const next = saved.filter((_, j) => j !== i);
                        localStorage.setItem(key, JSON.stringify(next));
                        setSaved(next);
                      }
                    }}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
            ))}
            <p>
              Saved reports are snapshots. Import the original CSV again to
              change column settings.
            </p>
          </>
        )}
        {panel === "Export report" && (
          <>
            <p>
              The JSON report contains the analysis and error preview. Print
              saves the current view as PDF through your browser.
            </p>
            <button
              onClick={() =>
                download(
                  "investigation.json",
                  JSON.stringify(r, null, 2),
                  "application/json",
                )
              }
            >
              <Download />
              Download JSON
            </button>
            <button
              onClick={() => {
                show("");
                setTimeout(() => window.print(), 100);
              }}
            >
              <Printer />
              Print current view
            </button>
            <button onClick={() => download(example.name, sample, "text/csv")}>
              Download example CSV
            </button>
          </>
        )}
        {message && <p role="alert">{message}</p>}
      </dialog>
    </>
  );
}
