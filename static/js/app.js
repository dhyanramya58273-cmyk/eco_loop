/* EcoLoopChain shared front-end helpers (vanilla JS, no build step). */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const ROLE = document.body.dataset.role || "";
const ORG = document.body.dataset.org || "";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const inr = (v) => v == null ? "—" : "₹" + Math.round(v).toLocaleString("en-IN");
const tons = (v) => v == null ? "—" : (+v).toLocaleString("en-IN", {maximumFractionDigits: 2}) + " t";
const pct = (v) => v == null ? "—" : (+v).toFixed(1) + "%";
const when = (iso) => iso ? new Date(iso).toLocaleString() : "";

async function api(path, opts = {}) {
  const o = {...opts, headers: {...(opts.headers || {})}};
  if (o.body && !(o.body instanceof FormData) && typeof o.body !== "string") {
    o.body = JSON.stringify(o.body); o.headers["Content-Type"] = "application/json";
  }
  const r = await fetch(path, o);
  const ct = r.headers.get("content-type") || "";
  const data = ct.includes("json") ? await r.json() : await r.text();
  if (!r.ok) {
    let msg = data && data.detail ? data.detail : r.statusText;
    if (Array.isArray(msg)) msg = msg.map((d) => `${(d.loc || []).slice(-1)[0]}: ${d.msg}`).join("; ");
    throw new Error(msg);
  }
  return data;
}

function toast(msg, level = "info", link) {
  const t = document.createElement("div");
  t.className = "toast " + level;
  t.innerHTML = esc(msg) + (link ? ` · <a href="${link}">open</a>` : "");
  $("#toasts").appendChild(t);
  setTimeout(() => t.remove(), 6500);
}

