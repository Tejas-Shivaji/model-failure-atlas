# Architecture

The dashboard in frontend/src/App.tsx handles input, column mapping, views, saving and export. The public build does not require a remote service. Papa Parse handles quoted records and the TypeScript engine builds a label index, confusion matrix, per-class and weighted scores, Wilson intervals and paired correctness counts.

When VITE_API_BASE_URL is set, the client validates data before sending it to the local service. POST /api/datasets stages a CSV in an eight-entry process cache. POST /api/analyze returns a report. POST /api/investigations stores a named snapshot. GET /api/investigations lists the newest 100 snapshots. Add a numeric ID to the path to fetch one report. GET /api/health reports service status.

Both engines test the same bundled example. In Python, pandas groups records, scikit-learn computes scores and SciPy evaluates the exact binomial test. The browser sums the corresponding two-sided tail in log space. Python rounds response scores to four decimals and p-values to six. The browser retains floating-point precision. Numeric group names may differ because the browser displays observed extrema and Python displays quantile intervals.

A saved snapshot includes the selected columns, engine, timestamp, metrics and at most 200 error records. It does not contain the complete dataset. Import the original CSV again to reconfigure an archived report.
