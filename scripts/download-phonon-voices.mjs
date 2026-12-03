import { existsSync, mkdirSync, statSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const VOICES_DIR = resolve(ROOT, 'public/voices');

const voices = [
  { name: 'alicia-es.safetensors', id: '4701YgRXjkBcg6sL' },
  { name: 'noa-es.safetensors', id: 'b6FvJAiokjdqIti4' },
  { name: 'celia-es.safetensors', id: 'rmLBOdHrfkFym9MM' },
  { name: 'marcos-es.safetensors', id: 'jvPx8j8zLGQ3utZz' },
  { name: 'guillermo-es.safetensors', id: 'FaLVVqpFQcDOtq45' },
];

mkdirSync(VOICES_DIR, { recursive: true });

for (const v of voices) {
  const dest = resolve(VOICES_DIR, v.name);
  if (!existsSync(dest) || statSync(dest).size < 1000) {
    console.log(`⬇️ Descargando ${v.name}...`);
    const url = `https://huggingface.co/gradium/phonon-voices/resolve/main/voices/${v.id}.safetensors`;
    execSync(`curl.exe -L -s --ssl-no-revoke "${url}" -o "${dest}"`, { stdio: 'inherit' });
    console.log(`✅ ${v.name} listo (${(statSync(dest).size / 1024).toFixed(1)} KB)`);
  } else {
    console.log(`✅ ${v.name} ya existe`);
  }
}

console.log('🎉 Todas las voces españolas descargadas en public/voices/');
