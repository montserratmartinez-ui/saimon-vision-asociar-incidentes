/* ============================================================
   ASOCIACIÓN DE INCIDENTES · store compartido Vision ↔ CAD
   ------------------------------------------------------------
   Lo usan vision-nexus.html (único lugar donde se asocia y
   desasocia) y cad-despacho.html (solo lectura: visualiza).
   Ambos leen el mismo estado:

     links  { folioAsociado: folioPrincipal }
     log    [ { at, origen, usuario, accion, principal, folios } ]

   Persistencia en localStorage. El evento "storage" del navegador
   avisa a las OTRAS pestañas abiertas, así que un cambio en Vision
   aparece en el despacho sin recargar.

   Reglas de negocio de la maqueta:
   - Un folio solo puede estar asociado a un principal.
   - Un folio que ya es principal (tiene asociados) no puede
     asociarse a otro: primero hay que desasociar sus folios.
   - Un incidente sin folio CAD (envío fallido) no se asocia.

   Todo es placeholder: folios, direcciones y horas son ilustrativos.
   ============================================================ */
(function () {
  const KEY = "saimon.asociaciones.v1";

  /* — Incidentes enviados al CAD (mismos folios que la grabación) — */
  const INCIDENTS = [
    { folio: "SGRT2600008320", emergencia: "01a239b4-945b-70b8-a2c1", tipo: "Vehículo a exceso de velocidad", desc: "Infracción vial", camara: "Calz. Revolución y 28 de Enero · 4007", dir: "Av. Revolución, San Juan de Dios II, Guadalajara", lat: 20.668786, lng: -103.342179, ts: "2026-12-02T20:21:04", thumb: "assets/cam-0412.png", estado: "creado", prioridad: "media" },
    { folio: "SGRT2600008319", emergencia: "01a239b2-82d5-7737-b0e4", tipo: "Vehículo a exceso de velocidad", desc: "Se detecta infracción vial", camara: "Calz. Revolución y 28 de Enero · 4007", dir: "Av. Revolución, San Juan de Dios II, Guadalajara", lat: 20.668786, lng: -103.342179, ts: "2026-12-02T20:18:48", thumb: "assets/cam-0412.png", estado: "despachado", prioridad: "media" },
    { folio: "SGRT2600008318", emergencia: "01a2399f-1c7a-74d2-9e10", tipo: "Vehículo a exceso de velocidad", desc: "Auto rojo a alta velocidad", camara: "Francisco I. Madero y Antonio Molina · 2002", dir: "Francisco I. Madero, Centro, Guadalajara", lat: 20.670112, lng: -103.343020, ts: "2026-12-02T20:12:30", thumb: "assets/cam-0501.jpg", estado: "creado", prioridad: "media" },
    { folio: "SGRT2600008307", emergencia: "01a23757-e9e5-76d1-8f3a", tipo: "Vehículo sospechoso", desc: "Se reporta por analítica", camara: "Av. Alemania y Noruega · 4208", dir: "Av. Alemania, Moderna, Guadalajara", lat: 20.661980, lng: -103.355584, ts: "2026-12-02T09:20:36", thumb: "assets/cam-0603.jpg", estado: "despachado", prioridad: "alta" },
    { folio: "SGRT2600008284", emergencia: "01a22e6b-e464-739c-a7d2", tipo: "Robo de autopartes o accesorios", desc: "Incidente de prueba", camara: "Los Ángeles y 28 de Enero · 4003", dir: "Calle Los Ángeles, San Juan de Dios, Guadalajara", lat: 20.663172, lng: -103.344920, ts: "2026-11-30T15:45:51", thumb: "assets/cam-0522.jpg", estado: "creado", prioridad: "alta" },
    { folio: null, emergencia: null, tipo: "Sin clasificar", desc: "El CAD no respondió a tiempo", camara: "Riva Palacio y Valentín Gómez Farías · 2008", dir: "Riva Palacio, Centro, Guadalajara", lat: 20.672163, lng: -103.333238, ts: "2026-11-17T18:13:37", thumb: "assets/monitor-streetview.jpg", estado: "fallido", prioridad: "baja" },
    { folio: "SGRT2600008101", emergencia: "01a1d5ec-7fa2-7076-c3b9", tipo: "Persona sospechosa", desc: "Merodeo frente a tienda", camara: "Tienda 24 h · Zapopan", dir: "Av. Patria, Zapopan", lat: 20.678210, lng: -103.401150, ts: "2026-11-13T11:20:07", thumb: "assets/cam-lpr-08.jpg", estado: "cerrado", prioridad: "baja" },
    { folio: "SGRT2600008100", emergencia: "01a1d5e1-0b44-7a10-9d27", tipo: "Cruce indebido", desc: "Cruce fuera de paso peatonal", camara: "Libertad y Colón · 1949", dir: "Libertad y Colón, Americana, Guadalajara", lat: 20.671100, lng: -103.348000, ts: "2026-11-13T11:17:38", thumb: "assets/arco-02.png", estado: "creado", prioridad: "baja" }
  ];

  /* ---------- Persistencia ---------- */
  function blank() { return { links: {}, log: [] }; }
  let memory = blank(); // respaldo si localStorage no está disponible

  function read() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : blank();
    } catch (e) { return memory; }
  }
  function write(state) {
    memory = state;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* sin almacenamiento: solo memoria */ }
  }

  /* Reinicio de la demo: abrir la página con ?reset deja todo sin asociar
     y limpia la URL para que un recargado normal no vuelva a borrar. */
  if (new URLSearchParams(location.search).has("reset")) {
    try { localStorage.removeItem(KEY); } catch (e) { /* nada que borrar */ }
    history.replaceState(null, "", location.pathname + location.hash);
  }

  /* ---------- Consultas ---------- */
  const byFolio = folio => INCIDENTS.find(i => i.folio === folio);
  const parentOf = folio => read().links[folio] || null;
  const childrenOf = folio => Object.entries(read().links).filter(([, p]) => p === folio).map(([c]) => c);

  /* Distancia en metros (haversine) */
  function meters(a, b) {
    const R = 6371000, rad = d => d * Math.PI / 180;
    const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return Math.round(2 * R * Math.asin(Math.sqrt(h)));
  }
  const minutes = (a, b) => Math.round((new Date(b.ts) - new Date(a.ts)) / 60000);

  /* Por qué Vision considera similar un incidente: tipo, distancia y tiempo */
  function reasons(base, other) {
    const d = meters(base, other), m = Math.abs(minutes(base, other));
    const out = [];
    if (other.tipo === base.tipo) out.push({ label: "Mismo tipo", strong: true });
    if (other.camara === base.camara) out.push({ label: "Misma cámara", strong: true });
    out.push({ label: d < 1000 ? `a ${d} m` : `a ${(d / 1000).toFixed(1)} km`, strong: d <= 500 });
    out.push({ label: m < 60 ? `${m} min de diferencia` : m < 1440 ? `${Math.round(m / 60)} h de diferencia` : `${Math.round(m / 1440)} d de diferencia`, strong: m <= 60 });
    const score = (other.tipo === base.tipo ? 3 : 0) + (other.camara === base.camara ? 2 : 0) + (d <= 500 ? 2 : d <= 2000 ? 1 : 0) + (m <= 60 ? 2 : m <= 1440 ? 1 : 0);
    return { list: out, score, d, m };
  }

  /* Por qué un folio NO se puede asociar a `principal` (null = sí se puede) */
  function blocker(principal, inc) {
    if (!inc.folio) return "Sin folio CAD";
    if (inc.estado === "cerrado") return "Incidente cerrado";
    const p = parentOf(inc.folio);
    if (p && p !== principal) return `Asociado a ${p}`;
    const kids = childrenOf(inc.folio);
    if (kids.length) return `Es principal de ${kids.length}`;
    return null;
  }

  /* Candidatos para el modal: todo menos el propio principal, ordenado por similitud */
  function candidates(principal) {
    const base = byFolio(principal);
    return INCIDENTS
      .filter(i => i.folio !== principal)
      .map(i => ({ inc: i, why: reasons(base, i), blocked: blocker(principal, i) }))
      .sort((a, b) => b.why.score - a.why.score);
  }

  /* Posibles duplicados sin asociar: mismo tipo, ≤ 500 m y ≤ 60 min */
  function duplicates() {
    const out = [];
    const free = INCIDENTS.filter(i => i.folio && i.estado !== "cerrado" && !parentOf(i.folio));
    free.forEach((a, ix) => free.slice(ix + 1).forEach(b => {
      if (a.tipo === b.tipo && meters(a, b) <= 500 && Math.abs(minutes(a, b)) <= 60) out.push([a.folio, b.folio]);
    }));
    return out.filter(([a, b]) => !(childrenOf(a).includes(b) || childrenOf(b).includes(a)));
  }

  /* ---------- Escritura ---------- */
  /* Deja a `principal` exactamente con `folios` como asociados. Devuelve el diff. */
  function save(principal, folios, { origen, usuario }) {
    const state = read();
    const before = Object.entries(state.links).filter(([, p]) => p === principal).map(([c]) => c);
    const added = folios.filter(f => !before.includes(f));
    const removed = before.filter(f => !folios.includes(f));
    if (!added.length && !removed.length) return { added, removed };

    removed.forEach(f => delete state.links[f]);
    added.forEach(f => { state.links[f] = principal; });

    const at = new Date().toISOString();
    if (added.length) state.log.unshift({ at, origen, usuario, accion: "asoció", principal, folios: added });
    if (removed.length) state.log.unshift({ at, origen, usuario, accion: "desasoció", principal, folios: removed });
    state.log = state.log.slice(0, 40);
    state.last = { at, origen, principal, added, removed };

    write(state);
    emit({ remote: false, ...state.last });
    return { added, removed };
  }

  function reset() { write(blank()); emit({ remote: false, reset: true }); }

  /* ---------- Suscripción (local y otras pestañas) ---------- */
  const subs = [];
  function emit(detail) { subs.forEach(fn => fn(detail)); }
  window.addEventListener("storage", e => {
    if (e.key !== KEY) return;
    const s = read();
    emit({ remote: true, ...(s.last || { reset: true }) });
  });

  window.Asociaciones = {
    incidents: INCIDENTS,
    byFolio, parentOf, childrenOf, candidates, blocker, duplicates,
    log: () => read().log,
    save, reset,
    subscribe: fn => subs.push(fn)
  };
})();
