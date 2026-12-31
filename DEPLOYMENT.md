# Run and publish

## Browser mode

Use Node.js 22.18 or newer. From frontend, run `npm ci`, `npm test`, `npm run build` and `npm run preview`. Keep VITE_API_BASE_URL unset. The example CSV and dependencies are bundled during the build. The public site serves only the contents of frontend/dist from the root of the gh-pages branch. Vite uses relative asset paths.

To update the existing site, copy index.html and assets from a fresh production build to a separate checkout of gh-pages. Review the diff and push that branch. Never place the Git checkout inside dist, which Vite cleans on build. Verify CSV import, matrix drill-down, export and mobile layout after deployment.

## Optional local API

Use Python 3.12 and follow backend/README.md. Run the server on 127.0.0.1:8000. In a second PowerShell terminal under frontend, run:

```powershell
$env:VITE_API_BASE_URL = "http://127.0.0.1:8000"
npm run dev
```

Use Configure and run analysis to send the selected data to FastAPI. The initial bundled example runs in the browser. API mode sends normalized CSV records and saves investigation summaries on the configured server. The API has no user isolation and should stay on a trusted machine. Restarting it clears staged datasets but preserves SQLite reports. Run `python -m pytest -q` in backend to test it.
