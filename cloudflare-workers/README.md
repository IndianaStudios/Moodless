# DEPRECADO — TTS migrado a Phonon (Gradium) on-device

> Este Worker de Cloudflare Workers AI (`@cf/deepgram/aura-2-es`) ya **no se usa**.
> La síntesis de voz se ejecuta 100% en local en el dispositivo del usuario con **Phonon (Gradium)** mediante WebAssembly/WebGPU, sin necesidad de servidores intermedios de TTS. Se conserva esta carpeta solo como referencia histórica.
>
> ---

# Cloudflare Worker: Text-to-Speech nativo con Workers AI (legacy)

Este Worker corre directamente en el Edge de Cloudflare usando el catálogo de modelos TTS de **Cloudflare Workers AI** (`@cf/deepgram/aura-2-es` o `@cf/deepgram/aura-1`).

**No requiere ninguna API key externa de OpenAI.** La inferencia se realiza 100% en la infraestructura de Cloudflare mediante el binding nativo `AI`.

---

## Despliegue en 2 minutos:

1. Entra en esta carpeta:
   ```bash
   cd cloudflare-workers
   ```

2. Inicia sesión en Cloudflare (si aún no lo has hecho):
   ```bash
   npx wrangler login
   ```

3. Despliega el Worker:
   ```bash
   npx wrangler deploy
   ```

4. Cloudflare te dará la URL pública de tu Worker (ejemplo: `https://moodless-tts-worker.<tu-subdominio>.workers.dev`).

5. En tu archivo `.env` de Moodless (o en las variables de entorno de Vercel), añade esa URL:
   ```env
   CLOUDFLARE_TTS_WORKER_URL=https://moodless-tts-worker.<tu-subdominio>.workers.dev
   ```

---

## Alternativa directa sin desplegar Worker (opcional):
Si prefieres no desplegar el Worker y hacer la llamada directa desde la API de Vercel a Cloudflare, puedes colocar en tu `.env`:
```env
CLOUDFLARE_API_TOKEN=tu_token_de_cloudflare
CLOUDFLARE_ACCOUNT_ID=tu_account_id_de_cloudflare
```