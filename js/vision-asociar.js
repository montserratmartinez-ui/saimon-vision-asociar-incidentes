/* ============================================================
   SAIMON VISION · ASOCIAR INCIDENTES (vista CAD)
   ------------------------------------------------------------
   1. Pinta la tabla "Incidentes enviados al CAD" con su columna
      de asociación (principal / asociado / libre).
   2. Abre el modal Asociar incidentes: similares ↔ asociados,
      selección + flechas o doble clic, como en CAD Saimon.
   3. Guardar escribe en el store compartido (js/asociaciones.js),
      que avisa al despacho CAD abierto en otra pestaña.
   El despacho solo visualiza: no hay cambios que lleguen desde CAD.
   ============================================================ */
(function () {
  const A = window.Asociaciones;
  if (!A) return;

  const $ = id => document.getElementById(id);
  const ORIGEN = "Saimon Vision";
  const USUARIO = "VC · operador Vision";

  /* Dos pieles comparten esta lógica:
     - vision-nexus.html  → propuesta con look & feel Nexus
     - vision-actual.html → UI actual de Vision (<html data-ui="vision-actual">):
       columnas, textos y formato de fecha tal como hoy en producción. */
  const ACTUAL = document.documentElement.dataset.ui === "vision-actual";

  /* ---------- Formato ---------- */
  const shortFolio = f => f ? f.replace(/^SGRT26000/, "…") : "—";
  function when(ts) {
    const d = new Date(ts);
    const hhmm = d.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
    const dd = String(d.getDate()).padStart(2, "0"), mm = String(d.getMonth() + 1).padStart(2, "0");
    if (d.getDate() === 2 && d.getMonth() === 11) return hhmm;
    return ACTUAL ? `${dd}/${mm}/${d.getFullYear()} ${hhmm}` : `${dd}/${mm} ${hhmm}`;
  }
  const ESTADO = ACTUAL ? {
    creado: ["status--success", "creado en CAD"],
    despachado: ["status--info", "despachado"],
    fallido: ["status--danger", "fallido"],
    cerrado: ["status--muted", "cerrado"]
  } : {
    creado: ["status--success", "Creado en CAD"],
    despachado: ["status--info", "Despachado"],
    fallido: ["status--danger", "Fallido"],
    cerrado: ["status--muted", "Cerrado"]
  };
  const icon = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;

  /* ============================================================
     TABLA
     ============================================================ */
  const rows = $("cad-rows");

  function assocCell(inc) {
    if (!inc.folio) return `<span class="table__sub">—</span>`;
    const kids = A.childrenOf(inc.folio);
    const parent = A.parentOf(inc.folio);
    if (kids.length) {
      return `<span class="status status--purple">${icon("i-link")}Principal · ${kids.length}</span>
              <p class="table__sub">${kids.map(shortFolio).join(", ")}</p>`;
    }
    if (parent) {
      return `<span class="status status--info">${icon("i-link")}Asociado</span>
              <p class="table__sub">a ${parent}</p>`;
    }
    return `<span class="table__sub">Sin asociar</span>`;
  }

  function renderTable(flash = []) {
    rows.innerHTML = A.incidents.map(inc => {
      const [cls, label] = ESTADO[inc.estado];
      const parent = inc.folio && A.parentOf(inc.folio);
      const locked = !inc.folio ? "Sin folio CAD no se puede asociar" : inc.estado === "cerrado" ? "Incidente cerrado en CAD" : "";
      const action = locked
        ? `<button class="btn btn--ghost btn--sm" type="button" disabled title="${locked}">${icon("i-link")}Asociar</button>`
        : parent
          ? `<button class="btn btn--ghost btn--sm" type="button" data-open="${parent}">${icon("i-link")}Ver principal</button>`
          : `<button class="btn btn--ghost btn--sm" type="button" data-open="${inc.folio}">${icon("i-link")}Asociar</button>`;
      return `
        <tr class="${parent ? "is-child" : ""} ${flash.includes(inc.folio) ? "is-flash" : ""}" data-folio="${inc.folio || ""}">
          <td><img class="table__thumb" src="${inc.thumb}" alt=""></td>
          <td>${inc.folio
            ? `<p class="table__folio">${inc.folio}</p><p class="table__sub">${ACTUAL ? `emergencia ${inc.emergencia}` : inc.desc}</p>`
            : `<p class="table__error">${ACTUAL ? "el CAD no respondió a tiempo" : inc.desc}</p>`}</td>
          ${ACTUAL
            ? `<td class="table__coords">${inc.lat.toFixed(6)}<br>${inc.lng.toFixed(6)}</td>
               <td><p class="table__date">${when(inc.ts)}</p><p class="table__cam">${inc.camara}</p></td>`
            : `<td>${inc.lat.toFixed(4)}<br><span class="table__sub">${inc.lng.toFixed(4).replace("-", "−")}</span></td>
               <td>${when(inc.ts)}<p class="table__sub">${inc.camara}</p></td>`}
          <td><span class="status ${cls}">${label}</span></td>
          ${ACTUAL
            ? `<td><p class="table__type">${inc.tipo}</p><p class="table__cam">${inc.folio ? inc.desc : "sin descripción"}</p></td>
               <td class="table__by">svision</td>`
            : `<td>${inc.tipo}<p class="table__sub">Saimon Vision</p></td>`}
          <td>${assocCell(inc)}</td>
          <td class="table__actions">${action}</td>
        </tr>`;
    }).join("");
    $("cad-count").textContent = `${A.incidents.length} de ${A.incidents.length}${ACTUAL ? " incidentes" : ""}`;
    renderBanner();
  }

  rows.addEventListener("click", e => {
    const btn = e.target.closest("[data-open]");
    if (btn) openModal(btn.dataset.open);
  });

  /* — Aviso de duplicados — */
  /* Folios involucrados en algún par de duplicados, del más antiguo al más reciente */
  function dupFolios() {
    const set = new Set(A.duplicates().flat());
    return [...set].map(A.byFolio).sort((x, y) => new Date(x.ts) - new Date(y.ts)).map(i => i.folio);
  }
  function renderBanner() {
    const folios = dupFolios();
    $("dup-banner").hidden = !folios.length;
    $("dup-count").textContent = `${folios.length} incidentes parecen el mismo evento`;
  }
  $("dup-review").addEventListener("click", () => {
    const folios = dupFolios();
    if (!folios.length) return;
    /* Principal sugerido: el que ya tiene asociados; si no, el ya despachado
       (tiene unidades en camino); si no, el más antiguo. */
    const head = folios.find(f => A.childrenOf(f).length)
      || folios.find(f => A.byFolio(f).estado === "despachado")
      || folios[0];
    openModal(head, folios.filter(f => f !== head));
  });

  /* ============================================================
     MODAL
     ============================================================ */
  const dialog = $("assoc");
  const listSim = $("assoc-sim");
  const listOn = $("assoc-on");
  let principal = null;   // folio principal abierto
  let original = [];      // asociados al abrir
  let draft = [];         // asociados en edición
  let selSim = new Set(); // selección en columna izquierda
  let selOn = new Set();  // selección en columna derecha
  let filter = "sugeridos";

  function openModal(folio, preselect = []) {
    const inc = A.byFolio(folio);
    principal = folio;
    original = A.childrenOf(folio);
    draft = [...original];
    selSim = new Set(preselect);
    selOn = new Set();
    filter = "sugeridos";
    $("assoc-q").value = "";
    $("assoc-filter").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.filter === filter)));

    $("assoc-folio").textContent = inc.folio;
    $("assoc-type").textContent = inc.tipo;
    $("assoc-dir").textContent = inc.dir;
    $("assoc-coords").textContent = `${inc.lat}, ${String(inc.lng).replace("-", "−")}`;
    $("assoc-cam").textContent = inc.camara;

    renderModal();
    dialog.showModal();
  }

  function itemHTML(c, side) {
    const { inc, why, blocked } = c;
    const selected = side === "sim" ? selSim.has(inc.folio) : selOn.has(inc.folio);
    const tags = why.list.map(r => `<span class="tag ${r.strong ? "tag--strong" : ""}">${r.label}</span>`).join("");
    return `
      <li>
        <button class="assoc-item" type="button" data-folio="${inc.folio || ""}" data-side="${side}"
                aria-pressed="${selected}" ${blocked && side === "sim" ? `disabled aria-describedby="b-${inc.folio || "nf"}"` : ""}>
          <img src="${inc.thumb}" alt="">
          <span class="assoc-item__main">
            <span class="assoc-item__folio">${inc.folio || "Sin folio"}<span class="assoc-item__time">${when(inc.ts)}</span></span>
            <span class="assoc-item__type">${inc.tipo}</span>
            <span class="assoc-item__dir">${inc.dir}</span>
            <span class="assoc-item__tags">${blocked && side === "sim" ? `<span class="tag tag--block" id="b-${inc.folio || "nf"}">${blocked}</span>` : tags}</span>
          </span>
          <span class="assoc-item__check" aria-hidden="true">${icon("i-check")}</span>
        </button>
      </li>`;
  }

  function renderModal() {
    const q = $("assoc-q").value.trim().toLowerCase();
    const all = A.candidates(principal);

    /* Izquierda: no asociados en borrador; "sugeridos" = similitud alta */
    const left = all
      .filter(c => !draft.includes(c.inc.folio))
      .filter(c => filter === "todos" || c.why.score >= 4)
      .filter(c => !q || [c.inc.folio, c.inc.tipo, c.inc.dir, c.inc.camara].join(" ").toLowerCase().includes(q));
    const right = all.filter(c => draft.includes(c.inc.folio));

    listSim.innerHTML = left.length ? left.map(c => itemHTML(c, "sim")).join("")
      : `<li class="assoc-empty">${icon("i-search")}<p>${q ? "Sin coincidencias para la búsqueda" : "Vision no encontró incidentes similares"}</p>${filter === "sugeridos" ? `<button class="btn btn--ghost btn--sm" type="button" data-show-all>Ver todos los incidentes</button>` : ""}</li>`;
    listOn.innerHTML = right.length ? right.map(c => itemHTML(c, "on")).join("")
      : `<li class="assoc-empty">${icon("i-link")}<p>Sin incidentes asociados</p></li>`;

    $("assoc-sim-count").textContent = left.length;
    $("assoc-on-count").textContent = right.length;

    /* Limpia selecciones que ya no se ven */
    selSim = new Set([...selSim].filter(f => left.some(c => c.inc.folio === f && !c.blocked)));
    selOn = new Set([...selOn].filter(f => draft.includes(f)));
    $("assoc-add").disabled = !selSim.size;
    $("assoc-remove").disabled = !selOn.size;

    /* Resumen de cambios antes de guardar */
    const add = draft.filter(f => !original.includes(f)).length;
    const rem = original.filter(f => !draft.includes(f)).length;
    const parts = [];
    if (add) parts.push(`${add} por asociar`);
    if (rem) parts.push(`${rem} por desasociar`);
    $("assoc-diff").textContent = parts.length
      ? `${parts.join(" · ")}. Al guardar se refleja en despacho de CAD Saimon.`
      : "Selecciona un incidente y usa las flechas, o haz doble clic.";
    $("assoc-save").disabled = !parts.length;
  }

  function moveRight(folios) { draft = [...new Set([...draft, ...folios])]; selSim.clear(); renderModal(); }
  function moveLeft(folios) { draft = draft.filter(f => !folios.includes(f)); selOn.clear(); renderModal(); }

  /* Selección (clic) y movimiento directo (doble clic) */
  dialog.addEventListener("click", e => {
    if (e.target === dialog || e.target.closest("[data-close]")) { dialog.close(); return; }
    if (e.target.closest("[data-show-all]")) { setFilter("todos"); return; }
    const item = e.target.closest(".assoc-item");
    if (!item || item.disabled) return;
    const set = item.dataset.side === "sim" ? selSim : selOn;
    const f = item.dataset.folio;
    set.has(f) ? set.delete(f) : set.add(f);
    renderModal();
  });
  dialog.addEventListener("dblclick", e => {
    const item = e.target.closest(".assoc-item");
    if (!item || item.disabled) return;
    item.dataset.side === "sim" ? moveRight([item.dataset.folio]) : moveLeft([item.dataset.folio]);
  });
  $("assoc-add").addEventListener("click", () => moveRight([...selSim]));
  $("assoc-remove").addEventListener("click", () => moveLeft([...selOn]));
  $("assoc-q").addEventListener("input", renderModal);

  function setFilter(v) {
    filter = v;
    $("assoc-filter").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.filter === v)));
    renderModal();
  }
  $("assoc-filter").addEventListener("click", e => {
    const b = e.target.closest("[data-filter]");
    if (b) setFilter(b.dataset.filter);
  });

  /* — Guardar: simula el viaje a CAD y confirma — */
  $("assoc-save").addEventListener("click", () => {
    const btn = $("assoc-save");
    btn.disabled = true;
    btn.classList.add("is-busy");
    btn.lastChild.textContent = "Sincronizando con CAD…";
    setSync("busy");
    setTimeout(() => {
      const { added, removed } = A.save(principal, draft, { origen: ORIGEN, usuario: USUARIO });
      btn.classList.remove("is-busy");
      btn.lastChild.textContent = "Guardar y sincronizar";
      dialog.close();
      setSync("ok");
      const msg = [
        added.length ? `${added.length} asociado${added.length > 1 ? "s" : ""}` : "",
        removed.length ? `${removed.length} desasociado${removed.length > 1 ? "s" : ""}` : ""
      ].filter(Boolean).join(" · ");
      toast(`<b>${principal}</b> · ${msg}`, "Reflejado en despacho de CAD Saimon", principal);
    }, 900);
  });

  /* ============================================================
     SINCRONÍA Y AVISOS
     ============================================================ */
  const sync = $("cad-sync");
  function setSync(state) {
    sync.classList.toggle("is-busy", state === "busy");
    sync.lastChild.textContent = state === "busy" ? "Enviando a despacho CAD…" : "Sincronizado con despacho CAD";
  }

  function toast(html, sub, folio) {
    const t = document.createElement("div");
    t.className = "toast";
    t.innerHTML = `<span class="toast__icon">${icon("i-check")}</span>
      <div><p>${html}</p><p class="toast__sub">${sub}</p></div>
      ${folio ? `<a class="btn btn--ghost btn--sm" href="cad-despacho.html#${folio}" target="cad-despacho">Ver en CAD</a>` : ""}`;
    $("toasts").appendChild(t);
    setTimeout(() => t.classList.add("is-out"), 5200);
    setTimeout(() => t.remove(), 5600);
  }

  /* Vision es el único lugar donde se edita; si hay otra pestaña de Vision
     abierta, la tabla se mantiene al día. */
  A.subscribe(ev => {
    const changed = ev.reset ? [] : [ev.principal, ...(ev.added || []), ...(ev.removed || [])];
    renderTable(changed);
    if (dialog.open && ev.remote) { original = A.childrenOf(principal); draft = [...original]; renderModal(); }
  });

  renderTable();
})();
