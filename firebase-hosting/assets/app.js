// ── Config ───────────────────────────────────────────────────────────────────
const API_BASE = window.__API_BASE__ || 'https://YOUR_CLOUD_RUN_URL';

// ── State ────────────────────────────────────────────────────────────────────
let TREE = {};
let HIST = {};
let currentPlanta = '';
let nodeSeq = 0;

// ── Bootstrap (called from app.html after Firebase auth) ─────────────────────
window.loadAppData = async (clienteId, token) => {
  try {
    let treeData, histData;
    const DEV = new URLSearchParams(location.search).has('dev');

    if (DEV && typeof MOCK_TREE !== 'undefined') {
      treeData = MOCK_TREE;
      histData = MOCK_HIST;
    } else {
      const [treeRes, histRes] = await Promise.all([
        apiFetch(`/tree/${clienteId}`, token),
        apiFetch(`/historial/${clienteId}`, token),
      ]);
      treeData = treeRes.data;
      histData = histRes.data;
    }

    TREE = treeData;
    HIST = histData;
    currentPlanta = Object.keys(TREE)[0] || '';
    document.getElementById('loadingOverlay')?.classList.add('hidden');
    buildOverview();
    buildPlantTabs();
    renderSidebar();
    renderTree();
  } catch (err) {
    const el = document.getElementById('loadingError');
    el.textContent = `Error al cargar datos: ${err.message}`;
    el.classList.remove('hidden');
    throw err;
  }
};

async function apiFetch(path, token) {
  // Allow token refresh if called after initial load
  const t = token || (await window.getToken());
  const res = await fetch(API_BASE + path, {
    headers: { Authorization: `Bearer ${t}` },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || `HTTP ${res.status}`);
  }
  return res.json();
}

// ── Helpers ───────────────────────────────────────────────────────────────────
const EQ_ICONS = {
  'Correas': '🔗', 'Alimentadores': '🔥', 'Molinos': '⚙️', 'Bombas': '💧',
  'Electroimán': '🧲', 'Chancador': '⛏️', 'Espesadores': '🫙', 'Harnero': '🪣',
  'Compresores': '🔧', 'Agitadores': '🌀', 'Transportador': '🚛',
  'Esclusa': '🔒', 'Separador': '🔀',
};
function eqIcon(t) { return EQ_ICONS[t] || '⚙️'; }

function intTag(d) {
  d = parseFloat(d);
  if (isNaN(d) || d === 0) return { c: 'int-v', l: 'Variable' };
  if (d <= 1)   return { c: 'int-d', l: 'Diario' };
  if (d <= 7)   return { c: 'int-s', l: 'Semanal' };
  if (d <= 30)  return { c: 'int-m', l: d === 14 ? 'Quincenal' : 'Mensual' };
  if (d <= 90)  return { c: 'int-t', l: 'Trimestral' };
  if (d <= 182) return { c: 'int-a', l: 'Semestral' };
  return { c: 'int-a', l: d === 364 ? 'Anual' : 'Bianual' };
}

function clean(v) {
  return (!v || v === '-' || v === 'nan' || v === '0' || v === '0.0') ? '—' : v;
}

function lubDiff(a, b) {
  return a && b && a !== b && a !== '' && b !== '' && a !== 'nan' && b !== 'nan';
}

function countEq(areas) {
  let n = 0;
  Object.values(areas).forEach(ar => Object.values(ar).forEach(li => n += Object.keys(li).length));
  return n;
}

function countPts(edata) {
  let n = 0;
  Object.values(edata.componentes).forEach(co => n += Object.keys(co).length);
  return n;
}

function countActs(edata) {
  let n = 0;
  Object.values(edata.componentes).forEach(co => Object.values(co).forEach(p => n += p.actividades.length));
  return n;
}

function getHistCount(edata) {
  let n = 0;
  Object.values(edata.componentes).forEach(co =>
    Object.values(co).forEach(pd => {
      (pd.hist_keys || []).forEach(k => n += (HIST[k] || []).length);
    })
  );
  return n;
}

function getPuntoHist(pdata) {
  const all = [];
  (pdata.hist_keys || []).forEach(k => (HIST[k] || []).forEach(h => all.push({ ...h })));
  all.sort((a, b) => (b.fe || '').localeCompare(a.fe || ''));
  return all;
}

