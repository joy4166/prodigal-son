import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import QRCode from 'qrcode';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  TICK_HZ,
  type ClientMessage,
  type ServerMessage,
  type SimEvent,
} from '../shared/types';
import { RoomManager } from './roomManager';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
};

interface SocketMembership {
  code: string;
  playerId: string;
}

export interface GameServerOptions {
  port?: number;
  host?: string;
  staticDir?: string;
}

function getLanUrls(port: number): { urls: string[]; primaryUrl: string } {
  const urls: string[] = [];
  const ifaces = os.networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === 'IPv4' && !entry.internal) {
        urls.push(`http://${entry.address}:${port}`);
      }
    }
  }
  const localUrl = `http://127.0.0.1:${port}`;
  if (!urls.includes(localUrl)) {
    urls.push(localUrl);
  }
  return { urls, primaryUrl: urls[0] };
}

function sendJson(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

export function createGameServer(options: GameServerOptions = {}) {
  const port = options.port ?? Number(process.env.PORT || 3000);
  const host = options.host ?? '0.0.0.0';
  const staticDir = path.resolve(options.staticDir ?? path.resolve(process.cwd(), 'dist'));

  const roomManager = new RoomManager();
  const socketToMember = new Map<WebSocket, SocketMembership>();
  const roomSockets = new Map<string, Set<WebSocket>>();

  const broadcastRoom = (code: string, events: SimEvent[] = []): void => {
    const sockets = roomSockets.get(code);
    if (!sockets || sockets.size === 0) return;
    try {
      const snapshot = roomManager.getSnapshot(code, Date.now());
      const payload = JSON.stringify({ type: 'STATE', snapshot, events } satisfies ServerMessage);
      for (const client of sockets) {
        if (client.readyState === client.OPEN) {
          client.send(payload);
        }
      }
    } catch {
      // Room may have expired
    }
  };

  const attachSocketToRoom = (ws: WebSocket, code: string, playerId: string): void => {
    const prev = socketToMember.get(ws);
    if (prev) {
      roomSockets.get(prev.code)?.delete(ws);
    }
    socketToMember.set(ws, { code, playerId });
    let set = roomSockets.get(code);
    if (!set) {
      set = new Set();
      roomSockets.set(code, set);
    }
    set.add(ws);
  };

  const httpServer = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);

      if (reqUrl.pathname === '/healthz') {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('ok');
        return;
      }

      if (reqUrl.pathname === '/api/server-info') {
        const addr = httpServer.address();
        const actualPort = typeof addr === 'object' && addr ? addr.port : port;
        const { urls, primaryUrl } = getLanUrls(actualPort);
        const roomParam = reqUrl.searchParams.get('room')?.replace(/[^A-Za-z0-9]/g, '').slice(0, 4);
        const qrTarget = roomParam ? `${primaryUrl}/?room=${roomParam}` : primaryUrl;
        const qrSvg = await QRCode.toString(qrTarget, { type: 'svg', margin: 1 });
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ port: actualPort, urls, primaryUrl, qrSvg }));
        return;
      }

      // Static asset serving (production / standalone local server)
      const relPath = reqUrl.pathname === '/' ? 'index.html' : reqUrl.pathname.replace(/^\/+/, '');
      const resolved = path.resolve(staticDir, relPath);
      if (!resolved.startsWith(staticDir)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      let targetFile = resolved;
      try {
        const stat = await fs.stat(targetFile);
        if (stat.isDirectory()) targetFile = path.join(targetFile, 'index.html');
      } catch {
        targetFile = path.join(staticDir, 'index.html');
      }

      try {
        const data = await fs.readFile(targetFile);
        const ext = path.extname(targetFile);
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' });
        res.end(data);
      } catch {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><html><body><h1>Prodigal Son Server Running</h1></body></html>');
      }
    } catch {
      res.writeHead(500);
      res.end('Internal Error');
    }
  });

  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(raw.toString('utf8')) as ClientMessage;
      } catch {
        sendJson(ws, { type: 'ERROR', code: 'BAD_JSON', message: '잘못된 요청 형식입니다.' });
        return;
      }

      try {
        const now = Date.now();
        if (msg.type === 'CREATE_ROOM') {
          const { room, player } = roomManager.createRoom(msg.nickname, now);
          attachSocketToRoom(ws, room.code, player.id);
          sendJson(ws, {
            type: 'JOINED',
            playerId: player.id,
            sessionToken: player.sessionToken,
            snapshot: roomManager.getSnapshot(room.code, now),
          });
          return;
        }

        if (msg.type === 'JOIN_ROOM') {
          const { room, player } = roomManager.joinRoom(msg.code, msg.nickname, msg.sessionToken, now);
          attachSocketToRoom(ws, room.code, player.id);
          sendJson(ws, {
            type: 'JOINED',
            playerId: player.id,
            sessionToken: player.sessionToken,
            snapshot: roomManager.getSnapshot(room.code, now),
          });
          broadcastRoom(room.code);
          return;
        }

        const member = socketToMember.get(ws);
        if (!member) {
          sendJson(ws, { type: 'ERROR', code: 'NOT_IN_ROOM', message: '먼저 방에 입장해 주세요.' });
          return;
        }

        if (msg.type === 'START_GAME') {
          roomManager.startGame(member.code, member.playerId, now);
          broadcastRoom(member.code);
        } else if (msg.type === 'INPUT_CHANGE') {
          roomManager.handleInput(member.code, member.playerId, msg.dir, msg.pressed);
        } else if (msg.type === 'ADVANCE_CUTSCENE') {
          roomManager.advanceCutscene(member.code, member.playerId, msg.expectedCutIndex, now);
          broadcastRoom(member.code);
        } else if (msg.type === 'RESTART_TO_LOBBY') {
          roomManager.restartToLobby(member.code, member.playerId, now);
          broadcastRoom(member.code);
        }
      } catch (err) {
        const code = err instanceof Error ? err.message : 'UNKNOWN_ERROR';
        sendJson(ws, { type: 'ERROR', code, message: mapErrorToKorean(code) });
      }
    });

    ws.on('close', () => {
      const member = socketToMember.get(ws);
      if (!member) return;
      socketToMember.delete(ws);
      roomSockets.get(member.code)?.delete(ws);
      roomManager.handleDisconnect(member.code, member.playerId, Date.now());
      broadcastRoom(member.code);
    });
  });

  let tickTimer: NodeJS.Timeout | null = null;
  let lastTickAt = Date.now();

  const start = async (): Promise<void> => {
    await new Promise<void>((resolve) => {
      httpServer.listen(port, host, () => resolve());
    });
    lastTickAt = Date.now();
    tickTimer = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(100, Math.max(1, now - lastTickAt));
      lastTickAt = now;
      const eventsByRoom = roomManager.tickAll(now, dt);
      for (const [code] of roomSockets.entries()) {
        const room = roomManager.getRoom(code);
        if (!room) continue;
        const ev = eventsByRoom.get(code) ?? [];
        if (room.sim.phase !== 'lobby' || ev.length > 0) {
          broadcastRoom(code, ev);
        }
      }
    }, Math.round(1000 / TICK_HZ));
  };

  const close = async (): Promise<void> => {
    if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
    for (const client of wss.clients) {
      client.terminate();
    }
    await new Promise<void>((resolve) => wss.close(() => resolve()));
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  };

  return { httpServer, wss, roomManager, start, close };
}

function mapErrorToKorean(code: string): string {
  switch (code) {
    case 'INVALID_NICKNAME':
      return '닉네임을 1~12자로 입력해 주세요.';
    case 'ROOM_NOT_FOUND':
      return '존재하지 않는 방 코드입니다.';
    case 'ROOM_FULL':
      return '방 정원(최대 4명)이 가득 찼습니다.';
    case 'GAME_ALREADY_STARTED':
      return '이미 게임이 진행 중인 방입니다.';
    case 'NEED_MIN_PLAYERS':
      return '게임을 시작하려면 최소 2명이 필요합니다.';
    case 'HOST_ONLY':
      return '방장만 진행할 수 있습니다.';
    default:
      return '요청을 처리하지 못했습니다.';
  }
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  const srv = createGameServer();
  srv.start().then(() => {
    const addr = srv.httpServer.address();
    const p = typeof addr === 'object' && addr ? addr.port : 3000;
    const { urls } = getLanUrls(p);
    console.log('〈돌아온 탕자: Way Back Home〉 서버가 시작되었습니다:');
    for (const u of urls) {
      console.log(`  → ${u}`);
    }
  });
}
