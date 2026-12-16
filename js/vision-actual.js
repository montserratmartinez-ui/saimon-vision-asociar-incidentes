/* ============================================================
   SAIMON VISION (UI actual) · VISTA CAD · v3 · LISTAS RELACIONADAS
   ------------------------------------------------------------
   Ver docs/asociar-incidentes/ticket-jira-v2.md.

   - Sin sincronía directa con CAD Saimon: no se muestran estados de
     CAD (creado, despachado, cerrado, fallido) ni se asocia en CAD.
   - La vista se actualiza sola cada 3 min si el operador se queda en ella.
   - Sugerencia de relacionados: mismo TIPO, dentro de una VENTANA DE
     TIEMPO configurable y por UBICACIÓN de la cámara.
     Prioridad: misma cámara > cámara cercana > otra zona.
   - "Relacionar en lista": a una lista existente o a una nueva; se ven todos los incidentes (sugeridos primero).
   - "Ver lista": consulta sus incidentes y permite quitarlos.
   ============================================================ */
(function () {
  const A = window.Asociaciones;
  if (!A) return;

  const $ = id => document.getElementById(id);
  const REFRESH_S = 180;                 // actualización automática: 3 min
  const START = new Date("2026-12-02T20:21:41"); // reloj fijo de la maqueta

  /* ---------- Formato ---------- */
  const icon = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
  const hms = d => d.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  function when(ts) {
    const d = new Date(ts);
    if (d.getDate() === 2 && d.getMonth() === 11) return hms(d);
    const dd = String(d.getDate()).padStart(2, "0"), mm = String(d.getMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}/${d.getFullYear()} ${hms(d)}`;
  }
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const PRIO_CLASS = { alta: "tag--high", media: "tag--mid", baja: "" };
  const offsetLabel = m => m === 0 ? "misma hora" : `${m > 0 ? "+" : "−"}${Math.abs(m)} min`;

  /* ============================================================
     TABLA
     ============================================================ */
  const rows = $("cad-rows");

  function listCell(inc) {
    const lists = A.listsOf(inc.id);
    return lists.length
      ? lists.map(l => `<button class="table__list" type="button" data-view="${l.id}" title="Ver lista">${icon("i-list")}<span>${esc(l.nombre)}</span></button>`).join("")
      : `<span class="table__sub">Sin lista</span>`;
  }

  function renderTable(flash = []) {
    rows.innerHTML = A.incidents.map(inc => `
      <tr class="${A.listsOf(inc.id).length ? "is-listed" : ""} ${flash.includes(inc.id) ? "is-flash" : ""}" data-id="${inc.id}">
        <td><img class="table__thumb" src="${inc.thumb}" alt=""></td>
        <td>${inc.folio
          ? `<p class="table__folio">${inc.folio}</p><p class="table__sub">emergencia ${inc.emergencia}</p>`
          : `<p class="table__folio table__folio--none">Sin folio CAD</p><p class="table__sub">solo en Saimon Vision</p>`}</td>
        <td class="table__coords">${inc.lat.toFixed(6)}<br>${inc.lng.toFixed(6)}</td>
        <td><p class="table__date">${when(inc.ts)}</p><p class="table__cam">${inc.camara}</p></td>
        <td><p class="table__type">${inc.tipo}</p><p class="table__cam">${inc.folio ? inc.desc : "sin descripción"}</p></td>
        <td class="table__by">svision</td>
        <td>${listCell(inc)}</td>
        <td class="table__actions"><button class="btn btn--ghost btn--sm" type="button" data-add="${inc.id}">${icon("i-list")}Relacionar en lista</button></td>
      </tr>`).join("");
    $("cad-count").textContent = `${A.incidents.length} de ${A.incidents.length} incidentes`;
  }

  rows.addEventListener("click", e => {
    const add = e.target.closest("[data-add]");
    if (add) { openAddFromIncident(add.dataset.add); return; }
    const view = e.target.closest("[data-view]");
    if (view) openView(view.dataset.view);
  });

  /* ============================================================
     SUGERENCIA DE RELACIONADOS (aviso sobre la tabla)
     ============================================================ */
  let windowMin = 5;
  let groups = [];

  function computeRelated(stamp) {
    groups = A.relatedGroups(windowMin);
    const g = groups[0];
    $("rel-banner").hidden = !g;
    if (!g) return;
    const n = lvl => g.filter(x => x.prio.level === lvl).length;
    const span = Math.max(...g.map(x => x.offset));
    const parts = [];
    if (n("alta")) parts.push(`${n("alta")} de la misma cámara`);
    if (n("media")) parts.push(`${n("media")} de cámaras cercanas`);
    if (n("baja")) parts.push(`${n("baja")} de otra zona`);
    $("rel-count").textContent = `${g.length} incidentes pueden estar relacionados`;
    $("rel-why").textContent = `${g[0].inc.tipo.toLowerCase()} en ${span || 1} min · ${parts.join(", ")}` +
      (groups.length > 1 ? ` · y ${plural(groups.length - 1, "grupo más", "grupos más")}` : "");
    if (stamp) $("rel-at").textContent = stamp;
  }

  $("rel-window").addEventListener("change", e => {
    windowMin = Number(e.target.value);
    computeRelated(`Ventana de ${windowMin} min · recalculado ${hms(clock())}`);
  });
  $("rel-review").addEventListener("click", () => {
    const g = groups[0];
    if (!g) return;
    openAdd(g.map(x => ({ inc: x.inc, prio: x.prio, offset: x.offset, checked: true })), {
      why: `Mismo tipo en una ventana de ${windowMin} min. Primero los de la misma cámara, luego cámaras cercanas.`,
      target: "__new"
    });
  });

  /* ============================================================
     ACTUALIZACIÓN AUTOMÁTICA (cada 3 min si sigues en la vista)
     ============================================================ */
  const t0 = Date.now();
  const clock = () => new Date(START.getTime() + (Date.now() - t0));
  let lastRefresh = clock();
  let left = REFRESH_S;

  function tick() {
    left -= 1;
    if (left <= 0) {
      lastRefresh = clock();
      left = REFRESH_S;
      const sync = $("refresh");
      sync.classList.add("is-busy");
      setTimeout(() => sync.classList.remove("is-busy"), 900);
      renderTable();
      computeRelated(`Actualizado automáticamente · ${hms(lastRefresh)}`);
    }
    const m = Math.floor(left / 60), s = String(left % 60).padStart(2, "0");
    $("refresh-text").textContent = `Actualizado ${hms(lastRefresh)} · próxima en ${m}:${s}`;
  }
  setInterval(tick, 1000);

  /* ============================================================
     PANEL · AGREGAR A LISTA
     items: [{ inc, prio?, offset?, checked }]
     ============================================================ */
  const dAdd = $("lista");
  let items = [];
  let sel = new Set();
  let ctx = {};

  function openAddFromIncident(id) {
    const base = A.byId(id);
    const related = A.relatedTo(id, windowMin);
    openAdd([{ inc: base, checked: true, base: true }, ...related.map(r => ({ ...r, checked: false }))], {
      why: related.length
        ? `Sugeridos: mismo tipo en ±${windowMin} min, primero la misma cámara y luego cámaras cercanas. Abajo están todos los incidentes.`
        : `Sin sugeridos en ±${windowMin} min. Abajo están todos los incidentes.`
    });
  }

  function openAdd(list, context = {}) {
    /* Se ven todos los incidentes: primero los sugeridos (con prioridad) y
       después el resto, sin preseleccionar. Desde una lista se omiten los
       que ya están en ella. */
    const shown = new Set(list.map(x => x.inc.id));
    const inTarget = (A.lists().find(l => l.id === context.target) || { ids: [] }).ids;
    const others = A.incidents
      .filter(i => !shown.has(i.id) && !inTarget.includes(i.id))
      .sort((a, b) => new Date(b.ts) - new Date(a.ts))
      .map(i => ({ inc: i, checked: false, other: true }));
    items = [...list, ...others];
    sel = new Set(list.filter(x => x.checked).map(x => x.inc.id));
    ctx = context;
    $("lista-q").value = "";
    const chosen = list.filter(x => x.checked).map(x => x.inc);
    const first = (chosen.length ? chosen : list.map(x => x.inc)).sort((a, b) => new Date(a.ts) - new Date(b.ts))[0];
    $("lista-name").value = `${first.tipo} · ${when(first.ts).slice(-8, -3)}`;
    $("lista-inc-why").textContent = ctx.why || "";
    renderOptions();
    renderAdd();
    dAdd.showModal();
  }

  function addItem(x) {
    const { inc } = x;
    const tags = [];
    if (x.base) tags.push(`<span class="tag tag--strong">Incidente seleccionado</span>`);
    if (x.prio) tags.push(`<span class="tag ${PRIO_CLASS[x.prio.level]}">${x.prio.label}</span>`);
    if (x.prio && x.offset !== undefined) tags.push(`<span class="tag">${offsetLabel(x.offset)}</span>`);
    A.listsOf(inc.id).forEach(l => tags.push(`<span class="tag tag--list">${icon("i-list")}${esc(l.nombre)}</span>`));
    return `
      <li>
        <button class="assoc-item" type="button" data-id="${inc.id}" aria-pressed="${sel.has(inc.id)}">
          <img src="${inc.thumb}" alt="">
          <span class="assoc-item__main">
            <span class="assoc-item__folio">${inc.folio || "Sin folio CAD"}<span class="assoc-item__time">${when(inc.ts)}</span></span>
            <span class="assoc-item__type">${inc.tipo}</span>
            <span class="assoc-item__dir">${inc.camara}</span>
            <span class="assoc-item__tags">${tags.join("")}</span>
          </span>
          <span class="assoc-item__check" aria-hidden="true">${icon("i-check")}</span>
        </button>
      </li>`;
  }

  function renderOptions() {
    const lists = A.lists();
    /* Lista propuesta: la indicada, o la que ya tenga alguno de estos
       incidentes; si ninguno está en una lista, crear una nueva. */
    const holder = lists.find(l => items.some(x => !x.other && l.ids.includes(x.inc.id)));
    const target = ctx.target || (holder ? holder.id : "__new");
    $("lista-options").innerHTML = lists.map(l => `
      <label class="list-opt">
        <input type="radio" name="lista" value="${l.id}" ${l.id === target ? "checked" : ""}>
        <span class="list-opt__main">
          <span class="list-opt__name">${esc(l.nombre)}</span>
          <span class="list-opt__meta">${plural(l.ids.length, "incidente", "incidentes")}</span>
        </span>
      </label>`).join("");
    dAdd.querySelector('input[value="__new"]').checked = target === "__new";
  }

  const chosenList = () => (dAdd.querySelector('input[name="lista"]:checked') || {}).value;

  function renderAdd() {
    const q = $("lista-q").value.trim().toLowerCase();
    const match = x => !q || [x.inc.folio || "sin folio", x.inc.tipo, x.inc.camara, x.inc.desc].join(" ").toLowerCase().includes(q);
    const suggested = items.filter(x => !x.other && match(x));
    const rest = items.filter(x => x.other && match(x));
    const head = (txt, n) => `<li class="assoc-group" role="presentation">${txt}<span class="count mono">${n}</span></li>`;
    $("lista-inc").innerHTML = (suggested.length || rest.length)
      ? (suggested.length ? head("Sugeridos", suggested.length) + suggested.map(addItem).join("") : "")
        + (rest.length ? head("Todos los incidentes", rest.length) + rest.map(addItem).join("") : "")
      : `<li class="assoc-empty">${icon("i-search")}<p>${q ? "Sin coincidencias para la búsqueda" : "No hay incidentes para relacionar"}</p></li>`;
    $("lista-inc-count").textContent = sel.size;
    const target = chosenList();
    const isNew = target === "__new";
    const name = $("lista-name").value.trim();
    dAdd.querySelector(".list-opt--new").classList.toggle("is-active", isNew);
    $("lista-save").disabled = !(sel.size && target && (!isNew || name));
    $("lista-diff").textContent = !sel.size ? "Elige al menos un incidente."
      : isNew ? (name ? `${plural(sel.size, "incidente", "incidentes")} en la lista nueva «${name}».` : "Escribe el nombre de la lista nueva.")
      : `${plural(sel.size, "incidente", "incidentes")} a «${A.lists().find(l => l.id === target).nombre}».`;
  }

  dAdd.addEventListener("click", e => {
    if (e.target === dAdd || e.target.closest("[data-close]")) { dAdd.close(); return; }
    const item = e.target.closest(".assoc-item");
    if (!item) return;
    const id = item.dataset.id;
    sel.has(id) ? sel.delete(id) : sel.add(id);
    renderAdd();
  });
  dAdd.addEventListener("change", renderAdd);
  $("lista-name").addEventListener("focus", () => { dAdd.querySelector('input[value="__new"]').checked = true; renderAdd(); });
  $("lista-name").addEventListener("input", renderAdd);
  $("lista-q").addEventListener("input", renderAdd);

  $("lista-save").addEventListener("click", () => {
    const target = chosenList();
    const ids = items.map(x => x.inc.id).filter(id => sel.has(id));
    const { list, added } = A.addToList(target === "__new" ? { nombre: $("lista-name").value.trim(), creada: clock() } : { listId: target }, ids);
    dAdd.close();
    toast({
      html: added.length ? `${plural(added.length, "incidente agregado", "incidentes agregados")} a <b>«${esc(list.nombre)}»</b>` : `Ya estaban en <b>«${esc(list.nombre)}»</b>`,
      sub: "Lista de Saimon Vision · no se envía a CAD",
      action: { label: "Ver lista", view: list.id }
    });
    renderTable(added);
    computeRelated();
    if (dView.open) renderView();
  });

  /* ============================================================
     PANEL · VER LISTA (quitar incidentes)
     ============================================================ */
  const dView = $("ver-lista");
  let viewId = null;

  function openView(listId) {
    viewId = listId;
    renderView();
    dView.showModal();
  }

  function renderView() {
    const list = A.lists().find(l => l.id === viewId);
    if (!list) return;
    const incs = list.ids.map(A.byId).filter(Boolean).sort((a, b) => new Date(a.ts) - new Date(b.ts));
    $("ver-name").textContent = list.nombre;
    $("ver-meta").textContent = `${plural(incs.length, "incidente", "incidentes")} · creada ${when(list.creada)}`;
    $("ver-count").textContent = incs.length;
    $("ver-inc").innerHTML = incs.length ? incs.map(inc => `
      <li class="linked">
        <img src="${inc.thumb}" alt="">
        <span class="assoc-item__main">
          <span class="assoc-item__folio">${inc.folio || "Sin folio CAD"}<span class="assoc-item__time">${when(inc.ts)}</span></span>
          <span class="assoc-item__type">${inc.tipo}</span>
          <span class="assoc-item__dir">${inc.camara}</span>
        </span>
        <button class="btn btn--danger btn--sm" type="button" data-remove="${inc.id}">${icon("i-x")}Quitar de la lista</button>
      </li>`).join("")
      : `<li class="assoc-empty">${icon("i-list")}<p>La lista no tiene incidentes</p></li>`;
  }

  dView.addEventListener("click", e => {
    if (e.target === dView || e.target.closest("[data-close]")) { dView.close(); return; }
    const rm = e.target.closest("[data-remove]");
    if (!rm) return;
    const id = rm.dataset.remove;
    const inc = A.byId(id);
    const list = A.removeFromList(viewId, id);
    renderView();
    renderTable([id]);
    computeRelated();
    toast({ html: `<b>${inc.folio || "Incidente sin folio"}</b> se quitó de «${esc(list.nombre)}»`, sub: "Solo cambia la lista en Saimon Vision", kind: "list" });
  });

  $("ver-add").addEventListener("click", () => {
    const list = A.lists().find(l => l.id === viewId);
    /* Relacionados de todos los incidentes de la lista que aún no están en ella */
    const seen = new Map();
    list.ids.forEach(id => A.relatedTo(id, windowMin).forEach(r => {
      if (list.ids.includes(r.inc.id)) return;
      const prev = seen.get(r.inc.id);
      if (!prev || ({ alta: 0, media: 1, baja: 2 }[r.prio.level] < { alta: 0, media: 1, baja: 2 }[prev.prio.level])) seen.set(r.inc.id, r);
    }));
    dView.close();
    openAdd([...seen.values()].map(r => ({ ...r, checked: false })), {
      why: seen.size
        ? `Relacionados con los incidentes de la lista: mismo tipo en ±${windowMin} min.`
        : `No hay más incidentes relacionados en ±${windowMin} min. Puedes ampliar la ventana en el aviso.`,
      target: viewId
    });
  });

  /* ============================================================
     AVISOS
     ============================================================ */
  function toast({ html, sub, kind = "list", action }) {
    const t = document.createElement("div");
    t.className = `toast toast--${kind}`;
    t.innerHTML = `<span class="toast__icon">${icon("i-list")}</span>
      <div><p>${html}</p><p class="toast__sub">${sub}</p></div>
      ${action ? `<button class="btn btn--ghost btn--sm" type="button" data-view="${action.view}">${action.label}</button>` : ""}`;
    t.addEventListener("click", e => { const v = e.target.closest("[data-view]"); if (v) { t.remove(); openView(v.dataset.view); } });
    $("toasts").appendChild(t);
    setTimeout(() => t.classList.add("is-out"), 5200);
    setTimeout(() => t.remove(), 5600);
  }

  /* Otra pestaña de Vision abierta: mantiene la tabla al día */
  A.subscribe(ev => { if (ev.remote) { renderTable(); computeRelated(); } });

  renderTable();
  computeRelated(`Calculado al entrar a CAD · ${hms(START)}`);
})();
