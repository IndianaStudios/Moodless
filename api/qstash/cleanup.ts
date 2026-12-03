import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Receiver } from '@upstash/qstash';
import { getFirebaseAdmin } from '../_utils/verifyAuth.js';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';

export const config = {
    api: {
        bodyParser: false,
    },
    // Margen para recorrer usuarios y escribir en lotes. Si se agota, QStash
    // reintenta: la tarea es idempotente (borrar lo ya borrado no falla).
    maxDuration: 60,
};

/**
 * Limpieza periodica de datos DERIVADOS (RGPD art. 5.1.e - limitacion de la
 * conservacion).
 *
 * NO se toca nunca:
 *   - users/{uid}                -> perfil y ajustes
 *   - users/{uid}/entries        -> tu diario (lo conservas hasta que lo borres)
 *   - users/{uid}/insights       -> informe de aura (se regenera)
 *   - support_tickets            -> se conservan mientras exista la cuenta
 *
 * SI se purgan automaticamente, por ser datos de trabajo que la app puede
 * recalcular y que solo existen para dar contexto a la IA:
 *   - users/{uid}/emotional_context_logs  (memoria de los chats de contexto)
 *   - users/{uid}/predictions            (predicciones a fecha)
 *   - youtube_cache                       (cache tecnica de busquedas)
 *
 * La retencion de tu diario la decides tu: esta tarea no lo toca nunca.
 */

const days = (n: number) => n * 24 * 60 * 60 * 1000;

const RETENTION = {
    contextLogsDays: Number(process.env.RETENTION_CONTEXT_LOGS_DAYS || 365),
    predictionsDays: Number(process.env.RETENTION_PREDICTIONS_DAYS || 180),
    youtubeCacheDays: Number(process.env.RETENTION_YOUTUBE_CACHE_DAYS || 30),
};

const USERS_PER_RUN = Number(process.env.CLEANUP_USERS_PER_RUN || 50);
const WRITE_BATCH_SIZE = 400;

async function getRawBody(req: VercelRequest): Promise<string> {
    return new Promise((resolve, reject) => {
        let body = '';
        req.on('data', (chunk) => { body += chunk.toString(); });
        req.on('end', () => resolve(body));
        req.on('error', reject);
    });
}

/** Borra en lotes, respeitando el limite de 500 escrituras por batch. */
async function deleteInBatches(db: any, refs: any[]): Promise<number> {
    let deleted = 0;
    for (let i = 0; i < refs.length; i += WRITE_BATCH_SIZE) {
        const chunk = refs.slice(i, i + WRITE_BATCH_SIZE);
        if (!chunk.length) continue;
        const batch = db.batch();
        for (const ref of chunk) batch.delete(ref);
        await batch.commit();
        deleted += chunk.length;
    }
    return deleted;
}

/**
 * Cursor de recorrido: sin el, la tarea leeria siempre los mismos
 * primeros N usuarios y el resto no se limpiaria nunca. Se guarda el ultimo
 * id procesado y se sigue desde ahi, dando la vuelta al llegar al final.
 */
const CURSOR_DOC = '_maintenance/cleanup_cursor';

async function getUserSlice(db: any, limit: number): Promise<{ docs: any[]; cursorId: string | null }> {
  const cursorState = await db.collection('_maintenance').doc(CURSOR_DOC).get();
  const lastId = cursorState.exists ? (cursorState.data()?.lastUserId as string | undefined) : undefined;

  let query = db.collection('users').orderBy('__name__').limit(limit);
  if (lastId) {
    // startAfter necesita el documento completo del cursor.
    const lastDoc = await db.collection('users').doc(lastId).get();
    if (lastDoc.exists) {
      query = query.startAfter(lastDoc);
    }
  }

  let snap = await query.get();
  if (snap.empty && lastId) {
    // reached the end: wrap around to the start.
    snap = await db.collection('users').orderBy('__name__').limit(limit).get();
  }

  const docs = snap.docs;
  const cursorId = docs.length ? docs[docs.length - 1].id : lastId ?? null;
  if (cursorId) {
    await db.collection('_maintenance').doc(CURSOR_DOC).set(
      { lastUserId: cursorId, updatedAt: FieldValue.serverTimestamp() },
      { merge: true }
    );
  }
  return { docs, cursorId };
}

