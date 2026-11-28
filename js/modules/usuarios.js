// Módulo: Usuarios (solo administradores)
import { sb, estado, $, esc, toast, LOCALES, ROLES, nombreCompleto, llamarAdmin } from "../core.js";

export const meta = { id: "usuarios", titulo: "Usuarios", icono: "👥",
  descripcion: "Crear usuarios, asignar rol y local, cambiar contraseñas.", visible: () => estado.esAdmin };

let refrescarApp = () => {};
const opcionesLocal = sel => '<option value="">Sin local</option>' + LOCALES.map(l => '<option' + (l === sel ? ' selected' : '') + '>' + l + '</option>').join("");
const opcionesRol = sel => Object.entries(ROLES).map(([k, v]) => '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + v + '</option>').join("");

export function mostrar() {}

let iniciado = false;
export function init(opts = {}) {
  if (iniciado) return; iniciado = true;
  refrescarApp = opts.refrescarApp || refrescarApp;
  $("#u-local").innerHTML = opcionesLocal("");
  $("#u-rol").innerHTML = opcionesRol("operador");
  $("#u-rol").addEventListener("change", e => { $("#u-localBox").hidden = e.target.value !== "operador"; });
  $("#u-generar").addEventListener("click", () => { const p = generarPassword(); $("#u-pass").value = p; $("#u-pass").type = "text"; });
  $("#u-ver").addEventListener("click", () => { const i = $("#u-pass"); i.type = i.type === "password" ? "text" : "password"; });
  $("#u-usuario").addEventListener("input", e => { e.target.value = e.target.value.toLowerCase().replace(/\s+/g, ""); });
  $("#u-form").addEventListener("submit", crear);

  $("#u-tabla").addEventListener("click", accionTabla);
  $("#e-form").addEventListener("submit", guardarEdicion);
  $("#e-cancelar").addEventListener("click", () => $("#editDialog").close());
  $("#e-rol").addEventListener("change", e => { $("#e-localBox").hidden = e.target.value !== "operador"; });
  $("#p-form").addEventListener("submit", cambiarPassword);
  $("#p-cancelar").addEventListener("click", () => $("#passDialog").close());
  $("#p-generar").addEventListener("click", () => { $("#p-pass").value = generarPassword(); $("#p-pass").type = "text"; });
}

function generarPassword() {
  const letras = "abcdefghjkmnpqrstuvwxyz", nums = "23456789";
  const r = s => s[crypto.getRandomValues(new Uint32Array(1))[0] % s.length];
  let p = ""; for (let i = 0; i < 5; i++) p += r(letras); for (let i = 0; i < 3; i++) p += r(nums);
  return p.charAt(0).toUpperCase() + p.slice(1);
}

export function render() {
  const lista = estado.perfiles.slice().sort((a, b) => (b.activo - a.activo) || (a.rol === b.rol ? nombreCompleto(a).localeCompare(nombreCompleto(b)) : a.rol === "administrador" ? -1 : 1));
  $("#u-resumen").textContent = lista.filter(p => p.activo).length + " activos · " + lista.filter(p => !p.activo).length + " desactivados";
  $("#u-tabla").innerHTML = '<table><thead><tr><th>Nombre</th><th>Usuario</th><th>Rol</th><th>Local</th><th>Estado</th><th></th></tr></thead><tbody>' +
    lista.map(p => {
      const yo = p.id === estado.userId;
      return '<tr' + (p.activo ? '' : ' class="inactivo"') + '><td><strong>' + esc(nombreCompleto(p) || "—") + '</strong>' + (yo ? ' <span class="muted">(vos)</span>' : '') + '</td>' +
        '<td>' + esc(p.usuario || "") + '</td>' +
        '<td><span class="pill ' + (p.rol === "administrador" ? "rol-admin" : "rol-op") + '">' + esc(ROLES[p.rol] || p.rol) + '</span></td>' +
        '<td>' + esc(p.rol === "operador" ? (p.local || "Sin local") : "Todos") + '</td>' +
        '<td>' + (p.activo ? '<span class="pill caja">Activo</span>' : '<span class="pill alerta">Desactivado</span>') + '</td>' +
        '<td class="acc"><button class="btn small ghost" data-edit="' + p.id + '" type="button">Editar</button> ' +
        '<button class="btn small ghost" data-pass="' + p.id + '" type="button">Contraseña</button>' +
        (yo ? '' : ' <button class="btn small ghost" data-activo="' + p.id + '" data-valor="' + (p.activo ? '0' : '1') + '" type="button">' + (p.activo ? 'Desactivar' : 'Activar') + '</button>') +
        '</td></tr>';
    }).join("") + '</tbody></table>';
}

async function crear(e) {
  e.preventDefault();
  const msg = $("#u-msg"); msg.textContent = ""; msg.style.color = "";
  const datos = {
    nombre: $("#u-nombre").value.trim(), apellido: $("#u-apellido").value.trim(),
    usuario: $("#u-usuario").value.trim().toLowerCase(), password: $("#u-pass").value,
    rol: $("#u-rol").value, local: $("#u-rol").value === "operador" ? $("#u-local").value : "",
  };
  const bad = t => { msg.textContent = t; msg.style.color = "var(--bad)"; };
  if (!datos.nombre || !datos.apellido) return bad("Completá nombre y apellido.");
  if (!/^[a-z0-9._-]{3,30}$/.test(datos.usuario)) return bad("El usuario debe tener de 3 a 30 letras o números, sin espacios (podés usar punto o guion).");
  if (datos.password.length < 6) return bad("La contraseña debe tener al menos 6 caracteres.");
  const btn = $("#u-crear"); btn.disabled = true; btn.textContent = "Creando…";
  try {
    await llamarAdmin("crear", datos);
    msg.style.color = "var(--ok)";
    msg.textContent = "Usuario creado. Pasale estos datos: usuario “" + datos.usuario + "” y la contraseña que pusiste.";
    $("#u-form").reset(); $("#u-pass").type = "password"; $("#u-localBox").hidden = false;
    await refrescarApp();
  } catch (err) { bad(err.message); }
  finally { btn.disabled = false; btn.textContent = "Crear usuario"; }
}

async function accionTabla(e) {
  const t = e.target;
  const p = estado.perfiles.find(x => x.id === (t.dataset.edit || t.dataset.pass || t.dataset.activo));
  if (!p) return;
  if (t.dataset.edit) {
    $("#e-id").value = p.id; $("#e-nombre").value = p.nombre || ""; $("#e-apellido").value = p.apellido || "";
    $("#e-usuario").textContent = p.usuario || "";
    $("#e-rol").innerHTML = opcionesRol(p.rol); $("#e-rol").disabled = p.id === estado.userId;
    $("#e-local").innerHTML = opcionesLocal(p.local || ""); $("#e-localBox").hidden = p.rol !== "operador";
    $("#e-msg").textContent = "";
    $("#editDialog").showModal();
  } else if (t.dataset.pass) {
    $("#p-id").value = p.id; $("#p-quien").textContent = nombreCompleto(p) + " (" + (p.usuario || "") + ")";
    $("#p-pass").value = ""; $("#p-pass").type = "password"; $("#p-msg").textContent = "";
    $("#passDialog").showModal();
  } else if (t.dataset.activo) {
    const activar = t.dataset.valor === "1";
    if (!activar && t.dataset.arm !== "1") { t.dataset.arm = "1"; t.textContent = "¿Seguro? Tocá de nuevo"; setTimeout(() => { if (t.isConnected) { t.dataset.arm = ""; t.textContent = "Desactivar"; } }, 4000); return; }
    t.disabled = true;
    try { await llamarAdmin("activo", { id: p.id, activo: activar }); toast(activar ? "Usuario activado" : "Usuario desactivado: ya no puede entrar"); await refrescarApp(); }
    catch (err) { toast(err.message); t.disabled = false; }
  }
}

async function guardarEdicion(e) {
  e.preventDefault();
  const id = $("#e-id").value, rol = $("#e-rol").value;
  const cambios = { nombre: $("#e-nombre").value.trim(), apellido: $("#e-apellido").value.trim(), local: rol === "operador" ? ($("#e-local").value || null) : null };
  if (id !== estado.userId) cambios.rol = rol;
  if (!cambios.nombre || !cambios.apellido) { $("#e-msg").textContent = "Completá nombre y apellido."; return; }
  const { error } = await sb.from("profiles").update(cambios).eq("id", id);
  if (error) { $("#e-msg").textContent = "No se pudo guardar: " + error.message; return; }
  $("#editDialog").close(); toast("Cambios guardados"); await refrescarApp();
}

async function cambiarPassword(e) {
  e.preventDefault();
  const pass = $("#p-pass").value, msg = $("#p-msg");
  if (pass.length < 6) { msg.textContent = "La contraseña debe tener al menos 6 caracteres."; return; }
  const btn = $("#p-guardar"); btn.disabled = true;
  try { await llamarAdmin("password", { id: $("#p-id").value, password: pass }); $("#passDialog").close(); toast("Contraseña cambiada. Pasásela a la persona."); }
  catch (err) { msg.textContent = err.message; }
  finally { btn.disabled = false; }
}
