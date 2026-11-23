import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import QRCode from 'qrcode';
import { WebSocketServer, type WebSocket } from 'ws';
import { ALL_DIRECTIONS } from '../shared/controls';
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
  heartbeatMs?: number;
}

function ipPriority(addr: string): number {
  if (addr.startsWith('192.168.')) return 0;
  if (addr.startsWith('10.')) return 1;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(addr)) return 2;
  return 3;
}

function getLanUrls(port: number): { urls: string[]; primaryUrl: string } {
  const rawAddrs: string[] = [];
  const ifaces = os.networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === 'IPv4' && !entry.internal) {
        rawAddrs.push(entry.address);
      }
    }
  }
  rawAddrs.sort((a, b) => ipPriority(a) - ipPriority(b));
  const urls = rawAddrs.map((addr) => `http://${addr}:${port}`);
  const localUrl = `http://127.0.0.1:${port}`;
  if (!urls.includes(localUrl)) {
    urls.push(localUrl);
  }
  return { urls, primaryUrl: urls[0] };
}

function resolvePublicPrimaryUrl(req: http.IncomingMessage, fallbackUrl: string): string {
  const xfHost = req.headers['x-forwarded-host'];
  const rawHost = Array.isArray(xfHost) ? xfHost[0] : xfHost?.split(',')[0] ?? req.headers.host;
  const hostHeader = rawHost?.trim();
  if (!hostHeader || !/^[A-Za-z0-9.\[\]:-]+$/.test(hostHeader)) {
    return fallbackUrl;
  }
  const hostname = hostHeader.replace(/:\d+$/, '').toLowerCase();
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') {
    return fallbackUrl;
  }
  const xfProto = req.headers['x-forwarded-proto'];
  const protoRaw = Array.isArray(xfProto) ? xfProto[0] : xfProto?.split(',')[0];
  const proto = protoRaw?.trim() === 'https' ? 'https' : 'http';
  return `${proto}://${hostHeader}`;
}

function parseClientMessage(raw: unknown): ClientMessage | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.type === 'CREATE_ROOM' && typeof obj.nickname === 'string') {
    return { type: 'CREATE_ROOM', nickname: obj.nickname };
  }
  if (
    obj.type === 'JOIN_ROOM' &&
    typeof obj.code === 'string' &&
    typeof obj.nickname === 'string' &&
    (obj.sessionToken === undefined || typeof obj.sessionToken === 'string')
  ) {
    return {
      type: 'JOIN_ROOM',
      code: obj.code,
      nickname: obj.nickname,
      sessionToken: obj.sessionToken,
    };
  }
  if (obj.type === 'START_GAME') {
    return { type: 'START_GAME' };
  }
  if (obj.type === 'RESTART_TO_LOBBY') {
    return { type: 'RESTART_TO_LOBBY' };
  }
  if (
    obj.type === 'INPUT_CHANGE' &&
    typeof obj.dir === 'string' &&
    (ALL_DIRECTIONS as readonly string[]).includes(obj.dir) &&
    typeof obj.pressed === 'boolean'
  ) {
    return {
      type: 'INPUT_CHANGE',
      dir: obj.dir as ClientMessage extends { dir: infer D } ? D : never,
      pressed: obj.pressed,
    };
  }
  if (
    obj.type === 'ADVANCE_CUTSCENE' &&
    typeof obj.expectedCutIndex === 'number' &&
    Number.isInteger(obj.expectedCutIndex)
  ) {
    return { type: 'ADVANCE_CUTSCENE', expectedCutIndex: obj.expectedCutIndex };
  }
  return null;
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
  const heartbeatMs = options.heartbeatMs ?? 4000;

  const roomManager = new RoomManager();
  const socketToMember = new Map<WebSocket, SocketMembership>();
  const activePlayerSockets = new Map<string, WebSocket>();
  const roomSockets = new Map<string, Set<WebSocket>>();
  const aliveSockets = new Map<WebSocket, boolean>();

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

  const removeSocketFromRoomSet = (code: string, ws: WebSocket): void => {
    const set = roomSockets.get(code);
    if (!set) return;
    set.delete(ws);
    if (set.size === 0) {
      roomSockets.delete(code);
    }
  };

  const cleanupSocket = (ws: WebSocket): void => {
    aliveSockets.delete(ws);
    const member = socketToMember.get(ws);
    if (!member) return;
    socketToMember.delete(ws);
    removeSocketFromRoomSet(member.code, ws);

    const key = `${member.code}:${member.playerId}`;
    if (activePlayerSockets.get(key) === ws) {
      activePlayerSockets.delete(key);
      roomManager.handleDisconnect(member.code, member.playerId, Date.now());
      broadcastRoom(member.code);
    }
  };

  const attachSocketToRoom = (ws: WebSocket, code: string, playerId: string): void => {
    const prev = socketToMember.get(ws);
    if (prev && (prev.code !== code || prev.playerId !== playerId)) {
      removeSocketFromRoomSet(prev.code, ws);
      const prevKey = `${prev.code}:${prev.playerId}`;
      if (activePlayerSockets.get(prevKey) === ws) {
        activePlayerSockets.delete(prevKey);
        roomManager.handleDisconnect(prev.code, prev.playerId, Date.now());
        broadcastRoom(prev.code);
      }
    }

    const key = `${code}:${playerId}`;
    const existingWs = activePlayerSockets.get(key);
    if (existingWs && existingWs !== ws) {
      socketToMember.delete(existingWs);
      removeSocketFromRoomSet(code, existingWs);
      aliveSockets.delete(existingWs);
      existingWs.terminate();
    }

    activePlayerSockets.set(key, ws);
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
        const { urls, primaryUrl: lanPrimary } = getLanUrls(actualPort);
        const primaryUrl = resolvePublicPrimaryUrl(req, lanPrimary);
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
      if (resolved !== staticDir && !resolved.startsWith(staticDir + path.sep)) {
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

  wss.on('error', () => {
    // Prevent server-wide crash on socket/upgrade errors
  });

  wss.on('connection', (ws) => {
    aliveSockets.set(ws, true);
    ws.on('pong', () => {
      aliveSockets.set(ws, true);
    });
    ws.on('error', () => {
      cleanupSocket(ws);
      ws.terminate();
    });

    ws.on('message', (raw) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw.toString('utf8'));
      } catch {
        sendJson(ws, { type: 'ERROR', code: 'BAD_JSON', message: '잘못된 요청 형식입니다.' });
        return;
      }
      const msg = parseClientMessage(parsed);
      if (!msg) {
        sendJson(ws, { type: 'ERROR', code: 'INVALID_PAYLOAD', message: '잘못된 요청 형식입니다.' });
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
      cleanupSocket(ws);
    });
  });

  let tickTimer: NodeJS.Timeout | null = null;
  let heartbeatTimer: NodeJS.Timeout | null = null;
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
        if (!room) {
          roomSockets.delete(code);
          continue;
        }
        const ev = eventsByRoom.get(code) ?? [];
        if (room.sim.phase !== 'lobby' || ev.length > 0) {
          broadcastRoom(code, ev);
        }
      }
    }, Math.round(1000 / TICK_HZ));

    heartbeatTimer = setInterval(() => {
      for (const client of wss.clients) {
        if (aliveSockets.get(client) === false) {
          cleanupSocket(client);
          client.terminate();
          continue;
        }
        aliveSockets.set(client, false);
        if (client.readyState === client.OPEN) {
          client.ping();
        }
      }
    }, heartbeatMs);
  };

  const close = async (): Promise<void> => {
    if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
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
