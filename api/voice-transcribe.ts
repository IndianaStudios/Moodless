import type { VercelRequest, VercelResponse } from '@vercel/node';
import { verifyAuth } from './_utils/verifyAuth.js';
import { checkRateLimit } from './_utils/rateLimit.js';

export const config = {
  maxDuration: 30,
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await verifyAuth(req);
  if (!user || 'error' in user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const isAllowed = await checkRateLimit(`stt:${user.uid}`, 60, 3600);
  if (!isAllowed) {
    return res.status(429).json({ error: 'Límite de transcripciones excedido. Espera unos minutos.' });
  }

  const groqApiKey = process.env.GROQ_API_KEY;
  if (!groqApiKey) {
    return res.status(500).json({ error: 'GROQ_API_KEY no configurada en el servidor' });
  }

  try {
    const { audioBase64, mimeType = 'audio/webm' } = req.body || {};

    if (!audioBase64 || typeof audioBase64 !== 'string') {
      return res.status(400).json({ error: 'audioBase64 is required' });
    }

    // Tope ANTES de decodificar: el body de Vercel esta limitado a 4.5 MB,
    // asi que un base64 mas largo no llega ni a esta funcion. El limite de
    // 3 MB de audio (~4 MB en base64) es el que impone el cliente.
    const MAX_BASE64_CHARS = 4 * 1024 * 1024;
    if (audioBase64.length > MAX_BASE64_CHARS) {
      return res.status(413).json({
        error: 'Audio demasiado largo. Graba un mensaje más corto (máx. 2 minutos).',
      });
    }

    // Convertir el base64 a Buffer y luego a Blob
    const buffer = Buffer.from(audioBase64, 'base64');
    const MAX_AUDIO_BYTES = 3 * 1024 * 1024;
    if (buffer.length > MAX_AUDIO_BYTES) {
      return res.status(413).json({
        error: 'Audio demasiado largo. Graba un mensaje más corto (máx. 2 minutos).',
      });
    }

    const blob = new Blob([buffer], { type: mimeType });
    const ext = mimeType.includes('mp4') ? 'm4a' : (mimeType.includes('wav') ? 'wav' : 'webm');

    const formData = new FormData();
    formData.append('file', blob, `recording.${ext}`);
    formData.append('model', 'whisper-large-v3-turbo');
    formData.append('language', 'es');
    formData.append('temperature', '0.2');

    const groqRes = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${groqApiKey}`,
      },
      body: formData,
    });

    if (!groqRes.ok) {
      const errText = await groqRes.text();
      console.error('[voice-transcribe] Groq Whisper error:', groqRes.status, errText);
      // Detalle solo en el log del servidor: al cliente un mensaje generico.
      return res.status(502).json({ error: 'No se pudo transcribir el audio. Inténtalo de nuevo.' });
    }

    const data = await groqRes.json();
    return res.status(200).json({
      text: (data.text || '').trim(),
    });
  } catch (err: any) {
    console.error('[voice-transcribe] Internal error:', err);
    return res.status(500).json({ error: err.message || 'Internal Server Error' });
  }
}