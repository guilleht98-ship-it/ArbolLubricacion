import os
from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from auth import verify_token
from data import get_tree, get_historial, get_kpis
from models import HealthResponse, TreeResponse, HistorialResponse, KpisResponse

app = FastAPI(title="Árbol Lubricación API", version="1.0.0")

# CORS — restrict to Firebase Hosting origin in production via env var
ALLOWED_ORIGINS = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:5000,http://localhost:3000"
).split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET"],
    allow_headers=["Authorization", "Content-Type"],
)


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------

@app.get("/health", response_model=HealthResponse, tags=["ops"])
def health():
    return {"status": "ok"}


# ---------------------------------------------------------------------------
# Tree
# ---------------------------------------------------------------------------

@app.get("/tree/{cliente_id}", response_model=TreeResponse, tags=["data"])
def tree(cliente_id: str, user: dict = Depends(verify_token)):
    _assert_cliente(user, cliente_id)
    data = get_tree(cliente_id)
    return {"cliente_id": cliente_id, "data": data}


# ---------------------------------------------------------------------------
# Historial
# ---------------------------------------------------------------------------

@app.get("/historial/{cliente_id}", response_model=HistorialResponse, tags=["data"])
def historial(cliente_id: str, user: dict = Depends(verify_token)):
    _assert_cliente(user, cliente_id)
    data = get_historial(cliente_id)
    return {"cliente_id": cliente_id, "data": data}


# ---------------------------------------------------------------------------
# KPIs
# ---------------------------------------------------------------------------

@app.get("/kpis/{cliente_id}", response_model=KpisResponse, tags=["data"])
def kpis(cliente_id: str, user: dict = Depends(verify_token)):
    _assert_cliente(user, cliente_id)
    kpi_data = get_kpis(cliente_id)
    return {"cliente_id": cliente_id, **kpi_data}


# ---------------------------------------------------------------------------
# Plantas (convenience — same source as tree but lighter)
# ---------------------------------------------------------------------------

@app.get("/plantas/{cliente_id}", tags=["data"])
def plantas(cliente_id: str, user: dict = Depends(verify_token)):
    _assert_cliente(user, cliente_id)
    tree_data = get_tree(cliente_id)
    result = []
    for planta_name, areas in tree_data.items():
        equipos = sum(
            len(lineas)
            for area in areas.values()
            for lineas in area.values()
        )
        result.append({"planta": planta_name, "areas": list(areas.keys()), "equipos": equipos})
    return {"cliente_id": cliente_id, "plantas": result}


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _assert_cliente(user: dict, cliente_id: str):
    """Enforce that the token's cliente_id matches the requested one."""
    token_cliente = user.get("cliente_id")
    if token_cliente is None:
        raise HTTPException(status_code=403, detail="Token sin cliente_id asignado")
    if token_cliente != cliente_id:
        raise HTTPException(status_code=403, detail="Acceso denegado para este cliente")
