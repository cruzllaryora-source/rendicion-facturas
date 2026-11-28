# Rendición de Facturas — app para celular (PWA + Supabase)

Es la misma app que armaste en el chat (cargar factura, pendientes ADM, rendiciones, configuración),
pero ahora funciona por fuera de Claude:

- **Datos y fotos** → en tu proyecto de **Supabase** (base de datos + almacenamiento privado).
- **Usuarios** → cada persona entra con **email y contraseña**.
- **Lectura automática de la foto** → una función de Supabase que usa la API de Claude (opcional).
- **Página web** → publicada gratis en **GitHub Pages** e **instalable** en iPhone y Android.

Roles (igual que antes):
- **Dueña**: la **primera cuenta que se crea** queda como dueña. Ve todo, asigna locales y ADM, edita proveedores.
- **ADM**: ve todos los locales y marca pagos.
- **Encargado**: solo ve y carga lo de su local.

---

## Paso 1 — Supabase: crear las tablas (5 min)

1. Entrá a [supabase.com](https://supabase.com) → tu proyecto (o **New project**).
2. Menú izquierdo → **SQL Editor** → **New query**.
3. Abrí el archivo `supabase/schema.sql`, copiá **todo**, pegalo y tocá **Run**.
   Tiene que decir *Success*.
4. Menú → **Authentication** → **Sign In / Providers** → **Email**:
   - Para empezar fácil, **desactivá "Confirm email"** (así los empleados entran apenas crean la cuenta).
     Si lo dejás activado, cada uno tiene que confirmar desde su correo.
5. Menú → **Authentication** → **URL Configuration** → en **Site URL** poné el link de GitHub Pages
   (lo obtenés en el Paso 3). Sirve para el email de "Olvidé mi contraseña".

## Paso 2 — Conectar la app con tu Supabase

1. En Supabase → **Project Settings** → **API** (o el botón **Connect**).
2. Copiá **Project URL** y la clave **anon / publishable**.
3. Abrí `config.js` y reemplazá los dos valores.
   ⚠️ Nunca pongas la clave `service_role` / `secret`: esa es privada.

## Paso 3 — Publicar en GitHub Pages

1. En GitHub → **New repository** → nombre `rendicion-facturas` → **Public** → *Create*.
2. **Add file → Upload files** → arrastrá **todo el contenido** de esta carpeta
   (incluidas las carpetas `icons` y `supabase`) → **Commit changes**.
3. **Settings → Pages** → *Branch*: `main`, carpeta `/ (root)` → **Save**.
4. En 1–2 minutos la app queda en: `https://TU-USUARIO.github.io/rendicion-facturas/`

## Paso 4 — Crear las cuentas

1. **Vos primero**: abrí el link → **Crear cuenta nueva** → quedás como **dueña**.
2. Pasale el link a cada encargado y a ADM; cada uno crea su cuenta.
3. En la pestaña **Configuración** aparecen todos: asigná el **local** de cada encargado
   y marcá **Es de ADM** a quien corresponda.
4. Cargá ahí también los **proveedores que suele pagar ADM**.

## Paso 5 — Instalarla en el celular

- **iPhone** (Safari): abrí el link → botón **Compartir** ⬆️ → **Agregar a inicio**.
- **Android** (Chrome): abrí el link → botón **Instalar** que aparece en la app, o menú ⋮ → **Instalar aplicación**.

---

## Paso 6 (opcional) — Lectura automática de la foto con IA

Sin este paso la app funciona igual: los datos se cargan a mano y la factura queda marcada
*"sin verificar"*. Con este paso, la app lee sola proveedor, número, fecha y total, y avisa si algo no coincide.

Necesitás una **API key de Anthropic** (se paga por uso: [console.anthropic.com](https://console.anthropic.com)).

1. Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Nombre: **`leer-factura`** (exacto).
3. Borrá el código de ejemplo, pegá el contenido de `supabase/functions/leer-factura/index.ts` → **Deploy**.
4. Supabase → **Edge Functions** → **Secrets** → agregá:
   - Nombre: `ANTHROPIC_API_KEY`  Valor: tu clave de Anthropic.

La función solo responde a usuarios con sesión iniciada en tu app. Usa el modelo `claude-opus-5-5`
con esfuerzo bajo para que sea rápido; si querés abaratar, se puede cambiar a `claude-haiku-5-5`
en la línea `model:` del archivo.

---

## Cuando cambies algo

Subí los archivos modificados a GitHub y cambiá `VERSION` en `sw.js` (ej. `v3`)
para que los celulares tomen la versión nueva.

## Probar en la PC

```powershell
powershell -ExecutionPolicy Bypass -File serve.ps1
```
y abrí http://localhost:5173

## Archivos

| Archivo | Qué es |
|---|---|
| `index.html` | Pantallas y diseño (el tuyo) + pantalla de login |
| `app.js` | Lógica de la app, conectada a Supabase |
| `config.js` | URL y clave pública de tu Supabase |
| `manifest.webmanifest`, `sw.js`, `icons/` | Lo que la hace instalable como app |
| `supabase/schema.sql` | Tablas, permisos por rol y almacenamiento de fotos |
| `supabase/functions/leer-factura/` | Función que lee la foto con IA |
