// scripts/tunnel.mjs
// One-command launcher that starts the Way Back Home game server and exposes it
// publicly via Cloudflare Quick Tunnel (https://*.trycloudflare.com with WSS support).

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createGameServer } from '../server/index.mjs';

function parseArgs(argv) {
  let port = Number(process.env.PORT ?? 3000);
  let smokeTest = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--smoke-test') {
      smokeTest = true;
    } else if (arg === '--port' && argv[i + 1]) {
      const parsed = Number(argv[i + 1]);
      if (Number.isFinite(parsed) && parsed > 0) {
        port = Math.trunc(parsed);
      }
      i += 1;
    }
  }
  return { port, smokeTest };
}

function findCloudflaredBinary() {
  const candidates = [];
  if (process.env.CLOUDFLARED_PATH) {
    candidates.push(process.env.CLOUDFLARED_PATH);
  }
  candidates.push('cloudflared');

  if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe',
      'C:\\Program Files\\cloudflared\\cloudflared.exe',
    );
    if (process.env.LOCALAPPDATA) {
      candidates.push(
        path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe'),
      );
    }
  }

  for (const candidate of candidates) {
    if (candidate !== 'cloudflared' && !fs.existsSync(candidate)) {
      continue;
    }
    const probe = spawnSync(candidate, ['--version'], {
      stdio: 'pipe',
      encoding: 'utf8',
    });
    if (!probe.error && probe.status === 0) {
      return {
        bin: candidate,
        version: (probe.stdout || probe.stderr || '').trim().split(/\r?\n/)[0],
      };
    }
  }

  return null;
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function verifyTunnelHealth(publicUrl) {
  const healthUrl = `${publicUrl}/healthz`;
  for (let attempt = 1; attempt <= 8; attempt += 1) {
    try {
      const res = await fetch(healthUrl, { signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        const json = await res.json();
        if (json && json.ok === true) {
          return { status: res.status, json };
        }
      }
    } catch {
      // Wait for fresh trycloudflare.com DNS propagation
    }
    await sleep(1500);
  }
  throw new Error(`Timed out verifying ${healthUrl}`);
}

async function main() {
  const { port, smokeTest } = parseArgs(process.argv.slice(2));
  const cf = findCloudflaredBinary();

  if (!cf) {
    console.error('[tunnel] cloudflared가 설치되어 있지 않습니다.');
    console.error('[tunnel] Windows 설치 명령어: winget install --id Cloudflare.cloudflared --accept-source-agreements --accept-package-agreements');
    process.exit(1);
  }

  const gameServer = createGameServer({ port, host: '127.0.0.1' });
  const boundPort = await gameServer.listen(port, '127.0.0.1');
  console.log(`[tunnel] 게임 서버 가동 완료: http://127.0.0.1:${boundPort}`);
  console.log(`[tunnel] ${cf.version} 로 Cloudflare 공개 터널 연결 중...`);

  const cfProc = spawn(
    cf.bin,
    ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${boundPort}`],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  let publicUrl = null;
  let shuttingDown = false;
  let smokeDone = false;

  const shutdown = async (exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    try {
      if (!cfProc.killed) {
        cfProc.kill('SIGTERM');
      }
    } catch {
      // ignore
    }
    await gameServer.close();
    process.exit(exitCode);
  };

  process.on('SIGINT', () => {
    console.log('\n[tunnel] 종료 신호를 받아 서버와 터널을 정리합니다...');
    shutdown(0);
  });
  process.on('SIGTERM', () => shutdown(0));

  const urlRegex = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;

  const handleChunk = (chunk) => {
    const text = chunk.toString('utf8');
    if (!publicUrl) {
      const match = text.match(urlRegex);
      if (match) {
        publicUrl = match[0];
        console.log('');
        console.log('==============================================================');
        console.log('  Way Back Home — Cloudflare 공개 터널 연결 완료!');
        console.log('--------------------------------------------------------------');
        console.log(`  공개 접속 주소 (공유/QR): ${publicUrl}`);
        console.log(`  1인 체험 프리뷰 주소    : ${publicUrl}/?solo=1`);
        console.log(`  서버 상태 확인 (/healthz): ${publicUrl}/healthz`);
        console.log('--------------------------------------------------------------');
        console.log('  * 운영 중 PC 절전 모드(슬립)를 끄고 이 창을 열어두세요.');
        console.log('  * 종료하려면 Ctrl + C 를 누르세요.');
        console.log('==============================================================');
        console.log('');

        if (smokeTest && !smokeDone) {
          smokeDone = true;
          verifyTunnelHealth(publicUrl)
            .then(({ status, json }) => {
              console.log(`[tunnel:smoke] PASS: GET ${publicUrl}/healthz -> HTTP ${status}`, JSON.stringify(json));
              return shutdown(0);
            })
            .catch((err) => {
              console.error(`[tunnel:smoke] FAIL: ${err.message}`);
              return shutdown(1);
            });
        }
      }
    }
  };

  cfProc.stdout.on('data', handleChunk);
  cfProc.stderr.on('data', handleChunk);

  cfProc.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`[tunnel] cloudflared 프로세스가 예기치 않게 종료되었습니다 (code=${code}).`);
      shutdown(code || 1);
    }
  });

  if (smokeTest) {
    setTimeout(() => {
      if (!publicUrl && !shuttingDown) {
        console.error('[tunnel:smoke] FAIL: 25초 내에 trycloudflare.com URL을 받지 못했습니다.');
        shutdown(1);
      }
    }, 25_000).unref();
  }
}

main().catch((err) => {
  console.error('[tunnel] 실행 오류:', err);
  process.exit(1);
});
