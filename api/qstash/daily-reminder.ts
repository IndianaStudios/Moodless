import { VercelRequest, VercelResponse } from '@vercel/node';
import { Receiver } from '@upstash/qstash';
import { getFirebaseAdmin } from '../_utils/verifyAuth.js';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';

async function runReminderTask(res: VercelResponse) {
    const adminApp = getFirebaseAdmin();
    const db = getFirestore(adminApp);
    const messaging = getMessaging(adminApp);

    // Solo se leen perfiles que han consentido recibir recordatorios; así la
    // tarea no escanea toda la colección de usuarios en cada ejecución.
    const usersSnapshot = await db.collection('users')
        .where('preferences.notificationsEnabled', '==', true)
        .select('fcmTokens', 'timeZone')
        .get();
    const now = new Date();
    const today = now.toISOString().split('T')[0];

    let notificationsSent = 0;
    let errorsCount = 0;
    let skippedDuplicates = 0;
    const invalidTokens: string[] = [];

    for (const userDoc of usersSnapshot.docs) {
        const userData = userDoc.data();
        const userId = userDoc.id;

        const fcmTokens = userData.fcmTokens as string[] | undefined;
        const timeZone = userData.timeZone || 'UTC';

        if (!fcmTokens || fcmTokens.length === 0) {
            continue;
        }

        let userHour = 0;
        try {
            const formatter = new Intl.DateTimeFormat('en-US', {
                timeZone,
                hour: 'numeric',
                hour12: false
            });
            userHour = parseInt(formatter.format(now), 10);
        } catch (tzError) {
            console.warn(`Timezone inválida para usuario ${userId}: ${timeZone}`);
            continue;
        }

        if (userHour !== 14 && userHour !== 20) {
            continue;
        }

        // El usuario ya registro hoy: no insistimos.
        const entriesSnapshot = await db.collection(`users/${userId}/entries`)
            .where('date', '==', today)
            .limit(1)
            .get();

        if (!entriesSnapshot.empty) {
            continue;
        }

        // Idempotencia: la marca se crea ANTES de enviar, para que un
        // reintento de QStash o dos ejecuciones solapadas (cambio de hora,
        // horario de verano) no dupliquen la notificacion. Si el envio
        // falla, se borra la marca: es preferible reintentar que no avisar.
        const markerId = `${userId}_${today}_${userHour}`;
        const markerRef = db.collection('reminder_log').doc(markerId);
        try {
            await markerRef.create({
                uid: userId,
                date: today,
                hour: userHour,
                timeZone,
                sentAt: now.toISOString(),
            });
        } catch (markerError: any) {
            if (markerError?.code === 6 || markerError?.code === 'already-exists') {
                skippedDuplicates++;
                continue;
            }
            // Si la marca falla por otra causa, seguimos: es preferible enviar
            // de mas que no enviar.
            console.warn(`[daily-reminder] No se pudo marcar ${markerId}: ${markerError?.message}`);
        }

        try {
            const response = await messaging.sendEachForMulticast({
                notification: {
                    title: 'Tu Diario Moodless te espera',
                    body: 'Tómate un minuto para registrar cómo te sientes hoy. 🌈',
                },
                webpush: {
                    notification: {
                        icon: 'https://moodless.vercel.app/logo.jpg',
                        badge: 'https://moodless.vercel.app/badge.png',
                    },
                    fcmOptions: {
                        link: 'https://moodless.vercel.app/'
                    }
                },
                android: {
                    notification: {
                        icon: 'https://moodless.vercel.app/logo.jpg',
                        color: '#0f172a'
                    }
                },
                tokens: fcmTokens,
            });

            notificationsSent += response.successCount;
            if (response.failureCount > 0) {
                errorsCount += response.failureCount;
                // Limpieza de tokens caducados: si el dispositivo ya no
                // registra el token, FCM lo dice. Retirarlo evita que se
                // acumulen errores de entrega y que el recordatorio deje
                // de funcionar para ese usuario.
                response.responses.forEach((r, i) => {
                    const code = r.error?.code;
                    const token = fcmTokens[i];
                    if (token && (code === 'messaging/registration-token-not-registered'
                        || code === 'messaging/invalid-registration-token')) {
                        invalidTokens.push(token);
                    }
                });
            }
        } catch (sendError: any) {
            errorsCount++;
            console.error(`Error sending to user ${userId}:`, sendError.message);
            // El envio fallo: se retira la marca para que un reintento pueda
            // volver a intentarlo.
            try {
                await markerRef.delete();
            } catch {
                /* noop */
            }
        }
    }

    // Retira los tokens invalidos de los perfiles afectados.
    if (invalidTokens.length > 0) {
        try {
            const invalidSet = new Set(invalidTokens);
            const affected = usersSnapshot.docs.filter((d: any) =>
                ((d.data()?.fcmTokens as string[] | undefined) || []).some((t) => invalidSet.has(t))
            );
            for (const d of affected) {
                const current = (d.data()?.fcmTokens as string[] | undefined) || [];
                const kept = current.filter((t) => !invalidSet.has(t));
                await db.collection('users').doc(d.id).update({ fcmTokens: kept });
            }
            console.log(`[daily-reminder] Tokens invalidos retirados: ${invalidTokens.length}`);
        } catch (cleanupError: any) {
            console.warn('[daily-reminder] No se pudieron limpiar tokens:', cleanupError?.message);
        }
    }

    return res.status(200).json({
        success: true,
        notificationsSent,
        errors: errorsCount,
        skippedDuplicates,
        usersScanned: usersSnapshot.size,
    });
}

