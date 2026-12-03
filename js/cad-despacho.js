/* ============================================================
   CAD SAIMON · DESPACHO — reflejo de asociaciones
   ------------------------------------------------------------
   Pinta las tarjetas de incidentes del despacho agrupadas por
   asociación: cada principal va seguido de sus asociados.
   Escucha el store compartido (js/asociaciones.js): cuando Vision
   guarda una asociación, la tarjeta se reagrupa, parpadea y queda
   registrada en la bitácora.

   SOLO LECTURA: asociar y desasociar se hace en Saimon Vision.
   Aquí únicamente se visualiza el resultado.
   ============================================================ */
(function () {
  const A = window.Asociaciones;
  const $ = id => document.getElementById(id);
  const icon = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;

  const ESTADO = {
    creado: ["status--warning", "Por despachar"],
    despachado: ["status--info", "Despachado"],
    cerrado: ["status--muted", "Cerrado"]
  };
  const time = ts => new Date(ts).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false });

  /* ---------- Tarjeta ---------- */
  function card(inc, flash) {
    const kids = A.childrenOf(inc.folio);
    const parent = A.parentOf(inc.folio);
    const [cls, label] = ESTADO[inc.estado] || ESTADO.creado;
    const role = kids.length ? "inc-card--group" : parent ? "inc-card--child" : "";

    let assoc = "";
    if (kids.length) {
      assoc = `<div class="inc-card__assoc inc-card__assoc--group">
          <span class="status status--purple">${icon("i-link")}Principal · ${kids.length} asociado${kids.length > 1 ? "s" : ""}</span>
          <span class="inc-card__chips">${kids.map(k => `<a href="#${k}" class="folio-chip">${k}</a>`).join("")}</span>
        </div>`;
    } else if (parent) {
      assoc = `<div class="inc-card__assoc">
          <span class="inc-card__parent">${icon("i-link")}Asociado a <a href="#${parent}">${parent}</a></span>
        </div>`;
    }

    return `
      <article class="inc-card inc-card--${inc.prioridad} ${role} ${flash.includes(inc.folio) ? "is-flash" : ""}" id="${inc.folio}" tabindex="-1">
        <header class="inc-card__head">
          <h3 class="inc-card__type">${inc.tipo}</h3>
          <p class="inc-card__folio">${inc.folio}</p>
        </header>
        <p class="inc-card__line">${icon("i-phone")}No. llamante <b>00-0000-00</b></p>
        <p class="inc-card__line">${icon("i-pin")}<span>${inc.dir}</span></p>
        ${assoc}
        <footer class="inc-card__foot">
          <span class="status ${cls}">${label}</span>
          <span class="inc-card__origin">${icon("i-eye")}Saimon Vision</span>
          <time>${time(inc.ts)}</time>
        </footer>
      </article>`;
  }

  /* ---------- Tablero: principal seguido de sus asociados ---------- */
  function render(flash = []) {
    const q = $("board-q").value.trim().toLowerCase();
    const match = i => !q || [i.folio, i.tipo, i.dir].join(" ").toLowerCase().includes(q);
    const list = A.incidents.filter(i => i.folio);
    const html = [];
    list.filter(i => !A.parentOf(i.folio)).forEach(p => {
      const kids = A.childrenOf(p.folio).map(A.byFolio);
      const group = [p, ...kids];
      if (!group.some(match)) return;
      html.push(kids.length
        ? `<div class="inc-group" role="group" aria-label="Grupo ${p.folio}">${group.map(i => card(i, flash)).join("")}</div>`
        : card(p, flash));
    });
    $("board").innerHTML = html.join("") || `<p class="board__empty">Sin incidentes para la búsqueda</p>`;
    renderLog();
    focusHash();
  }

  /* ---------- Bitácora ---------- */
  function renderLog() {
    const log = A.log();
    $("log").innerHTML = log.length ? log.map(e => `
      <li class="log__item log__item--${e.accion === "asoció" ? "add" : "remove"}">
        <time>${time(e.at)}</time>
        <p><b>${e.origen}</b> ${e.accion} ${e.folios.map(f => `<a href="#${f}">${f}</a>`).join(", ")} ${e.accion === "asoció" ? "a" : "de"} <a href="#${e.principal}">${e.principal}</a></p>
        <p class="log__who">${e.usuario}</p>
      </li>`).join("")
      : `<li class="log__empty">Aún no hay asociaciones. Asocia folios desde Saimon Vision → CAD.</li>`;
  }

  /* ---------- Resalta el folio del enlace (#SGRT…) ---------- */
  function focusHash() {
    const el = location.hash && document.getElementById(location.hash.slice(1));
    if (!el) return;
    document.querySelectorAll(".inc-card.is-target").forEach(c => c.classList.remove("is-target"));
    el.classList.add("is-target");
    el.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  window.addEventListener("hashchange", focusHash);

  /* Solo filtro de vista: el despacho no edita asociaciones desde aquí */
  $("board-q").addEventListener("input", () => render());

  /* ---------- Avisos ---------- */
  function toast(html, sub) {
    const t = document.createElement("div");
    t.className = "toast";
    t.innerHTML = `<span class="toast__icon">${icon("i-link")}</span><div><p>${html}</p><p class="toast__sub">${sub}</p></div>`;
    $("toasts").appendChild(t);
    setTimeout(() => t.classList.add("is-out"), 5200);
    setTimeout(() => t.remove(), 5600);
  }

  A.subscribe(ev => {
    const changed = ev.reset ? [] : [ev.principal, ...ev.added, ...ev.removed];
    render(changed);
    if (ev.remote && !ev.reset) {
      const parts = [
        ev.added.length ? `asoció ${ev.added.join(", ")}` : "",
        ev.removed.length ? `desasoció ${ev.removed.join(", ")}` : ""
      ].filter(Boolean).join(" y ");
      toast(`<b>${ev.origen}</b> ${parts}`, `Folio principal ${ev.principal}`);
    }
  });

  render();
})();
