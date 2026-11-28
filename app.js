// Estructura general: login, inicio, navegación entre módulos y datos compartidos.
// Para sumar un módulo nuevo: crear js/modules/<nombre>.js (con meta, init, mostrar, render)
// y agregarlo a la lista MODULOS de abajo + su <section id="m-<id>"> en index.html.
import { sb, configurado, estado, $, esc, toast, status, store, usuarioAEmail, nombreCompleto, ROLES } from "./js/core.js";
import * as facturas from "./js/modules/facturas.js";
import * as pedidos from "./js/modules/pedidos.js";
import * as usuarios from "./js/modules/usuarios.js";

const MODULOS = [facturas, pedidos, usuarios];

/* ---------- login (solo usuario y contraseña; las cuentas las crea un administrador) ---------- */
const loginMsg = (t, bad) => { const m = $("#loginMsg"); m.textContent = t; m.style.color = bad ? "var(--bad)" : "var(--ok)"; };
$("#loginForm").addEventListener("submit", async e => {
  e.preventDefault(); if (!sb) return loginMsg("Falta configurar Supabase.", true);
  const usuario = $("#l-usuario").value.trim(), password = $("#l-pass").value;
  if (!usuario || !password) return loginMsg("Completá usuario y contraseña.", true);
  const btn = $("#loginBtn"); btn.disabled = true; loginMsg("");
  const { error } = await sb.auth.signInWithPassword({ email: usuarioAEmail(usuario), password });
  btn.disabled = false;
  if (error) loginMsg(/banned/i.test(error.message) ? "Tu usuario está desactivado. Hablá con el administrador." :
    /invalid login/i.test(error.message) ? "Usuario o contraseña incorrectos." : "No se pudo entrar: " + error.message, true);
});
$("#logoutBtn").addEventListener("click", () => sb.auth.signOut());

