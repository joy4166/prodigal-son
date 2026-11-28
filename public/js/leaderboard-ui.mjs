// public/js/leaderboard-ui.mjs
// v3.1 Hall of Fame Leaderboard Modal (<dialog>) & Full-Screen Projector Dashboard (/?dashboard=1).
// Pure pixel UI icons only (icon_trophy.png, icon_stopwatch.png, icon_shield.png) — zero OS emojis.

const EMPTY_BOARD_TEXT =
  '아직 등록된 협동 완주 기록이 없습니다. 첫 번째 귀향 팀이 되어 보세요!';

export function formatPlayTimeMs(ms) {
  const safeMs = Math.max(0, Math.round(Number(ms) || 0));
  const totalTenths = Math.floor(safeMs / 100);
  const tenths = totalTenths % 10;
  const totalSec = Math.floor(totalTenths / 10);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60);
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${tenths}`;
}

export function formatHitsCount(hits) {
  return `${Math.max(0, Math.round(Number(hits) || 0))}회`;
}

function renderBoardRows(
  tbody,
  entries = [],
  { mode = 'fastest', highlightId = null, highlightRoomCode = null, latestId = null, latestRoomCode = null } = {}
) {
  if (!tbody) return;
  tbody.innerHTML = '';

  if (!Array.isArray(entries) || entries.length === 0) {
    const tr = document.createElement('tr');
    tr.className = 'lb-empty-row';
    const td = document.createElement('td');
    td.colSpan = 4;
    td.className = 'lb-empty-cell';
    td.textContent = EMPTY_BOARD_TEXT;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  entries.slice(0, 10).forEach((entry, idx) => {
    const rank = idx + 1;
    const tr = document.createElement('tr');

    const isCurrentRoom = Boolean(
      (highlightId && entry.id && entry.id === highlightId) ||
        (highlightRoomCode && entry.roomCode && entry.roomCode === highlightRoomCode)
    );
    const isLatest = Boolean(
      latestId
        ? entry.id && entry.id === latestId
        : latestRoomCode && entry.roomCode && entry.roomCode === latestRoomCode
    );

    tr.className = `lb-row rank-${rank <= 3 ? rank : 'other'}${isCurrentRoom ? ' is-my-team' : ''}${
      isLatest ? ' is-latest-clear' : ''
    }`;

    const rawNames = Array.isArray(entry.playerNames)
      ? entry.playerNames
      : Array.isArray(entry.playerNicknames)
        ? entry.playerNicknames
        : [];
    const namesJoined = rawNames.join(' · ');
    const pCount = Number(entry.playerCount) || (rawNames.length || 2);
    const memberSummary = namesJoined ? `${namesJoined} (${pCount}인)` : `${pCount}인 팀`;

    const tdRank = document.createElement('td');
    tdRank.className = 'lb-col-rank';
    const rankBadge = document.createElement('span');
    rankBadge.className = `lb-rank-pill rank-${rank <= 3 ? rank : 'n'}`;
    rankBadge.textContent = `#${rank}`;
    tdRank.appendChild(rankBadge);

    const thTeam = document.createElement('th');
    thTeam.scope = 'row';
    thTeam.className = 'lb-col-team';
    const teamTitle = document.createElement('span');
    teamTitle.className = 'lb-team-title';
    teamTitle.textContent = entry.teamName || '이름 없는 팀';
    const mobileMembers = document.createElement('span');
    mobileMembers.className = 'lb-team-members-inline';
    mobileMembers.textContent = memberSummary;
    thTeam.append(teamTitle, mobileMembers);

    const tdMembers = document.createElement('td');
    tdMembers.className = 'lb-col-members';
    tdMembers.textContent = memberSummary;

    const tdRecord = document.createElement('td');
    tdRecord.className = 'lb-col-record';
    if (mode === 'fastest') {
      const mainVal = document.createElement('strong');
      mainVal.className = 'lb-record-primary';
      mainVal.textContent = formatPlayTimeMs(entry.activePlayTimeMs);
      const subVal = document.createElement('span');
      subVal.className = 'lb-record-sub';
      subVal.textContent = `충돌 ${formatHitsCount(entry.totalHazardHits)}`;
      tdRecord.append(mainVal, subVal);
    } else {
      const mainVal = document.createElement('strong');
      mainVal.className = 'lb-record-primary';
      mainVal.textContent = formatHitsCount(entry.totalHazardHits);
      const subVal = document.createElement('span');
      subVal.className = 'lb-record-sub';
      subVal.textContent = formatPlayTimeMs(entry.activePlayTimeMs);
      tdRecord.append(mainVal, subVal);
    }

    tr.append(tdRank, thTeam, tdMembers, tdRecord);
    tbody.appendChild(tr);
  });
}

export class LeaderboardController {
  constructor({
    dialogEl,
    modalBoardsWrap,
    modalTabFastest,
    modalTabLeastHits,
    modalFastestBody,
    modalLeastHitsBody,
    modalTotalClears,
    dashFastestBody,
    dashLeastHitsBody,
    dashTotalClears,
    dashStatusPill,
    dashUpdatedAt,
    onModalStateChange,
  }) {
    this.dialogEl = dialogEl;
    this.modalBoardsWrap = modalBoardsWrap;
    this.modalTabFastest = modalTabFastest;
    this.modalTabLeastHits = modalTabLeastHits;
    this.modalFastestBody = modalFastestBody;
    this.modalLeastHitsBody = modalLeastHitsBody;
    this.modalTotalClears = modalTotalClears;

    this.dashFastestBody = dashFastestBody;
    this.dashLeastHitsBody = dashLeastHitsBody;
    this.dashTotalClears = dashTotalClears;
    this.dashStatusPill = dashStatusPill;
    this.dashUpdatedAt = dashUpdatedAt;
    this.onModalStateChange = onModalStateChange || (() => {});

    this.activeTab = 'fastest';
    this.data = {
      fastest: [],
      leastHits: [],
      latestEntry: null,
      totalClears: 0,
      updatedAt: null,
    };
    this.highlightRoomCode = null;
    this.highlightEntryId = null;

    this.installDialogAndTabHandlers();
  }

