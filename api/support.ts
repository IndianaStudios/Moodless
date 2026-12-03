import type { VercelRequest, VercelResponse } from '@vercel/node';
import createTicket from './_handlers/create-ticket.js';
import getSupportTickets from './_handlers/get-support-tickets.js';
import sendEmail from './_handlers/send-email.js';
import sendReply from './_handlers/send-reply.js';
import sendReset from './_handlers/send-reset.js';
import sendWelcome from './_handlers/send-welcome.js';
import updateTicketStatus from './_handlers/update-ticket-status.js';

/**
 * Única Serverless Function para todo el flujo de soporte y correos.
 *
 * Las rutas públicas (/api/create-ticket, /api/send-welcome, ...) se reescriben
 * en vercel.json a /api/support?action=<nombre>, de modo que el cliente no
 * tiene que cambiar y el plan Hobby siga por debajo del límite de funciones.
 */
const routes = {
  'create-ticket': createTicket,
  'get-support-tickets': getSupportTickets,
  'send-email': sendEmail,
  'send-reply': sendReply,
  'send-reset': sendReset,
  'send-welcome': sendWelcome,
  'update-ticket-status': updateTicketStatus,
} satisfies Record<string, (req: VercelRequest, res: VercelResponse) => Promise<unknown>>;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const action = req.query.action;
  const route = typeof action === 'string'
    ? (routes as Record<string, (req: VercelRequest, res: VercelResponse) => Promise<unknown>>)[action]
    : undefined;

  if (!route) {
    return res.status(404).json({ error: 'Not found' });
  }

  return route(req, res);
}
