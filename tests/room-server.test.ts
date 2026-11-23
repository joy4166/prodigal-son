import { describe, it, expect } from 'vitest';
import { WebSocket } from 'ws';
import { RoomManager } from '../src/server/roomManager';
import { createGameServer } from '../src/server/index';
import { CUTSCENE_FALLBACK_MS, OFFLINE_DELEGATE_MS } from '../src/shared/types';

describe('RoomManager & Game Server', () => {
  it('enforces 2..4 capacity, nickname sanitization, and guards against <2 start', () => {
    const rm = new RoomManager(() => 0.1);
    const { room, player: p1 } = rm.createRoom('  <script>민수</script>  ', 0);
    expect(p1.nickname.length).toBeLessThanOrEqual(12);
    expect(() => rm.startGame(room.code, p1.id, 10)).toThrow('NEED_MIN_PLAYERS');

    const p2 = rm.joinRoom(room.code, '영희', undefined, 20).player;
    rm.joinRoom(room.code, '철수', undefined, 30);
    rm.joinRoom(room.code, '지혜', undefined, 40);

    // Review Focus #5: 5th player without valid session token rejected with ROOM_FULL
    expect(() => rm.joinRoom(room.code, '다섯째', undefined, 50)).toThrow('ROOM_FULL');
    rm.startGame(room.code, p1.id, 60);
    expect(room.sim.phase).toBe('cutscene');
    expect(p2.id).toBeTruthy();
  });

  it('prevents cutscene double-tap skip and supports host fallback after 8s', () => {
    const rm = new RoomManager();
    const { room, player: host } = rm.createRoom('방장', 0);
    const { player: mate } = rm.joinRoom(room.code, '팀원', undefined, 10);
    rm.startGame(room.code, host.id, 100);

    // Review Focus #1: duplicate ADVANCE_CUTSCENE with stale expectedCutIndex only advances once
    rm.advanceCutscene(room.code, host.id, 0, 150);
    rm.advanceCutscene(room.code, host.id, 0, 200);
    expect(room.sim.cutIndex).toBe(1);

    // Non-host blocked before 8s, allowed after CUTSCENE_FALLBACK_MS
    expect(() => rm.advanceCutscene(room.code, mate.id, 1, 1000)).toThrow('HOST_ONLY');
    rm.advanceCutscene(room.code, mate.id, 1, 200 + CUTSCENE_FALLBACK_MS);
    expect(room.sim.cutIndex).toBe(2);
  });

  it('clears held keys immediately on disconnect, delegates after 10s, and restores on reconnect', () => {
    const rm = new RoomManager();
    const { room, player: p1 } = rm.createRoom('A', 0);
    const { player: p2 } = rm.joinRoom(room.code, 'B', undefined, 10);
    rm.startGame(room.code, p1.id, 20);
    // Skip prologue to stage 1-1 playing
    rm.advanceCutscene(room.code, p1.id, 0, 30);
    rm.advanceCutscene(room.code, p1.id, 1, 40);
    rm.advanceCutscene(room.code, p1.id, 2, 50);
    rm.tickAll(3000, 3000); // finish 2.5s key_intro

    const p2Dir = room.sim.fixedByPlayer[p2.id][0];
    rm.handleInput(room.code, p2.id, p2Dir, true);
    expect(room.inputs[p2.id]?.[p2Dir]).toBe(true);

    // Review Focus #2: disconnect clears held input immediately
    rm.handleDisconnect(room.code, p2.id, 3100);
    expect(room.inputs[p2.id]?.[p2Dir]).toBeFalsy();

    // After 10s, p2's direction is delegated to p1; reconnecting with sessionToken restores p2
    rm.tickAll(3100 + OFFLINE_DELEGATE_MS + 100, 100);
    expect(room.effectiveAssignments[p2Dir]).toBe(p1.id);
    rm.joinRoom(room.code, 'B', p2.sessionToken, 14_000);
    expect(room.effectiveAssignments[p2Dir]).toBe(p2.id);
  });

  it('serves offline QR SVG and LAN URLs at /api/server-info and respects forwarded public Host', async () => {
    const srv = createGameServer({ port: 0 });
    await srv.start();
    const port = (srv.httpServer.address() as { port: number }).port;
    const res = await fetch(`http://127.0.0.1:${port}/api/server-info`);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.qrSvg).toContain('<svg');

    // Critical #2: forwarded cloud Host header takes precedence over container LAN IP
    const cloudRes = await fetch(`http://127.0.0.1:${port}/api/server-info?room=AB12`, {
      headers: { 'x-forwarded-host': 'retreat.example.com', 'x-forwarded-proto': 'https' },
    });
    const cloudBody = await cloudRes.json();
    expect(cloudBody.primaryUrl).toBe('https://retreat.example.com');
    await srv.close();
  });

  it('keeps reconnected player online on delayed old-socket close, validates payloads, and cleans up room switch', async () => {
    const srv = createGameServer({ port: 0, heartbeatMs: 120 });
    await srv.start();
    const port = (srv.httpServer.address() as { port: number }).port;

    const connectWs = () =>
      new Promise<WebSocket>((resolve) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
        ws.once('open', () => resolve(ws));
      });
    const nextOfType = (ws: WebSocket, expectedType: string) =>
      new Promise<any>((resolve) => {
        const onMsg = (d: Buffer) => {
          const parsed = JSON.parse(d.toString());
          if (parsed.type === expectedType) {
            ws.off('message', onMsg);
            resolve(parsed);
          }
        };
        ws.on('message', onMsg);
      });

    const ws1 = await connectWs();
    const msg1P = nextOfType(ws1, 'JOINED');
    ws1.send(JSON.stringify({ type: 'CREATE_ROOM', nickname: '방장' }));
    const joined1 = await msg1P;
    const code = joined1.snapshot.code;

    const ws2 = await connectWs();
    const msg2P = nextOfType(ws2, 'JOINED');
    ws2.send(JSON.stringify({ type: 'JOIN_ROOM', code, nickname: '팀원' }));
    const joined2 = await msg2P;

    // Critical #1: Reconnect with same sessionToken before old socket closes
    const ws3 = await connectWs();
    const msg3P = nextOfType(ws3, 'JOINED');
    ws3.send(JSON.stringify({ type: 'JOIN_ROOM', code, nickname: '팀원', sessionToken: joined2.sessionToken }));
    await msg3P;

    // Old socket closes late -> player must STAY online!
    await new Promise((r) => setTimeout(r, 40));
    const room = srv.roomManager.getRoom(code)!;
    const p2 = room.players.find((p) => p.id === joined2.playerId)!;
    expect(p2.online).toBe(true);

    // Important #4: Malformed/prototype-polluting payload returns ERROR instead of throwing
    const errP = nextOfType(ws3, 'ERROR');
    ws3.send(JSON.stringify({ type: 'INPUT_CHANGE', dir: '__proto__', pressed: 'yes' }));
    const errMsg = await errP;
    expect(errMsg.type).toBe('ERROR');

    // Important #4: Switching room disconnects from old room
    const switchP = nextOfType(ws3, 'JOINED');
    ws3.send(JSON.stringify({ type: 'CREATE_ROOM', nickname: '새방장' }));
    const switchMsg = await switchP;
    expect(switchMsg.type).toBe('JOINED');
    expect(p2.online).toBe(false);

    ws1.close();
    ws2.close();
    ws3.close();
    await srv.close();
  });

  it('clears held player inputs when leaving playing phase', () => {
    const rm = new RoomManager();
    const { room, player: p1 } = rm.createRoom('A', 0);
    const { player: p2 } = rm.joinRoom(room.code, 'B', undefined, 10);
    rm.startGame(room.code, p1.id, 20);
    rm.advanceCutscene(room.code, p1.id, 0, 30);
    rm.advanceCutscene(room.code, p1.id, 1, 40);
    rm.advanceCutscene(room.code, p1.id, 2, 50);
    rm.tickAll(3000, 3000);

    const p1Dir = room.sim.fixedByPlayer[p1.id][0];
    rm.handleInput(room.code, p1.id, p1Dir, true);
    expect(room.inputs[p1.id][p1Dir]).toBe(true);

    // Trigger gold=0 bankruptcy transition out of playing phase
    room.sim.gold = 1;
    room.sim.playerX = room.sim.obstacles[0].x;
    room.sim.playerY = room.sim.obstacles[0].y;
    rm.tickAll(3100, 33);
    expect(room.sim.phase).toBe('bankrupting');
    expect(room.inputs[p1.id][p1Dir]).toBeFalsy();
    expect(p2.id).toBeTruthy();
  });
});
