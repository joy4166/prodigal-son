import './styles.css';
import type {
  ClientMessage,
  Direction,
  RoomSnapshot,
  ServerMessage,
} from '../shared/types';
import { SoundEngine } from './audio';
import { PointerController, shouldResetRoomOnError } from './controller';
import { GameRenderer } from './renderer';
import { GameUI } from './ui';

const SESSION_KEY_PREFIX = 'prodigal_son_session_';

function loadSession(code: string): string | undefined {
  if (!code) return undefined;
  return sessionStorage.getItem(`${SESSION_KEY_PREFIX}${code}`) ?? undefined;
}

function saveSession(code: string, token: string): void {
  sessionStorage.setItem(`${SESSION_KEY_PREFIX}${code}`, token);
}

const appRoot = document.getElementById('app');
if (appRoot) {
  const params = new URLSearchParams(window.location.search);
  const prefillRoom = params.get('room') ?? '';

  const sound = new SoundEngine();
  const renderer = new GameRenderer();
  let ws: WebSocket | null = null;
  let myPlayerId: string | null = null;
  let latestSnapshot: RoomSnapshot | null = null;
  let serverInfo: { primaryUrl: string; qrSvg: string } | null = null;
  let lastFetchedRoom = '';

  const send = (msg: ClientMessage): boolean => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
      return true;
    }
    if (msg.type !== 'INPUT_CHANGE') {
      ui.showError('서버에 연결 중입니다. 잠시 후 다시 눌러 주세요.');
    }
    return false;
  };

  const ui = new GameUI(
    appRoot,
    {
      onCreateRoom: (nickname) => {
        if (!nickname) {
          ui.showError('닉네임을 입력해 주세요.');
          return;
        }
        ui.showError(null);
        send({ type: 'CREATE_ROOM', nickname });
      },
      onJoinRoom: (code, nickname) => {
        if (!nickname) {
          ui.showError('닉네임을 입력해 주세요.');
          return;
        }
        if (code.length !== 4) {
          ui.showError('방 코드 4자리를 입력해 주세요.');
          return;
        }
        ui.showError(null);
        send({ type: 'JOIN_ROOM', code, nickname, sessionToken: loadSession(code) });
      },
      onStartGame: () => send({ type: 'START_GAME' }),
      onAdvanceCutscene: (expectedCutIndex) =>
        send({ type: 'ADVANCE_CUTSCENE', expectedCutIndex }),
      onRestartLobby: () => send({ type: 'RESTART_TO_LOBBY' }),
      onToggleMute: () => {
        sound.setMuted(!sound.isMuted());
        if (!sound.isMuted() && latestSnapshot) {
          sound.playBgmForPhase(latestSnapshot.phase, latestSnapshot.world);
        }
        ui.updateMuteLabels();
      },
    },
    sound,
    prefillRoom,
  );

  const controller = new PointerController((dir, pressed) => {
    send({ type: 'INPUT_CHANGE', dir, pressed });
  });

  controller.attach(
    ui.getDirectionButtons(),
    () => sound.unlock(),
    (dir: Direction) => {
      if (!latestSnapshot || !myPlayerId) return false;
      if (latestSnapshot.phase !== 'playing') return false;
      return latestSnapshot.assignments[dir] === myPlayerId;
    },
  );

  const refreshServerInfo = async (code: string) => {
    if (!code || code === lastFetchedRoom) return;
    lastFetchedRoom = code;
    try {
      const res = await fetch(`/api/server-info?room=${encodeURIComponent(code)}`);
      if (res.ok) {
        const data = await res.json();
        serverInfo = { primaryUrl: data.primaryUrl, qrSvg: data.qrSvg };
      }
    } catch {
      // Offline/error fallback ignored; room code still works
    }
  };

  const connect = () => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${window.location.host}/ws`);

    ws.addEventListener('open', () => {
      if (latestSnapshot?.code) {
        const token = loadSession(latestSnapshot.code);
        const me = latestSnapshot.players.find((p) => p.id === myPlayerId);
        if (token && me) {
          send({
            type: 'JOIN_ROOM',
            code: latestSnapshot.code,
            nickname: me.nickname,
            sessionToken: token,
          });
        }
      }
    });

    ws.addEventListener('message', (ev) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(ev.data)) as ServerMessage;
      } catch {
        return;
      }

      if (msg.type === 'ERROR') {
        if (shouldResetRoomOnError(msg.code)) {
          if (latestSnapshot?.code) {
            sessionStorage.removeItem(`${SESSION_KEY_PREFIX}${latestSnapshot.code}`);
          }
          latestSnapshot = null;
          myPlayerId = null;
          controller.handleGlobalRelease();
        }
        ui.showError(msg.message);
        return;
      }

      ui.showError(null);
      if (msg.type === 'JOINED') {
        myPlayerId = msg.playerId;
        saveSession(msg.snapshot.code, msg.sessionToken);
        latestSnapshot = msg.snapshot;
        void refreshServerInfo(msg.snapshot.code);
      } else if (msg.type === 'STATE') {
        if (msg.snapshot.phase !== 'playing') {
          controller.handleGlobalRelease();
        }
        latestSnapshot = msg.snapshot;
        renderer.pushEvents(msg.events);
        for (const event of msg.events) {
          if (event.type === 'gold_lost') sound.playSfx('gold_lost');
          else if (event.type === 'bankrupt_blackout') sound.stopWithRecordScratch();
          else if (event.type === 'spawn_reset') {
            sound.playSfx(event.reason === 'sand_fall' ? 'collapse' : 'reset');
          } else if (event.type === 'carob_eaten') sound.playSfx('carob');
          else if (event.type === 'gate_opened') sound.playSfx('gate');
          else if (event.type === 'father_rescue_started') sound.playSfx('embrace');
        }
        sound.playBgmForPhase(msg.snapshot.phase, msg.snapshot.world);
      }
    });

    ws.addEventListener('close', () => {
      controller.handleGlobalRelease();
      window.setTimeout(connect, 1500);
    });
  };

  connect();

  const frameLoop = (nowMs: number) => {
    ui.render(latestSnapshot, myPlayerId, renderer, serverInfo, nowMs);
    window.requestAnimationFrame(frameLoop);
  };
  window.requestAnimationFrame(frameLoop);
}
