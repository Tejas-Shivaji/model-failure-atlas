# Model-Failure Atlas backend

FastAPI service for CSV validation, classification metrics, feature-slice analysis, paired model comparison and saved investigation summaries.

Run from this directory:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:PYTHONPATH = "."
uvicorn app.main:app --reload
```

The API docs are available at `/docs`. Uploaded datasets are held in process memory (maximum eight sessions); saved summaries use SQLAlchemy with SQLite by default. Configure PostgreSQL through `DATABASE_URL`. This service does not provide authentication or multi-user isolation.
