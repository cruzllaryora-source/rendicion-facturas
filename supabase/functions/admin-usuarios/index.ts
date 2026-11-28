// Supabase Edge Function: gestión de usuarios (solo administradores).
// Acciones: crear, password, activo.
// Usa la clave de servicio que Supabase pone sola en las funciones (nunca llega a la página).
import { createClient } from "npm:@supabase/supabase-js@2";

const DOMINIO = "usuarios.rendicion.local"; // los usuarios entran con "usuario", no con email
const LOCALES = ["RECTA", "DONATO", "DOCTA", "RUTA 20", "YRIGOYEN", "LIBERTADOR", "7 SOLES"];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const okPassword = (p: unknown) => typeof p === "string" && p.length >= 6 && p.length <= 72;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  // 1) ¿Quién llama? Tiene que ser un administrador activo.
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: quien, error: errQuien } = await admin.auth.getUser(token);
  if (errQuien || !quien?.user) return json({ error: "Sesión inválida. Volvé a entrar." }, 401);
  const { data: yo } = await admin.from("profiles").select("rol, activo").eq("id", quien.user.id).single();
  if (!yo || yo.rol !== "administrador" || !yo.activo) return json({ error: "Solo un administrador puede hacer esto." }, 403);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Pedido inválido" }, 400); }

  try {
    switch (body.accion) {
      case "crear": {
        const nombre = String(body.nombre || "").trim();
        const apellido = String(body.apellido || "").trim();
        const usuario = String(body.usuario || "").trim().toLowerCase();
        const rol = body.rol === "administrador" ? "administrador" : "operador";
        const local = LOCALES.includes(body.local) ? body.local : null;
        if (!nombre || !apellido) return json({ error: "Falta nombre o apellido." }, 400);
        if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) return json({ error: "El usuario debe tener de 3 a 30 letras, números, punto, guion o guion bajo, sin espacios." }, 400);
        if (!okPassword(body.password)) return json({ error: "La contraseña debe tener al menos 6 caracteres." }, 400);

        const { data: existe } = await admin.from("profiles").select("id").eq("usuario", usuario).maybeSingle();
        if (existe) return json({ error: "Ya existe un usuario con ese nombre de usuario." }, 409);

        const { data, error } = await admin.auth.admin.createUser({
          email: usuario + "@" + DOMINIO,
          password: body.password,
          email_confirm: true,
          user_metadata: { nombre, apellido, usuario, rol, local },
        });
        if (error) return json({ error: "No se pudo crear: " + error.message }, 400);
        // Por las dudas, dejamos el perfil exactamente como se pidió
        await admin.from("profiles").update({ nombre, apellido, usuario, rol, local }).eq("id", data.user.id);
        return json({ ok: true, id: data.user.id });
      }

      case "password": {
        if (!body.id) return json({ error: "Falta el usuario." }, 400);
        if (!okPassword(body.password)) return json({ error: "La contraseña debe tener al menos 6 caracteres." }, 400);
        const { error } = await admin.auth.admin.updateUserById(body.id, { password: body.password });
        if (error) return json({ error: "No se pudo cambiar: " + error.message }, 400);
        return json({ ok: true });
      }

      case "activo": {
        if (!body.id) return json({ error: "Falta el usuario." }, 400);
        if (body.id === quien.user.id) return json({ error: "No podés desactivarte a vos mismo." }, 400);
        const activo = !!body.activo;
        const { error } = await admin.auth.admin.updateUserById(body.id, { ban_duration: activo ? "none" : "876000h" });
        if (error) return json({ error: "No se pudo cambiar: " + error.message }, 400);
        await admin.from("profiles").update({ activo }).eq("id", body.id);
        return json({ ok: true });
      }

      default:
        return json({ error: "Acción desconocida" }, 400);
    }
  } catch (e) {
    console.error(e);
    return json({ error: "Error interno" }, 500);
  }
});