/* ---------- navegación: #/modulo/subseccion ---------- */
function ruta() {
  const h = location.hash;
  if (/[=&]/.test(h)) return { mod: "inicio", sub: "" }; // datos de login en la dirección: no tocar
  const [mod, sub] = h.replace(/^#\/?/, "").split("/");
  return { mod: mod || "inicio", sub: sub || "" };
}
function navegar() {
  if (!estado.userId) return;
  let { mod, sub } = ruta();
  const m = MODULOS.find(x => x.meta.id === mod);
  if (mod !== "inicio" && (!m || !m.meta.visible())) mod = "inicio";
  document.querySelectorAll("main > .modulo").forEach(s => s.hidden = s.id !== "m-" + mod);
  $("#volver").hidden = mod === "inicio";
  document.querySelectorAll("#modNav a").forEach(a => a.setAttribute("aria-current", a.dataset.mod === mod ? "page" : "false"));
  if (m && mod !== "inicio") m.mostrar(sub);
  if (mod !== "inicio" && editando) salirEdicion(false);
  cerrarMenu();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", navegar);

/* ---------- barra lateral: contraer (escritorio) y ☰ (celular) ---------- */
const esCelu = () => matchMedia("(max-width:860px)").matches;
if (store.get("sb-min") === "1") document.body.classList.add("sb-min");
$("#collapseBtn").addEventListener("click", () => {
  const min = document.body.classList.toggle("sb-min");
  store.set("sb-min", min ? "1" : "0");
});
function abrirMenu() { document.body.classList.add("sb-open"); $("#scrim").hidden = false; $("#menuBtn").setAttribute("aria-expanded", "true"); }
function cerrarMenu() { document.body.classList.remove("sb-open"); $("#scrim").hidden = true; $("#menuBtn").setAttribute("aria-expanded", "false"); }
$("#menuBtn").addEventListener("click", () => document.body.classList.contains("sb-open") ? cerrarMenu() : abrirMenu());
$("#scrim").addEventListener("click", cerrarMenu);
document.addEventListener("keydown", e => { if (e.key === "Escape") cerrarMenu(); });

/* ---------- orden y módulos ocultos (preferencias del usuario) ---------- */
const prefs = () => (estado.perfil && estado.perfil.prefs) || {};
function ordenados(lista) {
  const orden = prefs().orden || [];
  const pos = id => { const i = orden.indexOf(id); return i < 0 ? 999 + MODULOS.findIndex(m => m.meta.id === id) : i; };
  return lista.slice().sort((a, b) => pos(a.meta.id) - pos(b.meta.id));
}
const habilitados = () => ordenados(MODULOS.filter(m => m.meta.visible()));
const aMostrar = () => { const ocultos = prefs().ocultos || []; return habilitados().filter(m => !ocultos.includes(m.meta.id)); };
// Avisos de cada módulo (lo que hay que atender). Cada módulo puede exportar alertas() → {total, texto}
const avisosDe = m => (typeof m.alertas === "function" && m.meta.visible()) ? m.alertas() : { total: 0, texto: "" };
const badgeDe = m => avisosDe(m).total;

function renderShell() {
  const lista = aMostrar();
  $("#modNav").innerHTML = '<a class="sb-link" href="#/inicio" data-mod="inicio" title="Inicio"><span class="ico">🏠</span><span class="sb-text">Inicio</span></a>' +
    lista.map(m => {
      const a = avisosDe(m), tit = m.meta.titulo + (a.total ? " — ⚠ " + a.texto : "");
      return '<a class="sb-link' + (a.total ? ' con-alerta' : '') + '" href="#/' + m.meta.id + '" data-mod="' + m.meta.id + '" title="' + esc(tit) + '"><span class="ico">' + m.meta.icono + '<span class="bang">!</span></span><span class="sb-text">' + esc(m.meta.titulo) + '</span>' +
        (a.total ? '<span class="badge alerta-n">' + a.total + '</span>' : '') + '</a>';
    }).join("");
  $("#menuBang").hidden = !lista.some(m => badgeDe(m) > 0);
  if (!editando) renderTarjetas();
  const p = estado.perfil;
  $("#who").textContent = p ? nombreCompleto(p) + " · " + (ROLES[p.rol] || p.rol) + (p.rol === "operador" && p.local ? " · " + p.local : "") : "";
  $("#hola").textContent = p ? "Hola, " + (p.nombre || "") : "";
}
function renderTarjetas() {
  const lista = aMostrar(), todos = habilitados();
  $("#persBar").hidden = !todos.length;
  $("#modCards").classList.remove("editando");
  $("#modCards").innerHTML = !todos.length ? '<div class="card empty">Todavía no tenés módulos habilitados. Pedile al administrador que te los active.</div>' :
    !lista.length ? '<div class="card empty">Ocultaste todos los módulos. Tocá “Personalizar” para volver a mostrarlos.</div>' :
    lista.map(m => { const a = avisosDe(m);
      return '<a class="modcard" href="#/' + m.meta.id + '"><span class="ico">' + m.meta.icono + '</span><span><strong>' + esc(m.meta.titulo) + '</strong><span class="muted">' + esc(m.meta.descripcion) + '</span>' +
        (a.total ? '<span class="aviso-txt">⚠ ' + esc(a.texto) + '</span>' : '') + '</span>' +
        (a.total ? '<span class="badge alerta-n" title="' + esc(a.texto) + '">' + a.total + '</span>' : '') + '</a>'; }).join("");
}

/* ---------- personalizar Inicio: tildes + arrastrar como Trello ---------- */
let editando = false, sortable = null;
async function entrarEdicion() {
  editando = true;
  $("#persBar").hidden = true; $("#persEdit").hidden = false;
  $("#inicioSub").textContent = "Arrastrá las tarjetas para ordenarlas y destildá las que no quieras ver.";
  const ocultos = prefs().ocultos || [];
  const cont = $("#modCards");
  cont.classList.add("editando");
  cont.innerHTML = habilitados().map(m => {
    const oculto = ocultos.includes(m.meta.id);
    return '<div class="modcard' + (oculto ? ' oculta' : '') + '" data-id="' + m.meta.id + '"><span class="ico">' + m.meta.icono + '</span><span><strong>' + esc(m.meta.titulo) + '</strong><span class="muted">' + esc(m.meta.descripcion) + '</span></span>' +
      '<label class="tilde"><input type="checkbox"' + (oculto ? '' : ' checked') + '> Ver</label><span class="agarre" aria-hidden="true">⋮⋮</span></div>';
  }).join("");
  cont.querySelectorAll(".tilde input").forEach(i => i.addEventListener("change", e => e.target.closest(".modcard").classList.toggle("oculta", !e.target.checked)));
  try {
    const { default: Sortable } = await import("https://cdn.jsdelivr.net/npm/sortablejs@1.15.6/modular/sortable.esm.js");
    if (!editando) return;
    sortable = Sortable.create(cont, { animation: 180, delay: 120, delayOnTouchOnly: true, filter: ".tilde", preventOnFilter: false, ghostClass: "sortable-ghost", chosenClass: "sortable-chosen" });
  } catch (e) { toast("No se pudo activar el arrastre. Revisá la conexión."); }
}
function salirEdicion() {
  editando = false;
  if (sortable) { sortable.destroy(); sortable = null; }
  $("#persBar").hidden = false; $("#persEdit").hidden = true;
  $("#inicioSub").textContent = "Elegí con qué querés trabajar.";
  renderShell();
}
async function guardarPrefs(nuevas) {
  estado.perfil.prefs = nuevas;
  const { error } = await sb.rpc("guardar_preferencias", { p: nuevas });
  if (error) toast("No se pudo guardar en tu usuario; se va a ver así solo hasta que recargues.");
}
$("#persBtn").addEventListener("click", entrarEdicion);
$("#persCancel").addEventListener("click", () => salirEdicion());
$("#persSave").addEventListener("click", async () => {
  const cards = [...$("#modCards").querySelectorAll(".modcard[data-id]")];
  const nuevas = { ...prefs(), orden: cards.map(c => c.dataset.id), ocultos: cards.filter(c => !c.querySelector(".tilde input").checked).map(c => c.dataset.id) };
  salirEdicion(); await guardarPrefs(nuevas); renderShell(); toast("Inicio guardado");
});
$("#persReset").addEventListener("click", async () => {
  const nuevas = { ...prefs() }; delete nuevas.orden; delete nuevas.ocultos;
  salirEdicion(); await guardarPrefs(nuevas); renderShell(); toast("Inicio restablecido");
});

/* ---------- datos compartidos (perfil y usuarios) ---------- */
async function cargarPerfiles() {
  const me = await sb.from("profiles").select("*").eq("id", estado.userId).single();
  if (me.error) throw me.error;
  estado.perfil = me.data;
  estado.esAdmin = me.data.rol === "administrador" && me.data.activo;
  const pf = estado.esAdmin ? await sb.from("profiles").select("*").order("alta") : { data: [me.data] };
  estado.perfiles = pf.data || [];
  estado.names = {}; estado.perfiles.forEach(p => estado.names[p.id] = nombreCompleto(p) || p.usuario || "");
}
async function refrescarTodo() {
  try { await cargarPerfiles(); }
  catch (err) { console.error(err); status("No se pudo conectar con la base. Revisá la conexión."); return; }
  if (!estado.perfil.activo) { await sb.auth.signOut(); loginMsg("Tu usuario está desactivado. Hablá con el administrador.", true); return; }
  status("");
  if (facturas.meta.visible()) await facturas.refrescar(); else facturas.limpiar();
  if (estado.esAdmin) usuarios.render();
  renderShell(); navegar();
}

let canal = null, refrescoT;
function escuchar() {
  if (canal) return;
  const r = () => { clearTimeout(refrescoT); refrescoT = setTimeout(refrescarTodo, 400); };
  canal = sb.channel("cambios")
    .on("postgres_changes", { event: "*", schema: "public", table: "facturas" }, r)
    .on("postgres_changes", { event: "*", schema: "public", table: "proveedores_adm" }, r)
    .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, r)
    .subscribe();
}

async function entrar(session) {
  estado.userId = session.user.id;
  $("#loginView").hidden = true; $("#appView").hidden = false;
  facturas.init(); usuarios.init({ refrescarApp: refrescarTodo });
  await refrescarTodo();
  escuchar();
}
function salir() {
  Object.assign(estado, { userId: null, perfil: null, esAdmin: false, perfiles: [], names: {} });
  facturas.limpiar();
  if (editando) { editando = false; if (sortable) { sortable.destroy(); sortable = null; } $("#persBar").hidden = false; $("#persEdit").hidden = true; }
  cerrarMenu();
  if (canal) { sb.removeChannel(canal); canal = null; }
  $("#appView").hidden = true; $("#loginView").hidden = false; $("#l-pass").value = "";
}

/* ---------- inicio ---------- */
if (!sb) { $("#cfgBanner").hidden = false; $("#loginView").hidden = false; }
else {
  let actual; // undefined hasta el primer evento
  sb.auth.onAuthStateChange((event, session) => {
    const id = session && session.user ? session.user.id : null;
    if (id === actual) return; actual = id;
    setTimeout(() => { id ? entrar(session) : salir(); }, 0);
  });
}

/* ---------- instalar como app ---------- */
let promptInstalar = null;
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); promptInstalar = e; if (!store.get("rf-noinstalar")) $("#installBanner").hidden = false; });
if (esIOS && !standalone && !store.get("rf-noinstalar")) {
  $("#installText").innerHTML = "Para instalarla: tocá <b>Compartir</b> ⬆️ y después <b>“Agregar a inicio”</b>.";
  $("#installBtn").hidden = true; $("#installBanner").hidden = false;
}
$("#installBtn").addEventListener("click", async () => { if (!promptInstalar) return; promptInstalar.prompt(); await promptInstalar.userChoice; promptInstalar = null; $("#installBanner").hidden = true; });
$("#installClose").addEventListener("click", () => { store.set("rf-noinstalar", "1"); $("#installBanner").hidden = true; });
/* ---------- actualizaciones: aviso + botón ⟳ ---------- */
let swEsperando = null, actualizando = false;
function hayActualizacion(sw) {
  swEsperando = sw;
  document.querySelectorAll(".updBtn").forEach(b => b.hidden = false);
  $("#updBar").hidden = false;
}
function actualizar() {
  if (!swEsperando) { location.reload(); return; }
  actualizando = true;
  document.querySelectorAll(".updBtn, #updNow").forEach(b => b.disabled = true);
  $("#updText").textContent = "Actualizando…";
  swEsperando.postMessage("actualizar");
}
document.querySelectorAll(".updBtn").forEach(b => b.addEventListener("click", actualizar));
$("#updNow").addEventListener("click", actualizar);
$("#updLater").addEventListener("click", () => { $("#updBar").hidden = true; });

if ("serviceWorker" in navigator) {
  let recargando = false;
  // Solo recarga cuando el usuario tocó "Actualizar" (no en la primera instalación)
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (actualizando && !recargando) { recargando = true; location.reload(); } });
  navigator.serviceWorker.register("sw.js").then(reg => {
    const vigilar = sw => sw.addEventListener("statechange", () => {
      if (sw.state === "installed" && navigator.serviceWorker.controller) hayActualizacion(sw);
    });
    if (reg.waiting && navigator.serviceWorker.controller) hayActualizacion(reg.waiting);
    if (reg.installing) vigilar(reg.installing);
    reg.addEventListener("updatefound", () => vigilar(reg.installing));
    const buscar = () => reg.update().catch(() => {});
    setInterval(buscar, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") buscar(); });
  }).catch(() => {});
}
