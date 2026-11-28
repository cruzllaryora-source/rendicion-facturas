// Supabase Edge Function: lee la foto de una factura con Claude y devuelve los datos.
// Requiere el secreto ANTHROPIC_API_KEY (ver README).
// Solo usuarios con sesión iniciada pueden llamarla (Supabase verifica el token).
import Anthropic from "npm:@anthropic-ai/sdk";

const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const PROMPT = `Sos un asistente que lee comprobantes de compra argentinos (facturas A/B/C, remitos, tickets) para una carnicería.
Mirá la foto y completá los campos.
Reglas: "legible" es false si la foto está borrosa, cortada, muy oscura, torcida al punto de no leerse, o si NO se puede leer con seguridad el número de comprobante o el importe TOTAL. "motivo" explica en pocas palabras para el empleado por qué no es legible (vacío si es legible). "total" es el importe total final a pagar (no el subtotal ni el IVA), como número. "tipoComp" es uno de: Factura A, Factura B, Factura C, Remito, Ticket, Otro. "nro" es punto de venta y número, ej 0003-00012345. Fechas en formato AAAA-MM-DD. Si la imagen no es un comprobante, esComprobante=false y legible=false. No inventes datos: lo que no se lea con seguridad va en null.`;

const nullable = (type: string) => ({ type: [type, "null"] });
const SCHEMA = {
  type: "object",
  properties: {
    legible: { type: "boolean" },
    motivo: { type: "string" },
    esComprobante: { type: "boolean" },
    proveedor: nullable("string"),
    tipoComp: nullable("string"), // Factura A | Factura B | Factura C | Remito | Ticket | Otro
    nro: nullable("string"),
    fecha: nullable("string"),
    total: nullable("number"),
    vence: nullable("string"),
  },
  required: ["legible", "motivo", "esComprobante", "proveedor", "tipoComp", "nro", "fecha", "total", "vence"],
  additionalProperties: false,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "metodo" }, 405);

  let image: string, mediaType: string;
  try {
    ({ image, mediaType } = await req.json());
  } catch {
    return json({ error: "pedido_invalido" }, 400);
  }
  if (!image || !["image/jpeg", "image/png", "image/webp"].includes(mediaType)) {
    return json({ error: "imagen_invalida" }, 400);
  }

  try {
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: image } },
          { type: "text", text: PROMPT },
        ],
      }],
    } as any);

    if (response.stop_reason === "refusal") {
      return json({ legible: false, motivo: "No se pudo analizar esta imagen", esComprobante: false });
    }
    const text = response.content.find((b: any) => b.type === "text") as any;
    if (!text) return json({ error: "sin_respuesta" }, 502);
    return json(JSON.parse(text.text));
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return json({ error: "rate_limited" }, 429);
    if (err instanceof Anthropic.APIError) {
      console.error("Anthropic", err.status, err.message);
      return json({ error: "api" }, 502);
    }
    console.error(err);
    return json({ error: "interno" }, 500);
  }
});
