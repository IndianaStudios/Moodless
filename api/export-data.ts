import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getFirestore, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { getFirebaseAdmin, verifyAuth } from './_utils/verifyAuth.js';
import { checkRateLimit } from './_utils/rateLimit.js';

export const config = {
  maxDuration: 30,
};

/**
 * Exportación de datos del usuario (RGPD art. 15 acceso y art. 20
 * portabilidad).
 *
 * Devuelve un JSON legible por máquina con TODO lo que tenemos de esa
 * cuenta. Solo el titular puede exportar sus datos: la identidad se valida
 * con el token de Firebase y el uid sale del token, nunca de parámetros.
 */

/** Colecciones del usuario que forman parte de su historia. */
const USER_SUBCOLLECTIONS = [
  'entries',
  'emotional_context_logs',
  'predictions',
  'insights',
  'soundtrack',
  'health_metrics',
  'integrations',
] as const;

const serialize = (value: unknown): unknown => {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    // Timestamp / DocumentReference de Firestore.
    const anyVal = value as any;
    if (typeof anyVal.toDate === 'function') {
      try {
        return anyVal.toDate().toISOString();
      } catch {
        return String(value);
      }
    }
    if (typeof anyVal.path === 'string' && typeof anyVal.id === 'string') {
      return anyVal.path;
    }
    if (Array.isArray(value)) return value.map(serialize);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = serialize(v);
    }
    return out;
  }
  return value;
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const authUser = await verifyAuth(req);
  if (!authUser || 'error' in authUser) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  // Exportar es una operación pesada: se limita por usuario.
  const isAllowed = await checkRateLimit(`export:${authUser.uid}`, 5, 3600);
  if (!isAllowed) {
    return res.status(429).json({
      error: 'Demasiadas exportaciones seguidas. Inténtalo de nuevo en una hora.',
    });
  }

  try {
    const adminApp = getFirebaseAdmin();
    const db = getFirestore(adminApp);
    const uid = authUser.uid;

    const profileSnap = await db.collection('users').doc(uid).get();
    const profile = profileSnap.exists ? serialize(profileSnap.data()) : null;

    const data: Record<string, unknown> = {};
    for (const name of USER_SUBCOLLECTIONS) {
      const snap = await db.collection('users').doc(uid).collection(name).get();
      data[name] = snap.docs.map((d: QueryDocumentSnapshot) => ({ id: d.id, ...(serialize(d.data()) as Record<string, unknown>) }));
    }

    // Tickets de soporte: los guarda la API, no el cliente.
    const ticketsSnap = await db.collection('support_tickets').where('userId', '==', uid).get();
    const tickets = ticketsSnap.docs.map((d: QueryDocumentSnapshot) => ({
      id: d.id,
      ...(serialize(d.data()) as Record<string, unknown>),
    }));

    const exportPayload = {
      metadata: {
        generatedAt: new Date().toISOString(),
        format: 'moodless-data-export/1',
        controller: 'Moodless',
        note:
          'Exportación de los datos personales tratados por Moodless, a la que tienes ' +
          'derecho por los artículos 15 y 20 del RGPD. Incluye los datos que nos has ' +
          'facilitado, no los datos inferidos por terceros ni los registros de acceso ' +
          'a los proveedores externos.',
      },
      account: {
        uid,
        email: authUser.email ?? null,
        profile,
      },
      data,
      supportTickets: tickets,
    };

    const filename = `moodless-datos-${new Date().toISOString().slice(0, 10)}.json`;

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(JSON.stringify(exportPayload, null, 2));
  } catch (error: any) {
    console.error('[export-data] Failed to export data:', error);
    return res.status(500).json({ error: 'Unable to export account data' });
  }
}
