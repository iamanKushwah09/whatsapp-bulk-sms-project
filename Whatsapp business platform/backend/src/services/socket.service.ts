import http from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { configManager } from '../config/configManager';

let io: SocketIOServer | null = null;

/**
 * Initialize Socket.IO on the HTTP server and authenticate connections with JWT.
 */
export function initSocketServer(httpServer: http.Server): SocketIOServer {
  const cfg = configManager.getConfig();
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: cfg.CORS_ORIGIN || '*',
      methods: ['GET', 'POST']
    }
  });

  io.use((socket: Socket, next) => {
    try {
      const token =
        (socket.handshake.auth?.token as string) ||
        (socket.handshake.headers?.authorization?.replace('Bearer ', '') as string);

      if (!token) {
        return next(new Error('Authentication token missing'));
      }

      const secret = process.env.JWT_SECRET || 'wa_cloud_standalone_super_secure_jwt_key_2026';
      const decoded = jwt.verify(token, secret) as any;
      (socket as any).userId = decoded.id;
      next();
    } catch {
      next(new Error('Invalid or expired authentication token'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const userId = (socket as any).userId;
    if (userId) {
      socket.join(`user:${userId}`);
    }
  });

  console.log('[Socket.IO] Real-time Live Inbox server initialized.');
  return io;
}

/**
 * Emit a real-time event to all connected browser/app sessions for a user.
 */
export function emitToUser(userId: number, event: string, payload: any): void {
  if (!io || !userId) return;
  io.to(`user:${userId}`).emit(event, payload);
}
