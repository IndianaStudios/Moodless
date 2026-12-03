#!/usr/bin/env node
/**
 * Descarga los archivos del modelo Phonon 40M Multilingual desde HuggingFace
 * usando el token HF configurado en .env (VITE_HF_TOKEN).
 *
 * Uso: node scripts/download-phonon-model.mjs
 */
import { readFileSync, existsSync, mkdirSync } from 'fs';
import { writeFile } from 'fs/promises';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT_DIR = resolve(ROOT, 'public/models/phonon-40m');

// Leer token de .env
function getToken() {
  const envPath = resolve(ROOT, '.env');
  if (!existsSync(envPath)) {
    console.error('❌ No se encontró .env en la raíz del proyecto');
    process.exit(1);
  }
  const env = readFileSync(envPath, 'utf8');
  const match = env.match(/^VITE_HF_TOKEN=(.+)$/m);
  if (!match || !match[1].trim()) {
    console.error('❌ VITE_HF_TOKEN no está configurado en .env');
    process.exit(1);
  }
  return match[1].trim();
}

const REPO = 'gradium/phonon-40m-multilingual';
const FILES = ['config.json', 'tokenizer.json', 'model.q8.gguf'];

async function downloadFile(file, token) {
  const url = `https://huggingface.co/${REPO}/resolve/main/${file}`;
  const outPath = resolve(OUT_DIR, file);

  if (existsSync(outPath)) {
    console.log(`✅ ${file} ya existe, omitiendo`);
    return;
  }

  console.log(`⬇️  Descargando ${file}...`);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    redirect: 'follow',
  });

  if (!res.ok) {
    console.error(`❌ Error descargando ${file}: HTTP ${res.status} ${res.statusText}`);
    if (res.status === 401 || res.status === 403) {
      console.error('   → Asegúrate de haber aceptado los términos en:');
      console.error(`   → https://huggingface.co/${REPO}`);
    }
    process.exit(1);
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  await writeFile(outPath, buffer);
  const sizeMB = (buffer.length / (1024 * 1024)).toFixed(1);
  console.log(`✅ ${file} descargado (${sizeMB} MB)`);
}

async function main() {
  const token = getToken();
  console.log(`🔑 Token HF detectado (${token.slice(0, 6)}...)`);
  console.log(`📁 Destino: ${OUT_DIR}\n`);

  mkdirSync(OUT_DIR, { recursive: true });

  for (const file of FILES) {
    await downloadFile(file, token);
  }

  console.log('\n🎉 Modelo Phonon 40M Multilingual descargado correctamente.');
  console.log('   Los archivos se sirven desde /models/phonon-40m/ en desarrollo y producción.');
}

main().catch((err) => {
  console.error('Error fatal:', err);
  process.exit(1);
});
