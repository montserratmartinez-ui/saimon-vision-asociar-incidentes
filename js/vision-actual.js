/* ============================================================
   SAIMON VISION (UI actual) · VISTA CAD · v2
   ------------------------------------------------------------
   Acuerdos del 14 y 15 dic 2026 (ver docs/asociar-incidentes/ticket-jira-v2.md):

   1. ASOCIAR (se refleja en CAD Saimon)
      - Candidatos: solo folios generados desde Vision que cumplen
        las reglas de CAD (A.cadCandidates). Sin filtro "Todos".
      - "Agregar a la asociación" solo agrupa; "Asociar" envía a CAD.
      - Sin desasociar: lo ya asociado queda bloqueado.
      - CAD puede rechazar un folio (A.cadReject): se muestra el motivo.

   2. LISTAS (solo Vision, no tocan CAD)
      - Sugerencia: mismo tipo dentro de una ventana configurable;
        prioridad alta si coincide la cámara (A.relatedGroups).
      - Se calcula al entrar a la pestaña y cada 5 min.
      - Revisar → crear lista nueva o agregar a una existente.
      - También se puede agregar un incidente a mano desde su fila.

   La versión Nexus (vision-nexus.html) sigue usando js/vision-asociar.js.
   ============================================================ */
(function () {
  const A = window.Asociaciones;
  if (!A) return;

  const $ = id => document.getElementById(id);
  const ORIGEN = "Saimon Vision";
  const USUARIO = "VC · operador Vision";
  const CAD_LATENCY = 2500;            // el servicio de CAD tarda ~2–3 s
  const RECALC_MS = 5 * 60 * 1000;     // recálculo de sugerencias si sigues en la pestaña
  const NOW_LABEL = "20:21:41";        // reloj fijo de la maqueta

  /* ---------- Formato ---------- */
  const icon = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
  const shortFolio = f => f ? f.replace(/^SGRT26000/, "…") : "—";
  function when(ts) {
    const d = new Date(ts);
    const hhmm = d.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
    if (d.getDate() === 2 && d.getMonth() === 11) return hhmm;
    const dd = String(d.getDate()).padStart(2, "0"), mm = String(d.getMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}/${d.getFullYear()} ${hhmm}`;
  }
  const ESTADO = {
    creado: ["status--success", "creado en CAD"],
    despachado: ["status--info", "despachado"],
    fallido: ["status--danger", "fallido"],
    cerrado: ["status--muted", "cerrado"]
  };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  /* ============================================================
     TABLA
     ============================================================ */
  const rows = $("cad-rows");

  function assocCell(inc) {
    let out = "";
    if (inc.folio) {
      const kids = A.childrenOf(inc.folio);
      const parent = A.parentOf(inc.folio);
      out = kids.length
        ? `<span class="status status--purple">${icon("i-link")}Principal · ${kids.length}</span>
           <p class="table__sub">${kids.map(shortFolio).join(", ")}</p>`
        : parent
          ? `<span class="status status--info">${icon("i-link")}Asociado</span><p class="table__sub">a ${parent}</p>`
          : `<span class="table__sub">Sin asociar</span>`;
    } else {
      out = `<span class="table__sub">—</span>`;
    }
    const lists = A.listsOf(inc.id);
    if (lists.length) {
      out += lists.map(l => `<p class="table__list" title="Lista de Saimon Vision">${icon("i-list")}<span>${esc(l.nombre)}</span></p>`).join("");
    }
    return out;
  }

  function actionCell(inc) {
    const listBtn = `<button class="btn btn--icon btn--sm" type="button" data-list="${inc.id}" aria-label="Agregar ${inc.folio || "incidente"} a una lista" title="Agregar a lista">${icon("i-list")}</button>`;
    if (!inc.folio) return listBtn; // envío fallido: sin acción de asociar
    if (inc.estado === "cerrado") {
      return `<button class="btn btn--ghost btn--sm" type="button" disabled title="Incidente cerrado en CAD">${icon("i-link")}Asociar</button>${listBtn}`;
    }
    const parent = A.parentOf(inc.folio);
    return parent
      ? `<button class="btn btn--ghost btn--sm" type="button" data-open="${parent}">${icon("i-link")}Ver principal</button>${listBtn}`
      : `<button class="btn btn--ghost btn--sm" type="button" data-open="${inc.folio}">${icon("i-link")}Asociar</button>${listBtn}`;
  }

  function renderTable(flash = []) {
    rows.innerHTML = A.incidents.map(inc => {
      const [cls, label] = ESTADO[inc.estado];
      const parent = inc.folio && A.parentOf(inc.folio);
      return `
        <tr class="${parent ? "is-child" : ""} ${flash.includes(inc.id) ? "is-flash" : ""}" data-id="${inc.id}">
          <td><img class="table__thumb" src="${inc.thumb}" alt=""></td>
          <td>${inc.folio
            ? `<p class="table__folio">${inc.folio}</p><p class="table__sub">emergencia ${inc.emergencia}</p>`
            : `<p class="table__error">el CAD no respondió a tiempo</p>`}</td>
          <td class="table__coords">${inc.lat.toFixed(6)}<br>${inc.lng.toFixed(6)}</td>
          <td><p class="table__date">${when(inc.ts)}</p><p class="table__cam">${inc.camara}</p></td>
          <td><span class="status ${cls}">${label}</span></td>
          <td><p class="table__type">${inc.tipo}</p><p class="table__cam">${inc.folio ? inc.desc : "sin descripción"}</p></td>
          <td class="table__by">svision</td>
          <td>${assocCell(inc)}</td>
          <td class="table__actions">${actionCell(inc)}</td>
        </tr>`;
    }).join("");
    $("cad-count").textContent = `${A.incidents.length} de ${A.incidents.length} incidentes`;
  }

  rows.addEventListener("click", e => {
    const open = e.target.closest("[data-open]");
    if (open) { openAssoc(open.dataset.open); return; }
    const list = e.target.closest("[data-list]");
    if (list) openList([list.dataset.list], { manual: true });
  });

  /* ============================================================
     SUGERENCIA DE RELACIONADOS (aviso sobre la tabla)
     Corte al entrar a la pestaña, como el historial de Detección de
     eventos; se recalcula cada 5 min o al cambiar la ventana.
     ============================================================ */
  let windowMin = 5;
  let groups = [];

  function computeRelated(stamp) {
    groups = A.relatedGroups(windowMin);
    const g = groups[0];
    $("rel-banner").hidden = !g;
    if (!g) return;
    const alta = g.filter(x => x.alta).length;
    const span = g[g.length - 1] && Math.max(...g.map(x => x.offset));
    $("rel-count").textContent = `${g.length} incidentes pueden estar relacionados`;
    $("rel-why").textContent = `${g[0].inc.tipo.toLowerCase()} en ${span || 1} min` +
      (alta ? ` · ${alta} de la misma cámara (prioridad alta)` : " · cámaras distintas") +
      (groups.length > 1 ? ` · y ${plural(groups.length - 1, "grupo más", "grupos más")}` : "");
    if (stamp) $("rel-at").textContent = stamp;
  }

  $("rel-window").addEventListener("change", e => {
    windowMin = Number(e.target.value);
    computeRelated(`Ventana de ${windowMin} min · recalculado ${NOW_LABEL}`);
  });
  $("rel-review").addEventListener("click", () => {
    const g = groups[0];
    if (g) openList(g.map(x => x.inc.id), { group: g });
  });
  setInterval(() => computeRelated(`Recalculado automáticamente · ventana de ${windowMin} min`), RECALC_MS);

  /* ============================================================
     PANEL · ASOCIAR INCIDENTES
     ============================================================ */
  const dAssoc = $("assoc");
  const listSim = $("assoc-sim");
  const listOn = $("assoc-on");
  let principal = null;
  let saved = [];          // ya asociados en CAD (bloqueados)
  let pending = [];        // agregados en este panel, aún no enviados
  let selSim = new Set();

  function openAssoc(folio) {
    const inc = A.byFolio(folio);
    principal = folio;
    saved = A.childrenOf(folio);
    pending = [];
    selSim = new Set();
    $("assoc-q").value = "";
    $("assoc-range").textContent = `${A.cadConfig.association_time_range} h`;
    $("assoc-folio").textContent = inc.folio;
    $("assoc-type").textContent = inc.tipo;
    $("assoc-dir").textContent = inc.dir;
    $("assoc-coords").textContent = `${inc.lat}, ${String(inc.lng).replace("-", "−")}`;
    $("assoc-cam").textContent = inc.camara;
    renderAssoc();
    dAssoc.showModal();
  }

  function candItem(c) {
    const { inc, why } = c;
    return `
      <li>
        <button class="assoc-item" type="button" data-folio="${inc.folio}" aria-pressed="${selSim.has(inc.folio)}">
          <img src="${inc.thumb}" alt="">
          <span class="assoc-item__main">
            <span class="assoc-item__folio">${inc.folio}<span class="assoc-item__time">${when(inc.ts)}</span></span>
            <span class="assoc-item__type">${inc.tipo}</span>
            <span class="assoc-item__dir">${inc.camara}</span>
            <span class="assoc-item__tags">${why.map(r => `<span class="tag ${r.strong ? "tag--strong" : ""}">${r.label}</span>`).join("")}</span>
          </span>
          <span class="assoc-item__check" aria-hidden="true">${icon("i-check")}</span>
        </button>
      </li>`;
  }

  function linkedItem(folio, isSaved) {
    const inc = A.byFolio(folio);
    return `
      <li class="linked ${isSaved ? "linked--saved" : "linked--pending"}">
        <img src="${inc.thumb}" alt="">
        <span class="assoc-item__main">
          <span class="assoc-item__folio">${inc.folio}<span class="assoc-item__time">${when(inc.ts)}</span></span>
          <span class="assoc-item__type">${inc.tipo}</span>
          <span class="assoc-item__tags">${isSaved
            ? `<span class="tag tag--saved">${icon("i-lock")}Asociado en CAD</span>`
            : `<span class="tag tag--pending">Por asociar</span>`}</span>
        </span>
        ${isSaved ? "" : `<button class="icon-btn icon-btn--sm" type="button" data-discard="${folio}" aria-label="Descartar ${folio}" title="Descartar">${icon("i-x")}</button>`}
      </li>`;
  }

  function renderAssoc() {
    const q = $("assoc-q").value.trim().toLowerCase();
    const all = A.cadCandidates(principal).filter(c => !c.linked && !pending.includes(c.inc.folio));
    const left = all.filter(c => !q || [c.inc.folio, c.inc.tipo, c.inc.dir, c.inc.camara].join(" ").toLowerCase().includes(q));

    listSim.innerHTML = left.length ? left.map(candItem).join("")
      : `<li class="assoc-empty">${icon("i-search")}<p>${q ? "Sin coincidencias para la búsqueda" : "No hay folios de Saimon Vision que cumplan las reglas de CAD para este principal"}</p></li>`;
    listOn.innerHTML = saved.length || pending.length
      ? saved.map(f => linkedItem(f, true)).join("") + pending.map(f => linkedItem(f, false)).join("")
      : `<li class="assoc-empty">${icon("i-link")}<p>Sin incidentes asociados</p></li>`;

    $("assoc-sim-count").textContent = left.length;
    $("assoc-on-count").textContent = saved.length + pending.length;

    selSim = new Set([...selSim].filter(f => left.some(c => c.inc.folio === f)));
    $("assoc-add").disabled = !selSim.size;
    $("assoc-diff").textContent = pending.length
      ? `${plural(pending.length, "folio por asociar", "folios por asociar")}. Se enviará a CAD Saimon.`
      : "Selecciona folios y pulsa Agregar a la asociación.";
    $("assoc-save").disabled = !pending.length;
  }

  dAssoc.addEventListener("click", e => {
    if (e.target === dAssoc || e.target.closest("[data-close]")) { dAssoc.close(); return; }
    const discard = e.target.closest("[data-discard]");
    if (discard) { pending = pending.filter(f => f !== discard.dataset.discard); renderAssoc(); return; }
    const item = e.target.closest(".assoc-item");
    if (!item) return;
    const f = item.dataset.folio;
    selSim.has(f) ? selSim.delete(f) : selSim.add(f);
    renderAssoc();
  });
  dAssoc.addEventListener("dblclick", e => {
    const item = e.target.closest(".assoc-item");
    if (!item) return;
    pending = [...pending, item.dataset.folio];
    renderAssoc();
  });
  $("assoc-add").addEventListener("click", () => { pending = [...pending, ...selSim]; selSim.clear(); renderAssoc(); });
  $("assoc-q").addEventListener("input", renderAssoc);

  /* Asociar: envía a CAD, espera su validación y confirma */
  $("assoc-save").addEventListener("click", () => {
    const btn = $("assoc-save");
    const label = btn.querySelector("span");
    btn.disabled = true;
    btn.classList.add("is-busy");
    label.textContent = "Asociando en CAD…";
    setSync("busy");
    setTimeout(() => {
      const rejected = pending.map(f => ({ folio: f, why: A.cadReject(f) })).filter(r => r.why);
      const ok = pending.filter(f => !rejected.some(r => r.folio === f));
      if (ok.length) A.save(principal, [...saved, ...ok], { origen: ORIGEN, usuario: USUARIO });
      btn.classList.remove("is-busy");
      label.textContent = "Asociar";
      dAssoc.close();
      setSync("ok");
      if (ok.length) {
        toast({ html: `<b>${principal}</b> · ${plural(ok.length, "folio asociado", "folios asociados")}`, sub: "Reflejado en despacho de CAD Saimon", folio: principal });
      }
      rejected.forEach(r => toast({ kind: "error", html: `<b>${r.folio}</b> no se asoció`, sub: `CAD rechazó la asociación: ${r.why}` }));
    }, CAD_LATENCY);
  });

  /* ============================================================
     PANEL · AGREGAR A LISTA
     ============================================================ */
  const dList = $("lista");
  let listIds = [];        // incidentes ofrecidos en el panel
  let listSel = new Set(); // marcados para agregar
  let listCtx = {};

  function openList(ids, ctx = {}) {
    listIds = ids;
    listSel = new Set(ids);
    listCtx = ctx;
    /* Nombre sugerido: tipo + hora del primer incidente (o cámara, si es manual) */
    const first = ids.map(A.byId).sort((a, b) => new Date(a.ts) - new Date(b.ts))[0];
    $("lista-name").value = ctx.manual
      ? `${first.tipo} · ${first.camara.split(" · ")[0]}`
      : `${first.tipo} · ${when(first.ts).slice(0, 5)}`;
    $("lista-inc-why").textContent = ctx.group
      ? `Sugeridos por mismo tipo en una ventana de ${windowMin} min. Primero los de la misma cámara.`
      : "Agregado manualmente.";
    renderListOptions();
    renderList();
    dList.showModal();
  }

  function listItem(id) {
    const inc = A.byId(id);
    const g = listCtx.group && listCtx.group.find(x => x.inc.id === id);
    const tags = g
      ? `<span class="tag ${g.alta ? "tag--high" : ""}">${g.alta ? "Prioridad alta · misma cámara" : "Mismo tipo · otra cámara"}</span>
         <span class="tag">${g.offset ? `+${g.offset} min` : "primero"}</span>`
      : "";
    const already = A.listsOf(id).map(l => `<span class="tag tag--list">${icon("i-list")}${esc(l.nombre)}</span>`).join("");
    return `
      <li>
        <button class="assoc-item" type="button" data-id="${id}" aria-pressed="${listSel.has(id)}">
          <img src="${inc.thumb}" alt="">
          <span class="assoc-item__main">
            <span class="assoc-item__folio">${inc.folio || "Sin folio CAD"}<span class="assoc-item__time">${when(inc.ts)}</span></span>
            <span class="assoc-item__type">${inc.tipo}</span>
            <span class="assoc-item__dir">${inc.camara}</span>
            <span class="assoc-item__tags">${tags}${already}</span>
          </span>
          <span class="assoc-item__check" aria-hidden="true">${icon("i-check")}</span>
        </button>
      </li>`;
  }

  function renderListOptions() {
    const lists = A.lists();
    $("lista-options").innerHTML = lists.map((l, ix) => `
      <label class="list-opt">
        <input type="radio" name="lista" value="${l.id}" ${ix === 0 && !listCtx.group ? "checked" : ""}>
        <span class="list-opt__main">
          <span class="list-opt__name">${esc(l.nombre)}</span>
          <span class="list-opt__meta">${plural(l.ids.length, "incidente", "incidentes")}</span>
        </span>
      </label>`).join("");
    /* Desde una sugerencia, lo natural es crear una lista nueva */
    dList.querySelector('input[value="__new"]').checked = !!listCtx.group || !lists.length;
  }

  function chosenList() {
    const r = dList.querySelector('input[name="lista"]:checked');
    return r ? r.value : null;
  }

  function renderList() {
    $("lista-inc").innerHTML = listIds.map(listItem).join("");
    $("lista-inc-count").textContent = listSel.size;
    const target = chosenList();
    const isNew = target === "__new";
    const name = $("lista-name").value.trim();
    dList.querySelector(".list-opt--new").classList.toggle("is-active", isNew);
    const ok = listSel.size && target && (!isNew || name);
    $("lista-save").disabled = !ok;
    $("lista-diff").textContent = !listSel.size ? "Elige al menos un incidente."
      : isNew ? (name ? `${plural(listSel.size, "incidente", "incidentes")} en la lista nueva «${name}».` : "Escribe el nombre de la lista nueva.")
      : `${plural(listSel.size, "incidente", "incidentes")} a «${A.lists().find(l => l.id === target).nombre}».`;
  }

  dList.addEventListener("click", e => {
    if (e.target === dList || e.target.closest("[data-close]")) { dList.close(); return; }
    const item = e.target.closest(".assoc-item");
    if (!item) return;
    const id = item.dataset.id;
    listSel.has(id) ? listSel.delete(id) : listSel.add(id);
    renderList();
  });
  dList.addEventListener("change", renderList);
  $("lista-name").addEventListener("focus", () => { dList.querySelector('input[value="__new"]').checked = true; renderList(); });
  $("lista-name").addEventListener("input", renderList);

  $("lista-save").addEventListener("click", () => {
    const target = chosenList();
    const ids = listIds.filter(id => listSel.has(id));
    const { list, added } = A.addToList(target === "__new" ? { nombre: $("lista-name").value.trim() } : { listId: target }, ids);
    dList.close();
    toast({
      html: added.length ? `${plural(added.length, "incidente agregado", "incidentes agregados")} a <b>«${esc(list.nombre)}»</b>` : `Ya estaban en <b>«${esc(list.nombre)}»</b>`,
      sub: "Lista de Saimon Vision · no modifica CAD",
      kind: "list"
    });
    renderTable(added);
    computeRelated();
  });

  /* ============================================================
     SINCRONÍA Y AVISOS
     ============================================================ */
  const sync = $("cad-sync");
  function setSync(state) {
    sync.classList.toggle("is-busy", state === "busy");
    sync.lastChild.textContent = state === "busy" ? "Enviando a despacho CAD…" : "Sincronizado con despacho CAD";
  }

  function toast({ html, sub, folio, kind }) {
    const t = document.createElement("div");
    t.className = `toast ${kind ? `toast--${kind}` : ""}`;
    const ic = kind === "error" ? "i-warn" : kind === "list" ? "i-list" : "i-check";
    t.innerHTML = `<span class="toast__icon">${icon(ic)}</span>
      <div><p>${html}</p><p class="toast__sub">${sub}</p></div>
      ${folio ? `<a class="btn btn--ghost btn--sm" href="cad-despacho.html#${folio}" target="cad-despacho">Ver en CAD</a>` : ""}`;
    $("toasts").appendChild(t);
    const life = kind === "error" ? 8000 : 5200;
    setTimeout(() => t.classList.add("is-out"), life);
    setTimeout(() => t.remove(), life + 400);
  }

  A.subscribe(ev => {
    const changed = ev.reset ? [] : [ev.principal, ...(ev.added || [])].filter(Boolean);
    renderTable(changed);
  });

  renderTable();
  computeRelated(`Calculado al entrar a CAD · ${NOW_LABEL}`);
})();
