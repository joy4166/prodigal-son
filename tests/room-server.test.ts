import { describe, it, expect } from 'vitest';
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

  it('serves offline QR SVG and LAN URLs at /api/server-info', async () => {
    const srv = createGameServer({ port: 0 });
    await srv.start();
    const port = (srv.httpServer.address() as { port: number }).port;
    const res = await fetch(`http://127.0.0.1:${port}/api/server-info`);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.qrSvg).toContain('<svg');
    await srv.close();
  });
});
