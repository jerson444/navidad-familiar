const COLORS = ["Azul", "Blanca", "Negra", "Roja", "Verde"];
const COLOR_CLASS = { Azul: "blue", Blanca: "white", Negra: "black", Roja: "red", Verde: "green" };
const $ = (id) => document.getElementById(id);
const state = { name: "", colorIndex: 0, votes: {}, finalChoice: null, catalogColor: "Todos", catalog: [], config: { stage: "round1", final_options: [] }, stats: null, client: null, demo: true };
let toastTimer;

function normalizeName(name) { return name.trim().replace(/\s+/g, " ").toLocaleLowerCase("es"); }
function showToast(message) { const el = $("toast"); el.textContent = message; el.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 3200); }
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function setTab(tab) {
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
  ["catalog", "vote", "results"].forEach(name => $("panel-" + name).classList.toggle("hidden", name !== tab));
  if (tab === "results") loadStats();
  if (tab === "vote") renderVote();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function shirtCard(item, selected = false, selectable = false) {
  return `<button class="shirt-card ${selected ? "selected" : ""} ${selectable ? "selectable" : ""}" ${selectable ? `data-design="${item.id}"` : `data-preview="${item.id}"`} aria-pressed="${selected}">
    <span class="shirt-photo"><img src="${item.src}" alt="Camiseta ${item.color} ${item.number}" loading="lazy"><span class="selected-mark">✓</span></span>
    <span class="shirt-meta"><b>${item.color} #${String(item.number).padStart(2,"0")}</b><small>${selected ? "Seleccionada" : selectable ? "Toca para elegir" : "Ver diseño"}</small></span>
  </button>`;
}
function bindPreviews(root) {
  root.querySelectorAll("[data-preview]").forEach(btn => btn.addEventListener("click", () => {
    const item = state.catalog.find(x => x.id === btn.dataset.preview); if (!item) return;
    $("modal-image").src = item.src; $("modal-caption").textContent = `${item.color} · Diseño ${String(item.number).padStart(2,"0")}`; $("image-modal").classList.remove("hidden");
  }));
}
function renderCatalogFilters() {
  const names = ["Todos", ...COLORS];
  $("catalog-filters").innerHTML = names.map(name => `<button class="filter-chip ${state.catalogColor === name ? "active" : ""}" data-color="${name}">${name === "Todos" ? "Todos" : `<i class="dot ${COLOR_CLASS[name]}"></i>${name}`}</button>`).join("");
  $("catalog-filters").querySelectorAll("button").forEach(b => b.addEventListener("click", () => { state.catalogColor = b.dataset.color; renderCatalog(); }));
}
function renderCatalog() {
  renderCatalogFilters();
  const items = state.catalog.filter(x => state.catalogColor === "Todos" || x.color === state.catalogColor);
  $("catalog-count").textContent = `${items.length} ${items.length === 1 ? "camiseta" : "camisetas"}`;
  $("catalog-grid").innerHTML = items.map(x => shirtCard(x)).join(""); bindPreviews($("catalog-grid"));
}
function renderVote() {
  const stage = state.config.stage;
  const round1 = stage === "round1";
  $("vote-workflow").classList.toggle("hidden", !round1);
  $("final-workflow").classList.toggle("hidden", stage !== "final");
  $("stage-message").classList.toggle("hidden", stage === "round1" || stage === "final");
  if (stage === "closed") { $("stage-message").textContent = "Las votaciones están cerradas. Puedes consultar los resultados en la pestaña correspondiente."; $("vote-title").textContent = "Votaciones cerradas"; return; }
  if (stage === "final") {
    $("vote-eyebrow").textContent = "RONDA FINAL · UNA ELECCIÓN"; $("vote-title").textContent = "Elige la camiseta ganadora";
    const options = state.config.final_options || [];
    const items = options.map(id => state.catalog.find(x => x.id === id)).filter(Boolean);
    $("final-grid").innerHTML = items.map(x => shirtCard(x, state.finalChoice === x.id, true)).join("");
    $("final-grid").querySelectorAll("[data-design]").forEach(b => b.addEventListener("click", () => { state.finalChoice = b.dataset.design; renderVote(); }));
    $("submit-final").disabled = !state.finalChoice;
    return;
  }
  $("vote-eyebrow").textContent = "RONDA 1 · CINCO ELECCIONES"; $("vote-title").textContent = "Elige una por color";
  const color = COLORS[state.colorIndex];
  const picked = Object.keys(state.votes).length;
  $("vote-progress").textContent = `${picked} de 5 elegidas`;
  $("vote-color-steps").innerHTML = COLORS.map((c,i) => `<button class="step-chip ${i === state.colorIndex ? "active" : ""} ${state.votes[c] ? "done" : ""}" data-step="${i}"><span>${state.votes[c] ? "✓" : i+1}</span>${c}</button>`).join("");
  $("vote-color-steps").querySelectorAll("button").forEach(b => b.addEventListener("click", () => { state.colorIndex = Number(b.dataset.step); renderVote(); }));
  $("vote-instruction").textContent = `Selecciona tu camiseta favorita de color ${color.toLowerCase()}. Puedes cambiar tu elección antes de enviar los votos.`;
  const items = state.catalog.filter(x => x.color === color);
  $("vote-grid").innerHTML = items.map(x => shirtCard(x, state.votes[color] === x.id, true)).join("");
  $("vote-grid").querySelectorAll("[data-design]").forEach(b => b.addEventListener("click", () => { state.votes[color] = b.dataset.design; renderVote(); }));
  $("previous-color").disabled = state.colorIndex === 0;
  $("next-color").textContent = state.colorIndex === 4 ? "Volver al primer color ↺" : "Siguiente color →";
  $("submit-round1").disabled = picked !== 5;
}
async function refreshConfig() {
  if (state.demo) return;
  const { data, error } = await state.client.from("app_config").select("stage, final_options").eq("id", 1).single();
  if (!error && data) state.config = data;
  renderVote();
}
async function submitRound1() {
  if (Object.keys(state.votes).length !== 5) return;
  if (state.demo) {
    const db = JSON.parse(localStorage.getItem("navidad-demo-votes") || "[]");
    if (db.some(v => normalizeName(v.name) === normalizeName(state.name) && v.stage === "round1")) { showToast("Este nombre ya registró sus votos en esta ronda."); return; }
    db.push({ name: state.name, stage: "round1", votes: { ...state.votes } }); localStorage.setItem("navidad-demo-votes", JSON.stringify(db));
  } else {
    const { error } = await state.client.rpc("save_round1_votes", { p_name: state.name, p_votes: state.votes });
    if (error) { showToast(error.message.includes("duplicate") ? "Este nombre ya tiene una votación registrada." : error.message); return; }
  }
  showToast("¡Tus cinco elecciones quedaron registradas!"); await loadStats(); setTab("results");
}
async function submitFinal() {
  if (!state.finalChoice) return;
  if (state.demo) {
    const db = JSON.parse(localStorage.getItem("navidad-demo-votes") || "[]");
    if (db.some(v => normalizeName(v.name) === normalizeName(state.name) && v.stage === "final")) { showToast("Este nombre ya registró su voto final."); return; }
    db.push({ name: state.name, stage: "final", design_id: state.finalChoice }); localStorage.setItem("navidad-demo-votes", JSON.stringify(db));
  } else {
    const { error } = await state.client.rpc("vote_final", { p_name: state.name, p_design_id: state.finalChoice });
    if (error) { showToast(error.message); return; }
  }
  showToast("¡Tu voto final quedó registrado!"); await loadStats(); setTab("results");
}
function makeStatsFromDemo() {
  const db = JSON.parse(localStorage.getItem("navidad-demo-votes") || "[]");
  const counts = {};
  db.forEach(v => { if (v.stage === "round1") Object.entries(v.votes).forEach(([color,id]) => { const key = `round1|${color}|${id}`; counts[key] = (counts[key] || 0)+1; }); else if (v.stage === "final") { const key = `final|FINAL|${v.design_id}`; counts[key] = (counts[key] || 0)+1; } });
  return { participant_count: new Set(db.map(v => normalizeName(v.name))).size, vote_totals: Object.entries(counts).map(([key,total]) => { const [stage,color,design_id] = key.split("|"); return {stage,color,design_id,total}; }), stage: state.config.stage, final_options: state.config.final_options || [] };
}
async function loadStats() {
  let data;
  if (state.demo) data = makeStatsFromDemo();
  else { const { data: result, error } = await state.client.rpc("get_public_stats"); if (error) { $("results-content").innerHTML = `<p class="muted">No se pudieron cargar los resultados. ${escapeHtml(error.message)}</p>`; return; } data = result; }
  state.stats = data;
  $("participant-total").textContent = data.participant_count ?? 0;
  $("vote-total").textContent = (data.vote_totals || []).reduce((sum,x) => sum + Number(x.total),0);
  renderResults(data);
}
function renderResults(data) {
  const totals = data.vote_totals || [];
  if (!totals.length) { $("results-content").innerHTML = `<div class="empty-state"><span>🗳️</span><b>Aún no hay votos</b><p>Cuando la familia empiece a elegir, aquí aparecerán los resultados.</p></div>`; return; }
  const groups = state.config.stage === "final" || state.config.stage === "closed" ? ["Azul","Blanca","Negra","Roja","Verde","FINAL"] : COLORS;
  let html = "";
  groups.forEach(color => {
    const stage = color === "FINAL" ? "final" : "round1";
    const rows = totals.filter(x => x.stage === stage && x.color === color).sort((a,b) => Number(b.total)-Number(a.total));
    if (!rows.length) return;
    const max = Math.max(...rows.map(x => Number(x.total)));
    html += `<div class="result-group"><div class="result-group-head"><h3>${color === "FINAL" ? "🏆 Votación final" : `<i class="dot ${COLOR_CLASS[color]}"></i> Camisetas ${color.toLowerCase()}s`}</h3><span>${rows.reduce((s,x)=>s+Number(x.total),0)} votos</span></div>`;
    rows.forEach((row,i) => {
      const item = state.catalog.find(x => x.id === row.design_id);
      const pct = Math.round(Number(row.total)/rows.reduce((s,x)=>s+Number(x.total),0)*100);
      html += `<div class="result-row"><div class="result-rank">${i===0?"★":i+1}</div>${item?`<img src="${item.src}" alt="${item.id}" loading="lazy">`:""}<div class="result-info"><div class="result-label"><b>${row.design_id.replace("-"," #")}</b><span>${row.total} · ${pct}%</span></div><div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div></div></div>`;
    }); html += `</div>`;
  });
  $("results-content").innerHTML = html || `<div class="empty-state"><b>Los resultados aparecerán aquí.</b></div>`;
}
function enterApp(name) {
  state.name = name.trim().replace(/\s+/g," "); localStorage.setItem("navidad-person-name", state.name);
  $("hello-name").textContent = state.name.split(" ")[0]; $("welcome").classList.add("hidden"); $("app-screen").classList.remove("hidden");
  if (state.demo) { $("connection-note").classList.remove("hidden"); $("connection-note").textContent = "Vista de demostración: las votaciones se guardan solo en este dispositivo. Para compartir votos y estadísticas con toda la familia, primero hay que conectar la base de datos siguiendo la guía incluida."; }
  else { $("connection-note").classList.add("hidden"); refreshConfig(); }
  renderCatalog(); renderVote();
}
async function init() {
  state.catalog = await fetch("/catalog.json").then(r => r.json());
  const cfg = window.NAVIDAD_CONFIG || {};
  if (cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase) {
    state.client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey); state.demo = false;
    await refreshConfig();
  }
  $("name-form").addEventListener("submit", e => { e.preventDefault(); const n = $("person-name").value.trim(); if (n.length < 2) return; enterApp(n); });
  const saved = localStorage.getItem("navidad-person-name"); if (saved) $("person-name").value = saved;
  $("change-name").addEventListener("click", () => { $("app-screen").classList.add("hidden"); $("welcome").classList.remove("hidden"); $("person-name").value = state.name; });
  document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => setTab(b.dataset.tab)));
  $("previous-color").addEventListener("click", () => { state.colorIndex = Math.max(0,state.colorIndex-1); renderVote(); });
  $("next-color").addEventListener("click", () => { state.colorIndex = state.colorIndex === 4 ? 0 : state.colorIndex+1; renderVote(); });
  $("submit-round1").addEventListener("click", submitRound1); $("submit-final").addEventListener("click", submitFinal);
  $("refresh-results").addEventListener("click", loadStats);
  $("close-modal").addEventListener("click", () => $("image-modal").classList.add("hidden"));
  $("image-modal").addEventListener("click", e => { if (e.target.id === "image-modal") $("image-modal").classList.add("hidden"); });
  if (!state.demo) setInterval(async () => { await refreshConfig(); if (!$("panel-results").classList.contains("hidden")) loadStats(); }, 25000);
  if (saved) enterApp(saved);
}
document.addEventListener("DOMContentLoaded", init);
