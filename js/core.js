// Núcleo compartido por todos los módulos: conexión, sesión y utilidades.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../config.js";

export const configurado = !SUPABASE_URL.includes("TU-PROYECTO") && !SUPABASE_ANON_KEY.includes("PEGAR");
export const sb = configurado ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

// Los usuarios entran con "usuario"; por dentro Supabase usa un email técnico.
export const DOMINIO_USUARIOS = "usuarios.rendicion.local";
// Sin distinguir mayúsculas/minúsculas ni espacios de más (ej: "Juan.Perez " = "juan.perez")
export const usuarioAEmail = u => { u = (u || "").trim().toLowerCase().replace(/\s+/g, ""); return u.includes("@") ? u : u + "@" + DOMINIO_USUARIOS; };

export const LOCALES = ["RECTA","DONATO","DOCTA","RUTA 20","YRIGOYEN","LIBERTADOR","7 SOLES"];
export const ROLES = { administrador: "Administrador", operador: "Operador" };

// Módulos que se pueden habilitar por usuario (Usuarios es solo de administradores).
// Al crear un módulo nuevo, agregarlo acá para que aparezca en la gestión de usuarios.
export const MODULOS_ASIGNABLES = [
  { id: "facturas", titulo: "Rendición de facturas" },
  { id: "pedidos",  titulo: "Toma de pedidos" },
];

// Estado de la sesión, compartido por los módulos
export const estado = { userId: null, perfil: null, esAdmin: false, perfiles: [], names: {} };

// ¿El usuario actual puede entrar a este módulo? (administradores: siempre)
export const puedeVer = id => estado.esAdmin || !!(estado.perfil && (estado.perfil.modulos || []).includes(id));
export const nombreCompleto = p => p ? [p.nombre, p.apellido].filter(Boolean).join(" ") : "";

export const $ = s => document.querySelector(s);
export const esc = s => (s == null ? "" : String(s)).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
export const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
export const fmtD = s => { if (!s) return ""; const [y, m, d] = s.split("-"); return d + "/" + m + "/" + y.slice(2); };
export const norm = s => (s || "").toString().normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
export const store = { get(k){ try { return localStorage.getItem(k); } catch(e){ return null; } }, set(k, v){ try { localStorage.setItem(k, v); } catch(e){} } };
export const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);

let toastT;
export function toast(m){ const t = $("#toast"); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 3200); }
export function status(m){ const b = $("#status"); if (!m) { b.hidden = true; return; } b.textContent = m; b.hidden = false; }

// Llama a la función segura de administración de usuarios
export async function llamarAdmin(accion, datos = {}) {
  const { data, error } = await sb.functions.invoke("admin-usuarios", { body: { accion, ...datos } });
  if (error) {
    let msg = "No se pudo completar la operación.";
    try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch (e) {}
    throw new Error(msg);
  }
  if (data && data.error) throw new Error(data.error);
  return data;
}