  installDialogAndTabHandlers() {
    const dialog = this.dialogEl;
    if (dialog) {
      dialog.addEventListener('close', () => {
        dialog.returnValue = '';
        this.onModalStateChange(false);
      });

      if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
        let pressedOutside = false;
        const isOutside = (ev) => {
          const r = dialog.getBoundingClientRect();
          return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
        };
        dialog.addEventListener('pointerdown', (ev) => {
          pressedOutside = ev.target === dialog && isOutside(ev);
        });
        dialog.addEventListener('pointerup', (ev) => {
          if (pressedOutside && ev.target === dialog && isOutside(ev)) {
            dialog.close();
          }
          pressedOutside = false;
        });
      }
    }

    if (this.modalTabFastest) {
      this.modalTabFastest.addEventListener('click', () => this.setActiveTab('fastest'));
    }
    if (this.modalTabLeastHits) {
      this.modalTabLeastHits.addEventListener('click', () => this.setActiveTab('leastHits'));
    }
  }

  setActiveTab(tab) {
    this.activeTab = tab === 'leastHits' ? 'leastHits' : 'fastest';
    if (this.modalBoardsWrap) {
      this.modalBoardsWrap.dataset.activeTab = this.activeTab;
    }
    if (this.modalTabFastest) {
      const isFast = this.activeTab === 'fastest';
      this.modalTabFastest.classList.toggle('is-active', isFast);
      this.modalTabFastest.setAttribute('aria-selected', isFast ? 'true' : 'false');
    }
    if (this.modalTabLeastHits) {
      const isHits = this.activeTab === 'leastHits';
      this.modalTabLeastHits.classList.toggle('is-active', isHits);
      this.modalTabLeastHits.setAttribute('aria-selected', isHits ? 'true' : 'false');
    }
  }

  async fetchLatest() {
    try {
      const res = await fetch('/api/leaderboard', { cache: 'no-store' });
      if (!res.ok) return null;
      const payload = await res.json();
      this.updateData(payload);
      return payload;
    } catch {
      return null;
    }
  }

  setHighlightRoomCode(roomCode, entryId = null) {
    this.highlightRoomCode = roomCode || null;
    this.highlightEntryId = entryId || null;
    this.renderAll();
  }

  setDashboardConnectionState(connected) {
    if (!this.dashStatusPill) return;
    this.dashStatusPill.textContent = connected ? '실시간 연결됨' : '재연결 대기 중…';
    this.dashStatusPill.classList.toggle('is-online', Boolean(connected));
  }

  updateData(payload = {}) {
    if (!payload || typeof payload !== 'object') return;
    this.data = {
      fastest: Array.isArray(payload.fastest) ? payload.fastest : this.data.fastest,
      leastHits: Array.isArray(payload.leastHits) ? payload.leastHits : this.data.leastHits,
      latestEntry: payload.latestEntry ?? this.data.latestEntry ?? null,
      totalClears: Number.isFinite(Number(payload.totalClears))
        ? Number(payload.totalClears)
        : this.data.totalClears,
      updatedAt:
        payload.updatedAt ||
        payload.latestEntry?.completedAt ||
        payload.latestEntry?.clearedAt ||
        this.data.updatedAt ||
        null,
    };
    this.renderAll();
  }

  renderAll() {
    const latestId = this.data.latestEntry?.id || null;
    const latestCode = this.data.latestEntry?.roomCode || null;
    const optsFast = {
      mode: 'fastest',
      highlightId: this.highlightEntryId,
      highlightRoomCode: this.highlightRoomCode,
      latestId,
      latestRoomCode: latestCode,
    };
    const optsHits = {
      mode: 'leastHits',
      highlightId: this.highlightEntryId,
      highlightRoomCode: this.highlightRoomCode,
      latestId,
      latestRoomCode: latestCode,
    };

    renderBoardRows(this.modalFastestBody, this.data.fastest, optsFast);
    renderBoardRows(this.modalLeastHitsBody, this.data.leastHits, optsHits);
    if (this.modalTotalClears) {
      this.modalTotalClears.textContent = `누적 협동 완주 ${this.data.totalClears}팀`;
    }

    renderBoardRows(this.dashFastestBody, this.data.fastest, optsFast);
    renderBoardRows(this.dashLeastHitsBody, this.data.leastHits, optsHits);
    if (this.dashTotalClears) {
      this.dashTotalClears.textContent = `누적 협동 완주 ${this.data.totalClears}팀`;
    }
    if (this.dashUpdatedAt && this.data.updatedAt) {
      try {
        const dt = new Date(this.data.updatedAt);
        const hh = String(dt.getHours()).padStart(2, '0');
        const mm = String(dt.getMinutes()).padStart(2, '0');
        const ss = String(dt.getSeconds()).padStart(2, '0');
        this.dashUpdatedAt.textContent = `최근 갱신 ${hh}:${mm}:${ss}`;
      } catch {
        this.dashUpdatedAt.textContent = '';
      }
    }
  }

  openModal() {
    if (!this.dialogEl) return;
    this.setActiveTab('fastest');
    this.renderAll();
    this.fetchLatest();
    if (!this.dialogEl.open) {
      this.dialogEl.showModal();
      this.onModalStateChange(true);
    }
  }

  closeModal() {
    if (this.dialogEl && this.dialogEl.open) {
      this.dialogEl.close();
    }
  }
}
