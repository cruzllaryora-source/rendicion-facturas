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
  document.querySelectorAll("#modNav a").forEach(a => a.setAttribute("aria-current", a.dataset.mod === mod ? "page" : "false"));
  if (m && mod !== "inicio") m.mostrar(sub);
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", navegar);

function renderShell() {
  const visibles = MODULOS.filter(m => m.meta.visible());
  $("#modNav").innerHTML = '<a href="#/inicio" data-mod="inicio">Inicio</a>' + visibles.map(m => '<a href="#/' + m.meta.id + '" data-mod="' + m.meta.id + '">' + esc(m.meta.titulo) + '</a>').join("");
  $("#modCards").innerHTML = (visibles.length ? "" : '<div class="card empty">Todavía no tenés módulos habilitados. Pedile al administrador que te los active.</div>') + visibles.map(m => '<a class="modcard" href="#/' + m.meta.id + '"><span class="ico">' + m.meta.icono + '</span><span><strong>' + esc(m.meta.titulo) + '</strong><span class="muted">' + esc(m.meta.descripcion) + '</span></span>' +
    (m.meta.id === "facturas" && facturas.pendientesAdm() ? '<span class="badge">' + facturas.pendientesAdm() + '</span>' : '') + '</a>').join("");
  const p = estado.perfil;
  $("#who").textContent = p ? nombreCompleto(p) + " · " + (ROLES[p.rol] || p.rol) + (p.rol === "operador" && p.local ? " · " + p.local : "") : "";
  $("#hola").textContent = p ? "Hola, " + (p.nombre || "") : "";
}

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
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
