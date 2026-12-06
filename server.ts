import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import type { RealtimeEvent } from './src/types.js';
import { verifySessionToken } from './server/auth.js';
import { getUserById } from './server/db.js';
import { createApiApp } from './server/app.js';

function resolvePort(): number {
  const idx = process.argv.findIndex((a) => a === '--port' || a.startsWith('--port='));
  if (idx !== -1) {
    const arg = process.argv[idx];
    const val = arg.includes('=') ? arg.split('=')[1] : process.argv[idx + 1];
    const parsed = Number(val);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  const appPort = Number(process.env.APP_PORT);
  if (Number.isInteger(appPort) && appPort > 0) return appPort;
  return 3000;
}

const PORT = resolvePort();
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const authedClients = new Set<WebSocket>();

  function broadcastEvent(event: RealtimeEvent) {
    const serialized = JSON.stringify(event);
    for (const client of authedClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  }

  const app = createApiApp({ broadcastEvent });
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = request.url ? request.url.split('?')[0] : '';
    if (pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (IS_PROD) {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    let isAuthed = false;
    const authTimer = setTimeout(() => {
      if (!isAuthed && ws.readyState === WebSocket.OPEN) {
        ws.close(4001, 'Authentication required');
      }
    }, 5000);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; token?: string };
        if (msg.type === 'auth' && typeof msg.token === 'string') {
          const claims = verifySessionToken(msg.token);
          if (claims) {
            const user = getUserById(claims.uid);
            if (user && user.isActive) {
              isAuthed = true;
              clearTimeout(authTimer);
              authedClients.add(ws);
              ws.send(JSON.stringify({ type: 'auth:ok' }));
              return;
            }
          }
          ws.close(4003, 'Invalid session');
        }
      } catch {
        // Ignore malformed messages
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimer);
      authedClients.delete(ws);
    });
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CalorGrid LPG Plant server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
