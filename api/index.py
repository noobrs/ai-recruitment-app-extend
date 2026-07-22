from fastapi import FastAPI


app = FastAPI(
    title="AI Recruitment API",
    version="1.0",
    docs_url="/api/py/docs",
)


@app.get("/")
def root():
    return {"ok": True, "service": "fastapi"}


@app.get("/api/py/health")
def health():
    return {"ok": True, "service": "fastapi"}