function busy(btn, on, label) {
  if (!btn) return;
  if (on) { btn.dataset.label = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> ${label || "Working…"}`; }
  else { btn.disabled = false; btn.innerHTML = btn.dataset.label || btn.innerHTML; }
}

/* ---------- session / roles ---------- */
let META = null;
async function meta() { return META || (META = await api("/api/meta")); }
const ROLE_HOME = {generator: "/generator", manufacturer: "/manufacturer", collector: "/collector", admin: "/admin"};
async function setSession(role, org) {
  const m = await meta();
  if (!org) {
    if (role === "generator") org = m.factories.find((f) => !f.factory_id.startsWith("C"))?.factory_id;
    if (role === "collector") org = m.factories.find((f) => f.factory_id.startsWith("C"))?.factory_id;
    if (role === "manufacturer") org = m.manufacturers[0]?.manufacturer_id;
  }
  await api("/api/session", {method: "POST", body: {role, org_id: org || ""}});
  return org;
}
$("#roleSwitch")?.addEventListener("change", async (e) => {
  if (!e.target.value) return;
  await setSession(e.target.value);
  location.href = ROLE_HOME[e.target.value];
});
async function orgPicker(el, kind) {
  const m = await meta();
  const list = kind === "manufacturer" ? m.manufacturers.map((x) => [x.manufacturer_id, `${x.name} (${x.city})`])
    : m.factories.filter((f) => kind === "collector" ? f.factory_id.startsWith("C") : !f.factory_id.startsWith("C")).map((x) => [x.factory_id, `${x.name} (${x.city})`]);
  el.innerHTML = list.map(([id, n]) => `<option value="${id}" ${id === ORG ? "selected" : ""}>${esc(n)}</option>`).join("");
  el.addEventListener("change", async () => { await setSession(kind, el.value); location.reload(); });
  if (!ORG || !list.some(([id]) => id === ORG)) { await setSession(kind, el.value); location.reload(); }
}

/* ---------- drawer ---------- */
function openDrawer(html) { $("#drawer").innerHTML = `<button class="btn secondary sm" onclick="closeDrawer()" style="float:right">✕ Close</button>` + html; $("#drawer").classList.add("open"); $("#overlay").classList.add("open"); }
function closeDrawer() { $("#drawer").classList.remove("open"); $("#overlay").classList.remove("open"); }

/* ---------- live events (SSE with polling fallback) ---------- */
let unseen = 0;
const eventHandlers = [];
function onLiveEvent(fn) { eventHandlers.push(fn); }
function handleEvent(ev) {
  if (!(ev.roles || []).includes("all") && !(ev.roles || []).includes(ROLE)) return;
  const link = ev.data?.plan_id ? `/plans/${ev.data.plan_id}` : ev.data?.passport_id ? `/passport/${ev.data.passport_id}` : (ev.kind === "disruption" ? "/approvals" : null);
  toast(ev.title, ev.level === "warning" ? "warning" : "info", link);
  if (ev.kind === "disruption" || ev.kind === "approval") { unseen++; $("#bellBadge").style.display = "inline"; $("#bellBadge").textContent = unseen; }
  eventHandlers.forEach((f) => f(ev));
}
(function connect() {
  if (!window.EventSource) return poll();
  const es = new EventSource("/api/events");
  ["batch", "plan", "approval", "reserved", "disruption", "delivery"].forEach((k) => es.addEventListener(k, (m) => handleEvent(JSON.parse(m.data))));
  es.onerror = () => { es.close(); setTimeout(poll, 1000); };
})();
let lastId = 0;
async function poll() { try { const evs = await api("/api/events/recent?after=" + lastId); evs.forEach((e) => { if (lastId) handleEvent(e); lastId = Math.max(lastId, e.id); }); if (!lastId) lastId = 1; } catch (e) {} setTimeout(poll, 5000); }

/* ---------- shared renderers ---------- */
const STATUS_CHIP = {proposed: "info", buyer_approved: "info", seller_approved: "info", approved: "ok", reserved: "ok", in_transit: "info", delivered: "ok",
  rejected: "bad", declined: "bad", disrupted: "warn", superseded: "", reservation_failed: "bad", available: "ok", cancelled: "bad", quality_rejected: "bad",
  open: "info", matched: "info", fulfilled: "ok", no_supply: "warn", void: "bad", pass: "ok", conditional: "warn", fail: "bad", blocked: "bad"};
const chip = (s, label) => `<span class="chip ${STATUS_CHIP[s] ?? ""}">${esc(label || String(s).replace(/_/g, " "))}</span>`;
const VER_CHIP = {"independently verified": "ok", "self-reported": "warn", "AI-estimated": "ai"};
const verChip = (v) => `<span class="chip ${VER_CHIP[v] || ""}">${esc(v || "unknown")}</span>`;

function pathwayHtml(src, pw) {
  const st = (pw && pw.stages) || [];
  if (!st.length) return `<div class="pathway"><span class="node">${esc(src)}</span><span class="proc">direct use, no processing</span></div>`;
  return `<div class="pathway"><span class="node">${esc(st[0].from)}</span>` + st.map((s) =>
    `<span class="arrow">→</span><span class="proc">${esc(s.process)} · ${s.yield_pct}%</span><span class="arrow">→</span><span class="node">${esc(s.to)}</span>`).join("") + `</div>`;
}

function costBar(cb) {
  const tot = (cb.material || 0) + (cb.processing || 0) + (cb.transport || 0) || 1;
  const segs = [["material", "#1f5f3a", "Material"], ["processing", "#6aa889", "Processing"], ["transport", "#9aa3ab", "Transport"]];
  return `<div class="bar" role="img" aria-label="Cost breakdown">${segs.map(([k, c, l]) => `<span title="${l}: ${inr(cb[k])}" style="width:${(cb[k] || 0) / tot * 100}%;background:${c}"></span>`).join("")}</div>
  <div class="legend">${segs.map(([k, c, l]) => `<span><i style="background:${c}"></i>${l} ${inr(cb[k])}</span>`).join("")}</div>`;
}

function planCard(p, opts = {}) {
  const ex = p.explanation || {};
  const allocs = p.allocations || [];
  const best = opts.best ? " best" : "";
  const strat = {optimal_consolidated: "Optimised (multi-supplier)", single_supplier: "Single supplier", no_substitution: "Exact material only"}[p.strategy] || p.strategy;
  let actions = "";
  const canAct = ["proposed", "buyer_approved", "seller_approved"].includes(p.status);
  if (canAct && ROLE === "manufacturer" && !p.buyer_approved) actions += `<button class="btn sm" onclick="approvePlan('${p.plan_id}','buyer',this)">✓ Approve as buyer</button> <button class="btn danger sm" onclick="approvePlan('${p.plan_id}','buyer',this,false)">Decline</button>`;
  if (canAct && (ROLE === "generator" || ROLE === "collector") && allocs.some((a) => a.factory_id === ORG && !a.seller_approved)) actions += `<button class="btn sm" onclick="approvePlan('${p.plan_id}','seller',this,true,'${ORG}')">✓ Approve sale of my batch</button>`;
  if (canAct && ROLE === "admin") actions += `<button class="btn secondary sm" onclick="approvePlan('${p.plan_id}','buyer',this)">Buyer ✓ (demo)</button> <button class="btn secondary sm" onclick="approvePlan('${p.plan_id}','seller',this)">All sellers ✓ (demo)</button>`;
  const virgin = ex.virgin_price_per_t, cpt = p.cost_per_t;
  const saveHtml = (virgin && cpt != null)
    ? (cpt <= virgin
        ? `<span style="color:var(--green-2)"><b>Saves ${inr(virgin - cpt)}/t (${((1 - cpt / virgin) * 100).toFixed(1)}%)</b> vs virgin ${inr(virgin)}/t</span>`
        : `<span style="color:#b3261e">Above virgin ${inr(virgin)}/t</span>`)
    : "";
  const rejBanner = (!p.viable && (ex.reasons || []).length)
    ? `<div class="alert bad small" style="margin:6px 0"><b>Rejected:</b> ${esc(ex.reasons[0])}</div>` : "";
  const planUrl = `${location.origin}/plans/${p.plan_id}`;
  return `<div class="plan${best}" id="plan-${p.plan_id}">
    <div class="head">${opts.best ? '<span class="chip ok">★ Recommended</span>' : ""}<b>${esc(strat)}</b>${chip(p.status)}
      ${ex.multi_stage ? '<span class="chip info">multi-stage pathway</span>' : ""}${ex.substitution ? '<span class="chip warn">substitution · needs approval</span>' : ""}
      ${ex.recovery_reason ? '<span class="chip warn">⚡ replacement plan</span>' : ""}
      ${ex.km_saved > 0 ? `<span class="chip ok">🛣 Saved ${ex.km_saved} km</span>` : ""}
      <span class="spacer"></span><span class="price">${inr(p.cost_per_t)}<span class="small muted">/t delivered</span></span></div>
    ${rejBanner}
    <div class="row small" style="margin:8px 0"><div>Fulfils <b>${pct(p.fulfillment_pct)}</b> (${tons(p.total_output_t)})</div><div>Total <b>${inr(p.total_cost_inr)}</b></div>
      ${ex.estimated_days != null ? `<div>⏱ Est. <b>${ex.estimated_days} d</b></div>` : ""}
      <div>${saveHtml}</div></div>
    ${ex.cost_breakdown ? costBar(ex.cost_breakdown) : ""}
    ${ex.recovery_reason ? `<div class="alert warn small">${esc(ex.recovery_reason)}. Needs renewed approval.</div>` : ""}
    <div style="margin-top:8px">${allocs.map((a) => {
      const avail = a.batch?.available_t;
      const invHtml = (avail != null && canAct) ? ` · <span class="muted">avail ${tons(avail)} → ${tons(Math.max(0, avail - a.input_t))} after</span>` : "";
      const waMsg = encodeURIComponent(`EcoLoopChain Offer (${p.plan_id}): ${tons(a.input_t)} of ${a.batch?.material || "material"} from batch ${a.batch_id} at ${inr(a.batch?.price_inr_per_t || (a.material_cost / (a.input_t || 1)))}/t. Review & approve: ${planUrl}`);
      return `<div class="small" style="border-top:1px solid var(--line);padding:6px 0">
      <div class="row"><div><b>${esc(a.factory_name || a.factory_id)}</b> · batch ${esc(a.batch_id)} · ${tons(a.input_t)} in → <b>${tons(a.output_t)}</b> out · ${a.distance_km} km${invHtml}</div>
      <div class="auto">${chip(a.quality_status)} ${a.seller_approved ? '<span class="chip ok">seller ✓</span>' : '<span class="chip">seller pending</span>'} <a class="chip clickable" target="_blank" rel="noopener" href="https://wa.me/919999999999?text=${waMsg}" title="Send offer via WhatsApp">💬 WhatsApp</a></div></div>
      ${pathwayHtml(a.batch?.material, a.pathway)}</div>`;
    }).join("")}</div>
    <ul class="small" style="margin:6px 0 10px 18px;padding:0">${(ex.reasons || []).map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
    <div class="row"><div class="auto">${actions}</div><span class="spacer"></span><button class="btn secondary sm auto" onclick="explainPlan('${p.plan_id}')">🧠 Why this plan?</button><a class="btn secondary sm auto" href="/plans/${p.plan_id}">Details</a></div>
  </div>`;
}

async function approvePlan(id, party, btn, approve = true, factory) {
  busy(btn, true);
  try {
    const p = await api(`/api/plans/${id}/approve`, {method: "POST", body: {party, approve, factory_id: factory || null}});
    toast(p.status === "reserved" ? "All parties approved: inventory reserved and QR passports issued." : `Recorded. Plan is now ${p.status.replace(/_/g, " ")}.`, "info", `/plans/${id}`);
    const el = $("#plan-" + id); if (el) el.outerHTML = planCard(p, {best: el.classList.contains("best")});
    document.dispatchEvent(new CustomEvent("plan-updated", {detail: p}));
  } catch (e) { toast(e.message, "error"); busy(btn, false); }
}

async function explainPlan(id) {
  openDrawer(`<div class="empty"><span class="spinner dark"></span></div>`);
  const [p, logs] = await Promise.all([api(`/api/plans/${id}`), api(`/api/audit?entity_id=${id}&limit=50`)]);
  const ex = p.explanation || {};
  openDrawer(`<h2>Why this plan?</h2><p class="muted small">Plan ${esc(p.plan_id)} for ${tons(p.demand?.quantity_t)} ${esc(p.demand?.material)}. Computed deterministically by <b>OR-Tools MILP + NetworkX</b> with atomic inventory reservation and automatic disruption recovery; AI never alters prices or quantities.</p>
    <h3>Decision</h3><ul>${(ex.reasons || []).map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
    ${ex.cost_breakdown ? `<h3>Cost breakdown</h3>${costBar(ex.cost_breakdown)}` : ""}
    <p class="small">Candidates considered: <b>${ex.candidates_considered ?? "—"}</b> · solver time ${ex.solve_ms ?? "—"} ms · shortfall ${tons(ex.shortfall_t)}</p>
    <h3>Recovery pathways</h3>${p.allocations.map((a) => `<div class="small"><b>${esc(a.batch_id)}</b> (${esc(a.factory_name)}) ${verChip(a.batch?.verification_status)} ${a.pathway?.evidence ? `<span class="chip">${esc(a.pathway.evidence)}</span>` : ""}${pathwayHtml(a.batch?.material, a.pathway)}</div>`).join("")}
    <h3>Rejected suppliers</h3>${(ex.rejected_candidates || []).length ? `<table><tr><th>Batch</th><th>Material</th><th>Reason</th></tr>${ex.rejected_candidates.map((r) => `<tr><td>${esc(r.batch_id)}</td><td>${esc(r.material)}</td><td>${esc(r.reason)}</td></tr>`).join("")}</table>` : '<p class="muted small">None.</p>'}
    <h3>Knowledge-base references</h3>${(ex.references || []).length ? ex.references.map((r) => `<div class="cite"><b>${esc(r.chunk_id)}</b> · ${esc(r.source)} · score ${r.score}<br>${esc(r.preview)}…</div>`).join("") : '<p class="muted small">No reference passed the similarity threshold.</p>'}
    <h3>Audit trail</h3><ul class="timeline">${logs.map((l) => `<li><b>${esc(l.action.replace(/_/g, " "))}</b> · ${esc(l.actor)} ${l.ai_involved ? '<span class="chip ai">AI</span>' : ""}<br><span class="muted">${esc(l.summary)} · ${when(l.ts)}</span></li>`).join("")}</ul>`);
}

/* ---------- drag & drop ---------- */
function dropZone(el, input, onFile) {
  el.addEventListener("click", () => input.click());
  input.addEventListener("change", () => input.files[0] && onFile(input.files[0]));
  el.addEventListener("dragover", (e) => { e.preventDefault(); el.classList.add("over"); });
  el.addEventListener("dragleave", () => el.classList.remove("over"));
  el.addEventListener("drop", (e) => { e.preventDefault(); el.classList.remove("over"); e.dataTransfer.files[0] && onFile(e.dataTransfer.files[0]); });
}

/* ---------- Leaflet helpers ---------- */
const ICON = (color, glyph) => L.divIcon({className: "", html: `<div style="background:${color};color:#fff;border:2px solid #fff;border-radius:50%;width:28px;height:28px;display:grid;place-items:center;font-size:13px;box-shadow:0 2px 6px rgba(0,0,0,.35)">${glyph}</div>`, iconSize: [28, 28], iconAnchor: [14, 14]});
function baseMap(id, opts = {}) {
  const m = L.map(id, {zoomControl: true}).setView([12.6, 78.2], 8);
  const street = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {maxZoom: 19, attribution: "© Esri · OpenStreetMap"});
  const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {maxZoom: 19, attribution: "© OpenStreetMap"});
  const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {maxZoom: 18, attribution: "© Esri"});
  const topo = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", {maxZoom: 18, attribution: "© Esri"});
  street.addTo(m);
  L.control.scale({imperial: false, metric: true}).addTo(m);
  if (!opts.skipLayerControl) m._baseCtrl = L.control.layers({"Street": street, "OpenStreetMap": osm, "Satellite": sat, "Terrain": topo}, null, {position: "topright"}).addTo(m);
  m._baseLayers = {"Street": street, "OpenStreetMap": osm, "Satellite": sat, "Terrain": topo};
  return m;
}
function _curvedPts(stops) {
  const out = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i], b = stops[i + 1];
    const dLat = b.lat - a.lat, dLon = b.lon - a.lon;
    const midLat = (a.lat + b.lat) / 2 - dLon * 0.08;
    const midLon = (a.lon + b.lon) / 2 + dLat * 0.08;
    for (let k = 0; k < 12; k++) {
      const t = k / 12, u = 1 - t;
      out.push([u * u * a.lat + 2 * u * t * midLat + t * t * b.lat, u * u * a.lon + 2 * u * t * midLon + t * t * b.lon]);
    }
  }
  const last = stops[stops.length - 1];
  out.push([last.lat, last.lon]);
  return out;
}
function drawRoute(map, stops, color = "#1f5f3a", dash) {
  if (!stops || stops.length < 2) return null;
  const pts = _curvedPts(stops);
  const grp = L.layerGroup().addTo(map);
  L.polyline(pts, {color: "#fff", weight: 6, opacity: 0.75}).addTo(grp);
  L.polyline(pts, {color, weight: 3.5, opacity: 0.92, dashArray: dash || "10 6", className: dash ? "" : "route-flow"}).addTo(grp);
  stops.filter((s) => s.type === "facility").forEach((s) => L.circleMarker([s.lat, s.lon], {radius: 7, color: "#fff", weight: 2, fillColor: "#2d7a4f", fillOpacity: 1}).bindPopup(`<b>⚙ ${esc(s.name)}</b><br><span class="small">${esc(s.process)}</span>`).addTo(grp));
  return grp;
}
