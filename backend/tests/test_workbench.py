from pathlib import Path
import pytest
from app.services.analysis import run_analysis
from app.services.validation import read_and_validate_csv
from app.services.metrics import exact_mcnemar


def test_sample_reference():
    source = Path(__file__).resolve().parents[2]/"sample-data"/"sample_classification.csv"
    frame = read_and_validate_csv(source.read_bytes())
    r = run_analysis(frame,"actual","predicted","second_model_prediction","region")
    assert r["metrics"]["confusion_matrix"] == [[6,2],[4,4]]
    assert r["metrics"]["accuracy_ci95"] == [0.3864,0.8152]
    assert r["comparison"]["paired_test"]["p_value"] == 0.03125
    assert r["errors"][0]["features"]["record_id"] == "002"
    assert r["slices"][0]["slice"] == "West"


def test_validation_limits():
    for text in [b"a,b\n1,2,3", b"a,\n1,2", b"a,b\n1"]:
        with pytest.raises(ValueError):
            read_and_validate_csv(text)
    data = read_and_validate_csv(b"a,b\nNA,01")
    assert data.iloc[0].tolist()==["NA","01"]
    with pytest.raises(ValueError):
        run_analysis(data,"a","b","b")
    with pytest.raises(ValueError):
        exact_mcnemar([1],[1],[])


def test_api_roundtrip(tmp_path):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from app.database import Base, get_db
    from app.api.routes import router
    engine=create_engine("sqlite:///"+(tmp_path/"reports.db").as_posix(),connect_args={"check_same_thread":False})
    Base.metadata.create_all(engine)
    sessions=sessionmaker(bind=engine)
    def db():
        with sessions() as session:
            yield session
    app=FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_db]=db
    with TestClient(app) as client:
        def upload(data):
            return client.post("/api/datasets",files={"file":("x.csv",data,"text/csv")})
        assert upload(b"a,a\n1,2").status_code==422
        dataset=upload(b"a,b\n1,1\n2,1").json()
        result=client.post("/api/analyze",json={"dataset_id":dataset["dataset_id"],"actual_column":"a","predicted_column":"b"}).json()
        assert result["metrics"]["accuracy"]==0.5
        saved=client.post("/api/investigations",json={"name":"test","dataset_name":"x.csv","summary":result}).json()
        assert client.get("/api/investigations/"+str(saved["id"])).json()["summary"]==result
    engine.dispose()
