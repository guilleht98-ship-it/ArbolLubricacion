from pydantic import BaseModel
from typing import Any


class HealthResponse(BaseModel):
    status: str
    version: str = "1.0.0"


class TreeResponse(BaseModel):
    cliente_id: str
    data: dict[str, Any]


class HistorialResponse(BaseModel):
    cliente_id: str
    data: dict[str, list[dict[str, Any]]]


class KpisResponse(BaseModel):
    cliente_id: str
    plantas: int
    equipos: int
    puntos: int
    actividades_realizadas: int
    pct_automatizados: float