// ── View toggle ───────────────────────────────────────────────────────────────
function setView(v) {
  document.getElementById('view-overview').classList.toggle('hidden', v !== 'overview');
  document.getElementById('view-tree').classList.toggle('hidden', v !== 'tree');
  document.getElementById('view-tree').classList.toggle('flex', v === 'tree');
  document.getElementById('vbtn-overview').classList.toggle('active', v === 'overview');
  document.getElementById('vbtn-tree').classList.toggle('active', v === 'tree');
}

// ── Overview ─────────────────────────────────────────────────────────────────
function buildOverview() {
  let teq = 0, tpt = 0, tac = 0, thr = 0, tchg = 0;
  Object.values(TREE).forEach(areas =>
    Object.values(areas).forEach(ar =>
      Object.values(ar).forEach(li =>
        Object.values(li).forEach(eq => {
          teq++; tpt += countPts(eq); tac += countActs(eq); thr += getHistCount(eq);
          Object.values(eq.componentes).forEach(co =>
            Object.values(co).forEach(pd => { if (lubDiff(pd.lub_actual, pd.lub_prop)) tchg++; })
          );
        })
      )
    )
  );

  const cumplRaw = tac ? Math.round(thr / tac * 100) : 0;
  const cumplPct = Math.min(cumplRaw, 100);
  const cumplColor = cumplPct >= 90 ? 'text-green-600' : cumplPct >= 70 ? 'text-amber-600' : 'text-red-600';
  const cumplBorder = cumplPct >= 90 ? 'border-green-200' : cumplPct >= 70 ? 'border-amber-200' : 'border-red-200';
  const cumplBg = cumplPct >= 90 ? 'bg-green-50' : cumplPct >= 70 ? 'bg-amber-50' : 'bg-red-50';
  const cumplBar = cumplPct >= 90 ? 'bg-green-500' : cumplPct >= 70 ? 'bg-amber-500' : 'bg-red-500';

  document.getElementById('headerSub').textContent = Object.keys(TREE).join(' · ');

  // KPI cards — 5 cards: plantas, equipos, puntos, realizadas, % cumplimiento
  document.getElementById('globalKpis').innerHTML = `
    <div class="bg-white rounded-xl border border-blue-200 p-4 flex items-center gap-3">
      <div class="w-10 h-10 bg-blue-50 rounded-lg flex items-center justify-center text-xl flex-shrink-0">🏭</div>
      <div><div class="text-2xl font-bold text-br">${Object.keys(TREE).length}</div><div class="text-xs text-slate-500 font-medium">Plantas</div></div>
    </div>
    <div class="bg-white rounded-xl border border-violet-200 p-4 flex items-center gap-3">
      <div class="w-10 h-10 bg-violet-50 rounded-lg flex items-center justify-center text-xl flex-shrink-0">⚙️</div>
      <div><div class="text-2xl font-bold text-violet-700">${teq.toLocaleString('es-CL')}</div><div class="text-xs text-slate-500 font-medium">Equipos</div></div>
    </div>
    <div class="bg-white rounded-xl border border-amber-200 p-4 flex items-center gap-3">
      <div class="w-10 h-10 bg-amber-50 rounded-lg flex items-center justify-center text-xl flex-shrink-0">💧</div>
      <div><div class="text-2xl font-bold text-amber-700">${tpt.toLocaleString('es-CL')}</div><div class="text-xs text-slate-500 font-medium">Puntos de lubricación</div></div>
    </div>
    <div class="bg-white rounded-xl border ${cumplBorder} p-4">
      <div class="flex items-center gap-3 mb-2">
        <div class="w-10 h-10 ${cumplBg} rounded-lg flex items-center justify-center text-xl flex-shrink-0">📊</div>
        <div>
          <div class="text-2xl font-bold ${cumplColor}">${cumplRaw}%</div>
          <div class="text-xs text-slate-500 font-medium">Cumplimiento</div>
        </div>
      </div>
      <div class="h-1.5 bg-slate-100 rounded-full overflow-hidden">
        <div class="h-full ${cumplBar} rounded-full transition-all" style="width:${cumplPct}%"></div>
      </div>
      <div class="text-xs text-slate-400 mt-1">${thr} realizadas de ${tac} programadas</div>
    </div>`;

  // Plant cards
  const cambiosGlobal = [];
  document.getElementById('plantCards').innerHTML = Object.entries(TREE).map(([pl, areas]) => {
    let eq = countEq(areas), pt = 0, ac = 0, hr = 0, chg = 0;
    const cambiosPl = [];
    Object.values(areas).forEach(ar =>
      Object.values(ar).forEach(li =>
        Object.values(li).forEach((edata, _, arr) => {
          pt += countPts(edata); ac += countActs(edata); hr += getHistCount(edata);
          Object.values(edata.componentes).forEach(co =>
            Object.values(co).forEach(pd => {
              if (lubDiff(pd.lub_actual, pd.lub_prop)) {
                chg++;
                cambiosPl.push({ equipo: Object.keys(arr).join(''), actual: pd.lub_actual, prop: pd.lub_prop });
              }
            })
          );
        })
      )
    );
    const cumplRaw = ac ? Math.round(hr / ac * 100) : 0;
    const cumpl = Math.min(cumplRaw, 100);
    const cc = cumplRaw >= 90 ? '#16A34A' : cumplRaw >= 70 ? '#D97706' : '#DC2626';
    const cb = cumplRaw >= 90 ? 'bg-green-500' : cumplRaw >= 70 ? 'bg-amber-500' : 'bg-red-500';
    const areaNames = Object.keys(areas);
    const plSafe = pl.replace(/'/g, "\\'");
    return `<div class="plant-card bg-white rounded-xl border border-slate-200 p-5 hover:border-br" onclick="goToPlant('${plSafe}')">
      <div class="flex items-start justify-between mb-3">
        <div>
          <div class="text-base font-bold text-ink">${pl}</div>
          <div class="text-xs text-slate-400 mt-0.5">${eq} equipos · ${pt} puntos</div>
        </div>
        <div class="text-right flex-shrink-0">
          <div class="text-2xl font-bold" style="color:${cc}">${cumplRaw}%</div>
          <div class="text-xs text-slate-400">cumplimiento</div>
        </div>
      </div>
      <div class="h-2 bg-slate-100 rounded-full overflow-hidden mb-3">
        <div class="h-full ${cb} rounded-full transition-all" style="width:${cumpl}%"></div>
      </div>
      <div class="flex flex-wrap gap-1.5 mb-3">
        ${areaNames.map(a => `<span class="text-xs bg-slate-100 text-slate-500 border border-slate-200 px-2 py-0.5 rounded-full">${a}</span>`).join('')}
      </div>
      <div class="grid grid-cols-2 gap-2 mb-3">
        <div class="bg-slate-50 rounded-lg p-2.5 text-center">
          <div class="text-xs text-slate-400 mb-0.5">Programadas</div>
          <div class="text-lg font-bold text-slate-700">${ac}</div>
        </div>
        <div class="bg-green-50 rounded-lg p-2.5 text-center border border-green-100">
          <div class="text-xs text-green-600 mb-0.5">Realizadas</div>
          <div class="text-lg font-bold text-green-700">${hr}</div>
        </div>
      </div>
      ${chg > 0 ? `<div class="flex items-center gap-1.5 text-xs text-orange-600 bg-orange-50 border border-orange-100 rounded-lg px-2.5 py-1.5">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg>
        ${chg} cambios de lubricante recomendados</div>` : `<div class="text-xs text-green-600 bg-green-50 border border-green-100 rounded-lg px-2.5 py-1.5 text-center">✓ Sin cambios de lubricante</div>`}
      <div class="pt-3 mt-2 border-t border-slate-100 flex justify-end">
        <span class="text-xs font-semibold text-br flex items-center gap-1">Ver árbol
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m9 18 6-6-6-6"/></svg>
        </span>
      </div>
    </div>`;
  }).join('');

  // Cambios de lubricante — summary table
  const cambios = [];
  Object.entries(TREE).forEach(([pl, areas]) =>
    Object.entries(areas).forEach(([ar, lineas]) =>
      Object.entries(lineas).forEach(([li, equipos]) =>
        Object.entries(equipos).forEach(([eq, edata]) =>
          Object.entries(edata.componentes).forEach(([comp, puntos]) =>
            Object.entries(puntos).forEach(([pu, pd]) => {
              if (lubDiff(pd.lub_actual, pd.lub_prop))
                cambios.push({ pl, ar, eq, comp, pu, actual: pd.lub_actual, marcaAct: pd.marca_actual, prop: pd.lub_prop, marcaProp: pd.marca_prop });
            })
          )
        )
      )
    )
  );

  const cambiosEl = document.getElementById('cambiosSection');
  if (cambiosEl && cambios.length) {
    cambiosEl.innerHTML = `
      <h2 class="text-sm font-bold text-ink mb-3 flex items-center gap-2">
        <span class="w-5 h-5 bg-orange-100 rounded flex items-center justify-center text-xs">⚠</span>
        Cambios de lubricante recomendados
        <span class="text-xs font-normal text-slate-400 ml-1">${cambios.length} puntos</span>
      </h2>
      <div class="bg-white rounded-xl border border-orange-100 overflow-hidden">
        <table class="w-full text-xs">
          <thead>
            <tr class="bg-orange-50 text-slate-500 uppercase tracking-wide" style="font-size:9px">
              <th class="text-left px-3 py-2.5 font-semibold">Planta / Área</th>
              <th class="text-left px-3 py-2.5 font-semibold">Equipo · Punto</th>
              <th class="text-left px-3 py-2.5 font-semibold">Lubricante actual</th>
              <th class="text-left px-3 py-2.5 font-semibold hidden sm:table-cell">→ Propuesto</th>
            </tr>
          </thead>
          <tbody>
            ${cambios.map((c, i) => `
              <tr class="border-t border-slate-100 ${i % 2 ? 'bg-slate-50/40' : ''}">
                <td class="px-3 py-2 text-slate-500">${c.pl}<br><span class="text-slate-400">${c.ar}</span></td>
                <td class="px-3 py-2 font-medium text-slate-700">${c.eq}<br><span class="text-slate-400 font-normal">${c.comp} · ${c.pu}</span></td>
                <td class="px-3 py-2 text-orange-700">${c.actual}<br><span class="text-slate-400">${c.marcaAct}</span></td>
                <td class="px-3 py-2 text-br font-semibold hidden sm:table-cell">${c.prop}<br><span class="text-slate-400 font-normal">${c.marcaProp}</span></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }
}

function goToPlant(pl) {
  currentPlanta = pl;
  setView('tree');
  buildPlantTabs();
  renderTree();
  renderSidebar();
  document.getElementById('searchBox').value = '';
}

// ── Plant tabs ────────────────────────────────────────────────────────────────
function buildPlantTabs() {
  document.getElementById('plantTabs').innerHTML = Object.keys(TREE).map(pl => `
    <button onclick="selectPlanta(this,'${pl.replace(/'/g, "\\'")}')"
      class="plant-btn px-4 py-1.5 text-sm font-medium rounded-lg text-slate-600 hover:bg-slate-100 whitespace-nowrap ${pl === currentPlanta ? 'active' : ''}"
      data-pl="${pl.replace(/"/g, '&quot;')}">${pl}</button>`).join('');
}

function selectPlanta(btn, pl) {
  currentPlanta = pl;
  document.querySelectorAll('.plant-btn').forEach(b => b.classList.toggle('active', b.dataset.pl === pl));
  document.getElementById('searchBox').value = '';
  renderTree();
  renderSidebar();
}

// ── Sidebar ───────────────────────────────────────────────────────────────────
function renderSidebar() {
  const areas = TREE[currentPlanta] || {};
  document.getElementById('sidebarAreas').innerHTML = Object.entries(areas).map(([ar, lineas]) => {
    let neq = 0;
    Object.values(lineas).forEach(li => neq += Object.keys(li).length);
    return `<button class="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-600 hover:bg-slate-50 transition-all flex justify-between"
      onclick="document.getElementById('area_'+safeId('${ar.replace(/'/g, "\\'")}')).scrollIntoView({behavior:'smooth',block:'start'})">
      <span class="truncate">${ar}</span><span class="text-slate-400 ml-1 flex-shrink-0">${neq}</span></button>`;
  }).join('');

  let teq = 0, tpt = 0, tac = 0, thr = 0;
  Object.values(areas).forEach(ar =>
    Object.values(ar).forEach(li =>
      Object.values(li).forEach(eq => {
        teq++; tpt += countPts(eq); tac += countActs(eq); thr += getHistCount(eq);
      })
    )
  );
  document.getElementById('sidebarStats').innerHTML = `
    <div class="flex justify-between text-xs"><span class="text-slate-400">Equipos</span><span class="font-semibold text-slate-700">${teq}</span></div>
    <div class="flex justify-between text-xs"><span class="text-slate-400">Puntos</span><span class="font-semibold text-slate-700">${tpt}</span></div>
    <div class="flex justify-between text-xs"><span class="text-slate-400">Act. Programadas</span><span class="font-semibold text-slate-700">${tac}</span></div>
    <div class="flex justify-between text-xs"><span class="text-slate-400">Historial</span><span class="font-semibold text-green-600">${thr}</span></div>`;
}

// ── Tree ──────────────────────────────────────────────────────────────────────
function renderTree() {
  const root = document.getElementById('treeRoot');
  root.innerHTML = '';
  nodeSeq = 0;
  Object.entries(TREE[currentPlanta] || {}).forEach(([ar, lineas]) => root.appendChild(buildArea(ar, lineas)));
}

function safeId(s) {
  return btoa(unescape(encodeURIComponent(s))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function buildArea(ar, lineas) {
  let neq = 0, npt = 0;
  Object.values(lineas).forEach(li => Object.values(li).forEach(eq => { neq++; npt += countPts(eq); }));
  const id = 'area_' + safeId(ar);
  const div = document.createElement('div');
  div.id = id;
  div.className = 'mb-1.5';
  div.innerHTML = `
    <button onclick="toggle(this)" class="node-pill w-full text-left flex items-center gap-2 px-4 py-2.5 rounded-xl border pill-area">
      <svg class="toggle-icon text-green-400 transition-transform flex-shrink-0" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m9 18 6-6-6-6"/></svg>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-green-600 flex-shrink-0"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
      <span class="text-sm font-semibold text-green-800 flex-1">${ar}</span>
      <span class="text-xs text-green-600 bg-green-100 px-2 py-0.5 rounded-full font-medium">${neq} eq · ${npt} pts</span>
    </button>
    <div class="children hidden pl-5 pt-1 space-y-1"></div>`;
  const ch = div.querySelector('.children');
  let built = false;
  div.querySelector('button').addEventListener('click', () => { if (!built) { buildLineas(ch, lineas); built = true; } });
  return div;
}

function buildLineas(container, lineas) {
  Object.entries(lineas).forEach(([li, equipos]) => {
    const neq = Object.keys(equipos).length;
    const div = document.createElement('div');
    div.className = 'mb-0.5';
    div.innerHTML = `
      <button onclick="toggle(this)" class="node-pill w-full text-left flex items-center gap-2 px-3.5 py-2 rounded-lg border pill-linea">
        <svg class="toggle-icon text-orange-400 transition-transform flex-shrink-0" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m9 18 6-6-6-6"/></svg>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-orange-500 flex-shrink-0"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>
        <span class="text-xs font-semibold text-orange-900 flex-1 truncate">${li}</span>
        <span class="text-xs text-orange-400 font-medium">${neq} eq</span>
      </button>
      <div class="children hidden pl-5 pt-0.5 space-y-0.5"></div>`;
    const ch = div.querySelector('.children');
    let built = false;
    div.querySelector('button').addEventListener('click', () => { if (!built) { buildEquipos(ch, equipos); built = true; } });
    container.appendChild(div);
  });
}

function buildEquipos(container, equipos) {
  Object.entries(equipos).forEach(([eq, edata]) => {
    const npt = countPts(edata), nh = getHistCount(edata);
    const div = document.createElement('div');
    div.className = 'mb-0.5';
    div.innerHTML = `
      <button onclick="toggle(this)" class="node-pill w-full text-left flex items-center gap-2 px-3.5 py-2 rounded-lg border pill-equipo">
        <svg class="toggle-icon text-blue-400 transition-transform flex-shrink-0" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m9 18 6-6-6-6"/></svg>
        <span class="text-sm flex-shrink-0">${eqIcon(edata.tipo)}</span>
        <span class="text-xs font-semibold text-blue-900 flex-1 truncate" title="${eq.replace(/"/g, '&quot;')}">${eq}</span>
        <div class="flex items-center gap-1.5 flex-shrink-0">
          ${nh > 0 ? `<span class="badge bg-green-50 text-green-600">${nh} reg.</span>` : ''}
          <span class="text-xs text-blue-400 font-medium">${npt}pt</span>
        </div>
      </button>
      <div class="children hidden pl-5 pt-0.5 space-y-0.5"></div>`;
    const ch = div.querySelector('.children');
    let built = false;
    div.querySelector('button').addEventListener('click', () => { if (!built) { buildComps(ch, edata, eq); built = true; } });
    container.appendChild(div);
  });
}

function buildComps(container, edata, eqName) {
  Object.entries(edata.componentes).forEach(([co, puntos]) => {
    const npt = Object.keys(puntos).length;
    const div = document.createElement('div');
    div.className = 'mb-0.5';
    div.innerHTML = `
      <button onclick="toggle(this)" class="node-pill w-full text-left flex items-center gap-2 px-3.5 py-2 rounded-lg border pill-comp">
        <svg class="toggle-icon text-violet-400 transition-transform flex-shrink-0" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m9 18 6-6-6-6"/></svg>
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-violet-500 flex-shrink-0"><circle cx="12" cy="12" r="3"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M4.93 4.93a10 10 0 0 0 0 14.14"/></svg>
        <span class="text-xs font-medium text-violet-900 flex-1 truncate">${co}</span>
        <span class="text-xs text-violet-400 font-medium flex-shrink-0">${npt}pts</span>
      </button>
      <div class="children hidden pl-5 pt-0.5 space-y-0.5"></div>`;
    const ch = div.querySelector('.children');
    let built = false;
    div.querySelector('button').addEventListener('click', () => { if (!built) { buildPuntos(ch, puntos, co, eqName); built = true; } });
    container.appendChild(div);
  });
}

function buildPuntos(container, puntos, compName, eqName) {
  Object.entries(puntos).forEach(([pu, pdata]) => {
    const hist = getPuntoHist(pdata);
    const changed = lubDiff(pdata.lub_actual, pdata.lub_prop);
    const div = document.createElement('div');
    div.className = 'mb-0.5';
    div.innerHTML = `
      <button class="node-pill w-full text-left flex items-center gap-2 px-3.5 py-2 rounded-lg border pill-punto hover:border-yellow-400"
        data-punto="${encodeURIComponent(JSON.stringify({ pu, compName, eqName, pdata }))}">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-amber-500 flex-shrink-0 ml-0.5"><path d="M12 22V12m0 0a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z"/></svg>
        <span class="text-xs font-medium text-amber-900 flex-1 truncate">${pu}</span>
        <div class="flex items-center gap-1 flex-shrink-0">
          ${changed ? '<span class="badge bg-orange-50 text-orange-500">⚠ Cambio</span>' : ''}
          ${hist.length > 0 ? `<span class="badge bg-green-50 text-green-600">${hist.length} hist.</span>` : ''}
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#FCD34D" stroke-width="2.5"><path d="m9 18 6-6-6-6"/></svg>
        </div>
      </button>`;
    div.querySelector('button').addEventListener('click', function () {
      const d = JSON.parse(decodeURIComponent(this.dataset.punto));
      openModal(d.pu, d.compName, d.eqName, d.pdata);
    });
    container.appendChild(div);
  });
}

// ── Toggle ────────────────────────────────────────────────────────────────────
function toggle(btn) {
  const ch = btn.nextElementSibling;
  const ic = btn.querySelector('.toggle-icon');
  const open = ch.classList.toggle('hidden');
  if (ic) ic.style.transform = open ? '' : 'rotate(90deg)';
  if (!open) ch.classList.add('slide-down');
}

// ── Modal ─────────────────────────────────────────────────────────────────────
function switchTab(name, btn) {
  document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.modal-tab').forEach(t => t.classList.remove('active'));
  document.getElementById('tab-' + name).classList.add('active');
  btn.classList.add('active');
}

function openModal(pu, co, eq, pdata) {
  const hist = getPuntoHist(pdata);
  document.getElementById('modalBreadcrumb').textContent = eq + ' › ' + co;
  document.getElementById('modalTitle').textContent = pu;
  document.getElementById('modalMeta').innerHTML = [
    pdata.tipo_lub ? `<span class="badge bg-slate-100 text-slate-600">${pdata.tipo_lub}</span>` : '',
    pdata.acceso   ? `<span class="badge bg-slate-100 text-slate-600">${pdata.acceso}</span>` : '',
    hist.length    ? `<span class="badge bg-green-50 text-green-600">${hist.length} registros históricos</span>` : '',
  ].join('');

  const diff = lubDiff(pdata.lub_actual, pdata.lub_prop);
  document.getElementById('lubCards').innerHTML = `
    <div class="rounded-xl border p-3.5 ${diff ? 'border-orange-200 bg-orange-50' : 'border-slate-200 bg-slate-50'}">
      <div class="text-xs font-semibold uppercase tracking-wide mb-1.5 ${diff ? 'text-orange-500' : 'text-slate-400'}">Lubricante Actual</div>
      <div class="font-semibold text-sm text-slate-800">${clean(pdata.lub_actual) || '—'}</div>
      ${pdata.marca_actual ? `<div class="text-xs text-slate-400 mt-0.5">${pdata.marca_actual}</div>` : ''}
    </div>
    <div class="rounded-xl border p-3.5 ${diff ? 'border-br/40 bg-brlight' : 'border-slate-200 bg-slate-50'}">
      <div class="text-xs font-semibold uppercase tracking-wide mb-1.5 ${diff ? 'text-br' : 'text-slate-400'}">Lubricante Propuesto</div>
      <div class="font-semibold text-sm ${diff ? 'text-brdark' : 'text-slate-800'}">${clean(pdata.lub_prop) || '—'}</div>
      ${pdata.marca_prop ? `<div class="text-xs ${diff ? 'text-br/70' : 'text-slate-400'} mt-0.5">${pdata.marca_prop}</div>` : ''}
      ${diff ? `<div class="mt-1.5 text-xs font-semibold text-br flex items-center gap-1">⚡ Cambio recomendado</div>` : ''}
    </div>`;

  document.getElementById('cntAct').textContent = pdata.actividades.length;
  document.getElementById('tab-actividades').innerHTML = pdata.actividades.map(a => {
    const { c, l } = intTag(a.int);
    return `<div class="rounded-xl border border-slate-200 p-4">
      <div class="flex items-start justify-between gap-2 mb-3">
        <div class="font-semibold text-slate-800 text-sm">${a.ac}</div>
        <div class="flex gap-1.5 flex-shrink-0">
          <span class="badge ${c}">${l}</span>
          <span class="badge ${a.aut === 'Si' ? 'bg-green-50 text-green-600 border border-green-200' : 'bg-slate-100 text-slate-500'}">${a.aut === 'Si' ? 'AUTO' : 'MANUAL'}</span>
        </div>
      </div>
      <div class="grid grid-cols-3 gap-2">
        <div class="bg-slate-50 rounded-lg p-2"><div class="text-xs text-slate-400 mb-0.5">Consumo est.</div><div class="text-xs font-semibold text-slate-700">${clean(a.con) !== '—' ? clean(a.con) + ' ml' : '—'}</div></div>
        <div class="bg-slate-50 rounded-lg p-2"><div class="text-xs text-slate-400 mb-0.5">Tiempo est.</div><div class="text-xs font-semibold text-slate-700">${clean(a.ti) !== '—' ? clean(a.ti) + ' min' : '—'}</div></div>
        <div class="bg-slate-50 rounded-lg p-2"><div class="text-xs text-slate-400 mb-0.5">Acceso</div><div class="text-xs font-semibold text-slate-700">${clean(pdata.acceso)}</div></div>
      </div>
      ${a.com ? `<div class="mt-2 text-xs text-slate-500 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">💬 ${a.com}</div>` : ''}
    </div>`;
  }).join('');

  document.getElementById('cntHist').textContent = hist.length;
  if (!hist.length) {
    document.getElementById('tab-historial').innerHTML = `
      <div class="text-center py-12 text-slate-400">
        <div class="text-3xl mb-2">📋</div>
        <div class="text-sm font-medium">Sin registros históricos</div>
      </div>`;
  } else {
    document.getElementById('tab-historial').innerHTML = `
      <div class="overflow-x-auto rounded-xl border border-slate-200">
        <table class="w-full text-xs">
          <thead><tr class="bg-slate-50 text-slate-400 uppercase tracking-wide" style="font-size:9px">
            <th class="text-left px-3 py-2.5 font-semibold">Actividad</th>
            <th class="text-left px-3 py-2.5 font-semibold">Lubricante usado</th>
            <th class="text-left px-3 py-2.5 font-semibold">F. Prog.</th>
            <th class="text-left px-3 py-2.5 font-semibold">F. Ejec.</th>
            <th class="text-left px-3 py-2.5 font-semibold">Responsable</th>
            <th class="text-right px-3 py-2.5 font-semibold">C. Real</th>
            <th class="text-right px-3 py-2.5 font-semibold">T. Real</th>
          </tr></thead>
          <tbody>${hist.map((h, i) => `
            <tr class="hist-row border-t border-slate-100 ${i % 2 ? 'bg-slate-50/40' : ''}">
              <td class="px-3 py-2.5 font-medium text-slate-800">${h.act}</td>
              <td class="px-3 py-2.5 text-slate-600">${h.lub}${h.mar ? ' <span class="text-slate-400">· ' + h.mar + '</span>' : ''}</td>
              <td class="px-3 py-2.5 text-slate-500">${h.fp || '—'}</td>
              <td class="px-3 py-2.5 font-medium text-slate-700">${h.fe || '—'}</td>
              <td class="px-3 py-2.5 text-slate-600">${h.resp || '—'}</td>
              <td class="px-3 py-2.5 text-right text-slate-700">${h.cr && h.cr !== '0' ? h.cr + ' ml' : '—'}</td>
              <td class="px-3 py-2.5 text-right text-slate-700">${h.tr && h.tr !== '0' ? h.tr + ' min' : '—'}</td>
            </tr>
            ${h.com ? `<tr class="${i % 2 ? 'bg-slate-50/40' : ''}"><td colspan="7" class="px-3 pb-2 text-slate-400 text-xs italic">💬 ${h.com}</td></tr>` : ''}`).join('')}
          </tbody>
        </table>
      </div>`;
  }

  switchTab('actividades', document.querySelector('.modal-tab'));
  document.getElementById('modal').classList.remove('hidden');
}

function closeModal() { document.getElementById('modal').classList.add('hidden'); }

// ── Search ────────────────────────────────────────────────────────────────────
function doSearch(q) {
  q = q.toLowerCase().trim();
  const root = document.getElementById('treeRoot');
  if (!q) { renderTree(); renderSidebar(); return; }

  const res = [];
  Object.entries(TREE).forEach(([pl, areas]) =>
    Object.entries(areas).forEach(([ar, lineas]) =>
      Object.entries(lineas).forEach(([li, equipos]) =>
        Object.entries(equipos).forEach(([eq, edata]) => {
          let hit = eq.toLowerCase().includes(q)
            || (edata.tipo || '').toLowerCase().includes(q)
            || (edata.cod || '').toLowerCase().includes(q);
          if (!hit) Object.values(edata.componentes).forEach(co =>
            Object.values(co).forEach(pd => {
              if ((pd.lub_actual || '').toLowerCase().includes(q) ||
                  (pd.lub_prop  || '').toLowerCase().includes(q)) hit = true;
              pd.actividades.forEach(a => { if ((a.ac || '').toLowerCase().includes(q)) hit = true; });
            })
          );
          if (hit) res.push({ pl, ar, li, eq, edata });
        })
      )
    )
  );

  root.innerHTML = `<div class="text-xs text-slate-500 mb-4">${res.length} resultado(s) para <span class="font-semibold text-br">"${q}"</span></div>`;
  if (!res.length) {
    root.innerHTML += `<div class="text-center py-16 text-slate-400"><div class="text-3xl mb-2">🔍</div><div class="text-sm">Sin resultados</div></div>`;
    return;
  }

  const grid = document.createElement('div');
  grid.className = 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3';
  res.slice(0, 48).forEach(m => {
    const npt = countPts(m.edata), nh = getHistCount(m.edata);
    const c = document.createElement('div');
    c.className = 'bg-white rounded-xl border border-slate-200 p-4 hover:border-br cursor-pointer transition-all';
    c.innerHTML = `
      <div class="flex items-start gap-2 mb-2">
        <span class="text-lg flex-shrink-0">${eqIcon(m.edata.tipo)}</span>
        <div class="min-w-0">
          <div class="text-sm font-bold text-ink truncate">${m.eq}</div>
          <div class="text-xs text-slate-400 truncate">${m.pl} › ${m.ar} › ${m.li}</div>
        </div>
      </div>
      <div class="flex flex-wrap gap-1 mt-2">
        ${m.edata.cod ? `<span class="badge bg-slate-100 text-slate-500">${m.edata.cod}</span>` : ''}
        <span class="badge bg-blue-50 text-blue-600">${npt} puntos</span>
        ${nh > 0 ? `<span class="badge bg-green-50 text-green-600">${nh} hist.</span>` : ''}
      </div>`;
    c.addEventListener('click', () => goToPlant(m.pl));
    grid.appendChild(c);
  });

  if (res.length > 48) {
    const more = document.createElement('div');
    more.className = 'col-span-full text-center text-xs text-slate-400 py-2';
    more.textContent = `… y ${res.length - 48} más. Refina la búsqueda.`;
    grid.appendChild(more);
  }
  root.appendChild(grid);
}