async function runCleanup(res: VercelResponse) {
    const adminApp = getFirebaseAdmin();
    const db = getFirestore(adminApp);
    const now = Date.now();
    const stats = {
        contextLogs: 0,
        predictions: 0,
        youtubeCache: 0,
        usersScanned: 0,
    };

    // 1. Cache tecnica de YouTube (no contiene datos personales del usuario:
    //    la clave es un hash de la consulta).
    try {
        const cutoff = Timestamp.fromMillis(now - days(RETENTION.youtubeCacheDays));
        const snap = await db.collection('youtube_cache').where('timestamp', '<=', cutoff).limit(500).get();
        const refs = snap.docs.map((d: any) => d.ref);
        stats.youtubeCache = await deleteInBatches(db, refs);
    } catch (e: any) {
        console.warn('[cleanup] youtube_cache:', e?.message);
    }

    // 2. Datos derivados por usuario (recorrido paginado con cursor).
    try {
        const { docs: userDocs } = await getUserSlice(db, USERS_PER_RUN);
        stats.usersScanned = userDocs.length;

        const logCutoff = Timestamp.fromMillis(now - days(RETENTION.contextLogsDays));
        const predCutoff = new Date(now - days(RETENTION.predictionsDays)).toISOString().slice(0, 10);

        const logRefs: any[] = [];
        const predRefs: any[] = [];

        for (const userDoc of userDocs) {
            const uid = userDoc.id;

            // Registros de contexto (memoria de los chats) anteriores al plazo.
            const logs = await db.collection(`users/${uid}/emotional_context_logs`)
                .where('timestamp', '<=', logCutoff)
                .limit(200)
                .get();
            logs.docs.forEach((d: any) => logRefs.push(d.ref));

            // Predicciones: el ID del documento es la fecha (AAAA-MM-DD).
            const preds = await db.collection(`users/${uid}/predictions`)
                .where('__name__', '<=', predCutoff)
                .limit(200)
                .get();
            preds.docs.forEach((d: any) => predRefs.push(d.ref));
        }

        stats.contextLogs = await deleteInBatches(db, logRefs);
        stats.predictions = await deleteInBatches(db, predRefs);
    } catch (e: any) {
        console.error('[cleanup] user data:', e?.message);
    }

    console.log('[cleanup] done', JSON.stringify(stats));
    return res.status(200).json({ success: true, ...stats });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    // Misma verificacion de firma que el resto de tareas programadas.
    const signature = req.headers['upstash-signature'] as string;
    if (!signature) {
        console.error('cleanup: Missing upstash-signature header');
        return res.status(401).json({ error: 'Missing Upstash Signature' });
    }

    const currentKey = process.env.QSTASH_CURRENT_SIGNING_KEY;
    const nextKey = process.env.QSTASH_NEXT_SIGNING_KEY;
    if (!currentKey || !nextKey) {
        console.error('cleanup: QSTASH signing keys missing');
        return res.status(500).json({ error: 'Server misconfiguration: QStash signing keys missing' });
    }

    let bodyForVerification = '';
    try {
        bodyForVerification = await getRawBody(req);
    } catch (e: any) {
        console.error('cleanup: Error reading raw body', e.message);
        return res.status(500).json({ error: 'Failed to read request body' });
    }

    try {
        const receiver = new Receiver({ currentSigningKey: currentKey, nextSigningKey: nextKey });
        const url = `https://${req.headers.host}/api/qstash/cleanup`;
        await receiver.verify({ signature, body: bodyForVerification, url });
    } catch (verifyErr: any) {
        console.error('cleanup: Signature verification failed:', verifyErr.message);
        return res.status(401).json({ error: 'Invalid QStash signature' });
    }

    try {
        return await runCleanup(res);
    } catch (taskErr: any) {
        console.error('cleanup: Task execution failed:', taskErr.message);
        return res.status(500).json({ error: 'Cleanup failed' });
    }
}
