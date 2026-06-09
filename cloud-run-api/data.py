import os
from google.cloud import bigquery

BQ_PROJECT = os.getenv("BQ_PROJECT", "automatizaciones-umi")
BQ_DATASET = os.getenv("BQ_DATASET", "lubricacion")

_client: bigquery.Client | None = None


def _bq() -> bigquery.Client:
    global _client
    if _client is None:
        _client = bigquery.Client(project=BQ_PROJECT)
    return _client


# ---------------------------------------------------------------------------
# Tree
# ---------------------------------------------------------------------------

_TREE_QUERY = f"""
SELECT
  SPLIT(Planta, ' - ')[OFFSET(0)]                         AS planta,
  SPLIT(Planta, ' - ')[SAFE_OFFSET(1)]                    AS area,
  Linea,
  Equipo,
  `Tipo de Equipo`                                         AS tipo_equipo,
  Codigo                                                   AS cod,
  Componente,
  `Punto Lubricación`                                      AS punto,
  `Lubricante Actual`                                      AS lub_actual,
  `M. Lub Actual`                                          AS marca_actual,
  `Lubricante Propuesto`                                   AS lub_prop,
  `M. Lub Propuesto`                                       AS marca_prop,
  `Tipo Lubricante`                                        AS tipo_lub,
  Actividad,
  `Intervalo [Días]`                                       AS intervalo,
  `Tiempo Estimado Actividad [min]`                        AS tiempo_est,
  `Consumo Estimado por Actividad`                         AS consumo_est,
  Automatizado,
  `Accesibilidad Punto Lubricación`                        AS acceso,
  `concat legal`                                           AS concat_key
FROM `{BQ_PROJECT}.{BQ_DATASET}.matriz_maestra`
WHERE cliente_id = @cliente_id
ORDER BY planta, area, Linea, Equipo, Componente, punto, Actividad
"""


def get_tree(cliente_id: str) -> dict:
    """
    Returns a nested dict:
    { planta: { area: { linea: { equipo: { cod, tipo_equipo, componentes: {
        componente: { punto: { ...campos, actividades: [...] } } } } } } } }
    """
    job_config = bigquery.QueryJobConfig(
        query_parameters=[bigquery.ScalarQueryParameter("cliente_id", "STRING", cliente_id)]
    )
    rows = list(_bq().query(_TREE_QUERY, job_config=job_config).result())

    tree: dict = {}
    for r in rows:
        p = r.planta or "Sin Planta"
        a = r.area or "Sin Área"
        li = r.Linea or "Sin Línea"
        eq = r.Equipo or "Sin Equipo"
        comp = r.Componente or "Sin Componente"
        punto = r.punto or "Sin Punto"

        tree.setdefault(p, {})
        tree[p].setdefault(a, {})
        tree[p][a].setdefault(li, {})

        equipo_node = tree[p][a][li].setdefault(eq, {
            "tipo": r.tipo_equipo,
            "cod": r.cod,
            "componentes": {}
        })
        comp_node = equipo_node["componentes"].setdefault(comp, {})
        punto_node = comp_node.setdefault(punto, {
            "acceso": r.acceso,
            "lub_actual": r.lub_actual,
            "marca_actual": r.marca_actual,
            "lub_prop": r.lub_prop,
            "marca_prop": r.marca_prop,
            "tipo_lub": r.tipo_lub,
            "actividades": [],
            "hist_keys": []
        })
        actividad = {
            "ac": r.Actividad,
            "int": str(r.intervalo) if r.intervalo else "",
            "con": str(r.consumo_est) if r.consumo_est else "",
            "aut": r.Automatizado,
            "ti": str(r.tiempo_est) if r.tiempo_est else "",
            "key": r.concat_key
        }
        punto_node["actividades"].append(actividad)
        if r.concat_key:
            punto_node["hist_keys"].append(r.concat_key)

    return tree


# ---------------------------------------------------------------------------
# Historial
# ---------------------------------------------------------------------------

_HIST_QUERY = f"""
SELECT
  Concat                   AS concat_key,
  Actividad                AS act,
  `Fecha Programada`       AS fp,
  `Fecha Ejecución`        AS fe,
  Responsable              AS resp,
  `Consumo Estimado`       AS ce,
  `Consumo Real`           AS cr,
  `Tiempo Estimado`        AS te,
  `Tiempo Real`            AS tr,
  Comentario               AS com,
  Lubricante               AS lub,
  Marca                    AS mar
FROM `{BQ_PROJECT}.{BQ_DATASET}.actividades_realizadas`
WHERE cliente_id = @cliente_id
ORDER BY concat_key, fe DESC
"""


def get_historial(cliente_id: str) -> dict:
    """Returns { concat_key: [ {act, fp, fe, resp, ce, cr, te, tr, com, lub, mar}, ... ] }"""
    job_config = bigquery.QueryJobConfig(
        query_parameters=[bigquery.ScalarQueryParameter("cliente_id", "STRING", cliente_id)]
    )
    rows = list(_bq().query(_HIST_QUERY, job_config=job_config).result())

    hist: dict = {}
    for r in rows:
        key = r.concat_key or ""
        hist.setdefault(key, []).append({
            "act": r.act,
            "fp": str(r.fp) if r.fp else "",
            "fe": str(r.fe) if r.fe else "",
            "resp": r.resp,
            "ce": str(r.ce) if r.ce is not None else "",
            "cr": str(r.cr) if r.cr is not None else "",
            "te": str(r.te) if r.te is not None else "",
            "tr": str(r.tr) if r.tr is not None else "",
            "com": r.com or "",
            "lub": r.lub or "",
            "mar": r.mar or ""
        })
    return hist


# ---------------------------------------------------------------------------
# KPIs
# ---------------------------------------------------------------------------

_KPIS_QUERY = f"""
SELECT
  COUNT(DISTINCT SPLIT(Planta, ' - ')[OFFSET(0)])    AS plantas,
  COUNT(DISTINCT Equipo)                             AS equipos,
  COUNT(DISTINCT `concat legal`)                     AS puntos,
  COUNTIF(LOWER(Automatizado) = 'sí')               AS automatizados
FROM `{BQ_PROJECT}.{BQ_DATASET}.matriz_maestra`
WHERE cliente_id = @cliente_id
"""

_HIST_COUNT_QUERY = f"""
SELECT COUNT(*) AS realizadas
FROM `{BQ_PROJECT}.{BQ_DATASET}.actividades_realizadas`
WHERE cliente_id = @cliente_id
"""


def get_kpis(cliente_id: str) -> dict:
    cfg = bigquery.QueryJobConfig(
        query_parameters=[bigquery.ScalarQueryParameter("cliente_id", "STRING", cliente_id)]
    )
    row = list(_bq().query(_KPIS_QUERY, cfg).result())[0]
    hist_row = list(_bq().query(_HIST_COUNT_QUERY, cfg).result())[0]
    puntos = row.puntos or 1
    return {
        "plantas": row.plantas,
        "equipos": row.equipos,
        "puntos": puntos,
        "actividades_realizadas": hist_row.realizadas,
        "pct_automatizados": round(row.automatizados / puntos * 100, 1)
    }