export const config = {
    api: {
        bodyParser: false,
    },
};

async function getRawBody(req: VercelRequest): Promise<string> {
    return new Promise((resolve, reject) => {
        let body = '';
        req.on('data', (chunk) => {
            body += chunk.toString();
        });
        req.on('end', () => {
            resolve(body);
        });
        req.on('error', reject);
    });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    // --- 1. Verificar que la petición viene de QStash ---
    const signature = req.headers['upstash-signature'] as string;
    if (!signature) {
        console.error('daily-reminder: Missing upstash-signature header');
        return res.status(401).json({ error: 'Missing Upstash Signature' });
    }

    const currentKey = process.env.QSTASH_CURRENT_SIGNING_KEY;
    const nextKey = process.env.QSTASH_NEXT_SIGNING_KEY;

    if (!currentKey || !nextKey) {
        console.error('daily-reminder: QSTASH_CURRENT_SIGNING_KEY or QSTASH_NEXT_SIGNING_KEY not set in env vars!');
        return res.status(500).json({ error: 'Server misconfiguration: QStash signing keys missing' });
    }

    // --- 2. Leer body crudo para verificación exacta ---
    let bodyForVerification = '';
    try {
        bodyForVerification = await getRawBody(req);
    } catch (e: any) {
        console.error('daily-reminder: Error reading raw body', e.message);
        return res.status(500).json({ error: 'Failed to read request body' });
    }

    // --- 3. Verificar firma ---
    try {
        const receiver = new Receiver({ currentSigningKey: currentKey, nextSigningKey: nextKey });
        const url = `https://${req.headers.host}/api/qstash/daily-reminder`;

        console.log(`daily-reminder: Verifying signature. URL=${url}, bodyLength=${bodyForVerification.length}`);

        await receiver.verify({
            signature,
            body: bodyForVerification,
            url,
        });

        console.log('daily-reminder: Signature verified OK. Running task...');
    } catch (verifyErr: any) {
        console.error('daily-reminder: Signature verification failed:', verifyErr.message);
        return res.status(401).json({ error: 'Invalid QStash signature' });
    }

    // --- 4. Ejecutar tarea ---
    try {
        return await runReminderTask(res);
    } catch (taskErr: any) {
        console.error('daily-reminder: Task execution failed:', taskErr.message);
        return res.status(500).json({ error: taskErr.message });
    }
}
