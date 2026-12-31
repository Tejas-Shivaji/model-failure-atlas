# Model Failure Atlas

[Launch the workbench](https://tejas-shivaji.github.io/model-failure-atlas/) · [Example CSV](sample-data/sample_classification.csv) · [Input guide](docs/dataset-format.md) · [Setup](DEPLOYMENT.md)

Investigate where a classifier goes wrong. Start with a labelled CSV, identify an error pattern, inspect the affected records and compare predictions from a second model on the same rows.

![Atlas dashboard with the bundled synthetic example](docs/dashboard.png)

## Try an investigation

1. Open the example. The first classifier gets 10 of 16 labels right (62.5%). Its 95% Wilson interval is 38.6% to 81.5%. A small sample leaves considerable uncertainty.
2. Select the orange cell where the actual label is Approved and the prediction is Rejected. Inspect records 009 and 014. The row number column counts the header.
3. Open Slices. The West group has one correct prediction in four. Treat this as a lead to investigate with more data.
4. Open Compare. The second example column corrects six errors without introducing a new one. The exact two-sided McNemar p-value is 0.03125. The example is synthetic and the second column is intentionally perfect.
5. Import your own CSV, configure distinct columns and run analysis. Save an investigation or download the results.

## Capabilities and limits

- Confusion matrix, precision, recall, F1 and class support. Weighted averages use actual class counts. Undefined scores display as zero.
- Accuracy intervals, counts and scores per categorical group or up to five numeric quantile bins. Ties can reduce the number of bins. Missing slice values are counted and excluded.
- Paired comparison assumes independent observations and row-aligned labels. No multiple-testing adjustment or causal inference.
- Search the first 200 errors. Filtered CSV exports matching preview rows. All errors exports every incorrect record from the current input. Saved snapshots contain the preview only.
- Export JSON or print the selected view. Wide tables may need landscape orientation.
- Runs in the browser by default. Files stay on the device. Save writes a snapshot including error examples to local storage shared by the site origin. Other apps on that origin may access stored data. Use only non-sensitive inputs. Delete saved reports from Investigations.
- Optional local Python service with SQLite persistence. See [architecture](docs/architecture.md). No authentication, tenant isolation, model training or feature attribution.

## Development

Use Node.js 22.18+ and run from the frontend directory.

```sh
npm ci
npm test
npm run dev
```

Open http://127.0.0.1:5173. Run `npm run build` to generate the static app. See [backend instructions](backend/README.md) for local API setup.

## Learning exercise

Change the second prediction on record 002 from Rejected to Approved in a copy of the example. Predict the new paired counts before rerunning Compare. Trace the result through `frontend/src/engine.ts` and `backend/app/services/metrics.py`.
