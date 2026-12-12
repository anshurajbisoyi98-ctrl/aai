import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { sha256 } from './crypto.ts';
import type { Deps } from './http/context.ts';
import type { EscalationNotice, Notifier } from './notifier.ts';

/** Roles that see every escalation live (aggregate oversight, never public). */
const OVERSIGHT_ROLES: readonly string[] = ['ADMINISTRATOR', 'MEDICAL_SUPERINTENDENT', 'SYSADMIN'];

/**
 * Live updates for staff screens (and, from M2, public boards). Staff sockets authenticate
 * with their session token and join a room per staff id. Clients fall back to polling.
 */
export function attachRealtime(
  httpServer: HttpServer,
  deps: Deps,
): { io: Server; notifier: Notifier } {
  const io = new Server(httpServer, {
    cors: { origin: deps.config.WEB_ORIGIN },
    transports: ['websocket', 'polling'],
  });

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string') return next(); // anonymous: public channels only
    const session = await deps.db.staffSession.findUnique({
      where: { tokenHash: sha256(token) },
      include: { staff: { select: { loginRole: true } } },
    });
    if (!session || session.endedAt !== null) return next(new Error('UNAUTHENTICATED'));
    socket.data.staffId = session.staffId;
    socket.data.oversight = OVERSIGHT_ROLES.includes(session.staff.loginRole);
    next();
  });

  io.on('connection', (socket) => {
    if (typeof socket.data.staffId === 'string') void socket.join(`staff:${socket.data.staffId}`);
    if (socket.data.oversight === true) void socket.join('oversight');
  });

  deps.health.socketServerAttached = true;

  const notifier: Notifier = {
    async escalation(n: EscalationNotice) {
      if (n.staffId) io.to(`staff:${n.staffId}`).emit('escalation', n);
      io.to('oversight').emit('escalation', n);
    },
  };
  return { io, notifier };
}
