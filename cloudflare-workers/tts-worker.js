/**
 * Cloudflare Worker para Text-to-Speech gratuito con Cloudflare Workers AI
 * Utiliza @cf/deepgram/aura-2-es con voces nativas de España (Castellano/Peninsular)
 */

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
        },
      });
    }

    if (request.method !== "POST") {
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405,
        headers: { "Content-Type": "application/json" },
      });
    }

    try {
      const body = await request.json();
      const text = body.text;

      if (!text || typeof text !== "string") {
        return new Response(
          JSON.stringify({ error: "Text is required" }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        );
      }

      const cleanText = text.trim().slice(0, 4000);

      // Voces Oficiales en Español de España (Peninsular):
      // - carina (femenina, España / Peninsular) - muy natural y empática
      // - diana (femenina, España / Peninsular)
      // - alvaro (masculina, España / Peninsular)
      // - nestor (masculina, España / Peninsular)
      const validVoices = ["carina", "diana", "alvaro", "nestor", "celeste", "estrella", "selena", "javier", "sirio", "aquila"];
      const speaker = validVoices.includes((body.voice || "").toLowerCase())
        ? body.voice.toLowerCase()
        : "carina";

      if (!env.AI) {
        return new Response(
          JSON.stringify({ error: "El binding env.AI no está configurado." }),
          { status: 500, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } }
        );
      }

      const audioStream = await env.AI.run("@cf/deepgram/aura-2-es", {
        text: cleanText,
        speaker,
      });

      return new Response(audioStream, {
        headers: {
          "Content-Type": "audio/mpeg",
          "Access-Control-Allow-Origin": "*",
          "Cache-Control": "public, max-age=86400",
        },
      });
    } catch (err) {
      return new Response(
        JSON.stringify({ error: err.message || "TTS Worker Error" }),
        {
          status: 500,
          headers: {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
          },
        }
      );
    }
  },
};