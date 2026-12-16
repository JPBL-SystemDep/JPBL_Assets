(() => {
  'use strict';

  const OUTPUT_SIZE = 500;
  const DEFAULT_DATA_BASE_URL = 'https://jpbl-systemdep.github.io/JPBL_Data/';
  // JPBL_Assets の GitHub Pages 上（/tools/PlayerPhotoManager/）から同一オリジンで写真マニフェスト・画像を参照する
  function resolveDefaultAssetsBaseUrl() {
    try {
      if (typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol)) {
        return new URL('../../', window.location.href).href.replace(/\/+$/, '') + '/';
      }
    } catch (_) {}
    return 'https://jpbl-systemdep.github.io/JPBL_Assets/';
  }
  const DEFAULT_ASSETS_BASE_URL = resolveDefaultAssetsBaseUrl();
  const SETTINGS_STORAGE_KEY = 'jpbl-player-photo-manager:settings:v1';
  const MAX_RENDERED_PLAYERS = 200;

  const dom = {
    statusBadge: document.querySelector('#data-status-badge'),
    toggleSettingsBtn: document.querySelector('#toggle-settings-btn'),
    reloadDataBtn: document.querySelector('#reload-data-btn'),
    settingsPanel: document.querySelector('#settings-panel'),
    settingsForm: document.querySelector('#settings-form'),
    dataBaseUrlInput: document.querySelector('#data-base-url-input'),
    assetsBaseUrlInput: document.querySelector('#assets-base-url-input'),
    resetSettingsBtn: document.querySelector('#reset-settings-btn'),
    globalAlert: document.querySelector('#global-alert'),
    searchQuery: document.querySelector('#search-query'),
    filterTeam: document.querySelector('#filter-team'),
    filterPhotoStatus: document.querySelector('#filter-photo-status'),
    playerCountMeta: document.querySelector('#player-count-meta'),
    searchError: document.querySelector('#search-error'),
    playerList: document.querySelector('#player-list'),
    selectedPlayerBanner: document.querySelector('#selected-player-banner'),
    slotInputs: Array.from(document.querySelectorAll('input[name="photo-slot"]')),
    slotWarnings: document.querySelector('#slot-warnings'),
    dropZone: document.querySelector('#drop-zone'),
    fileInput: document.querySelector('#file-input'),
    sourceFileMeta: document.querySelector('#source-file-meta'),
    cropCanvas: document.querySelector('#crop-canvas'),
    cropGuide: document.querySelector('#crop-guide'),
    zoomSlider: document.querySelector('#zoom-slider'),
    zoomValue: document.querySelector('#zoom-value'),
    qualitySlider: document.querySelector('#quality-slider'),
    qualityValue: document.querySelector('#quality-value'),
    fitImageBtn: document.querySelector('#fit-image-btn'),
    toggleGuideCheck: document.querySelector('#toggle-guide-check'),
    outputPathPreview: document.querySelector('#output-path-preview'),
    outputFormatPreview: document.querySelector('#output-format-preview'),
    outputSizePreview: document.querySelector('#output-size-preview'),
    editorError: document.querySelector('#editor-error'),
    addQueueBtn: document.querySelector('#add-queue-btn'),
    queueSummary: document.querySelector('#queue-summary'),
    clearQueueBtn: document.querySelector('#clear-queue-btn'),
    exportZipBtn: document.querySelector('#export-zip-btn'),
    queueList: document.querySelector('#queue-list')
  };

  const state = {
    settings: loadSettings(),
    players: [],
    duplicateNames: new Set(),
    photoManifest: null,
    selectedPlayerId: '',
    slot: 'primary',
    editor: {
      image: null,
      fileName: '',
      baseScale: 1,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
      quality: 0.85,
      blob: null,
      bytes: null,
      encodingError: ''
    },
    drag: {
      active: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      originOffsetX: 0,
      originOffsetY: 0
    },
    queue: new Map(), // key: `${playerId}::${slot}`
    encodeSeq: 0
  };

  function normalizeBaseUrl(raw, fallback) {
    const value = String(raw || '').trim();
    if (!/^https?:\/\//i.test(value)) return fallback;
    return value.replace(/\/+$/, '') + '/';
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          dataBaseUrl: normalizeBaseUrl(parsed.dataBaseUrl, DEFAULT_DATA_BASE_URL),
          assetsBaseUrl: normalizeBaseUrl(parsed.assetsBaseUrl, DEFAULT_ASSETS_BASE_URL)
        };
      }
    } catch (_) {}
    return {
      dataBaseUrl: DEFAULT_DATA_BASE_URL,
      assetsBaseUrl: DEFAULT_ASSETS_BASE_URL
    };
  }

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(state.settings));
    } catch (_) {}
  }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  }

  function formatBytes(bytes) {
    const num = Number(bytes);
    if (!Number.isFinite(num) || num <= 0) return '0 KB';
    if (num < 1024) return `${num} B`;
    return `${(num / 1024).toFixed(1)} KB`;
  }

  function buildUrl(baseUrl, relativePath) {
    const base = String(baseUrl || '').replace(/\/+$/, '');
    const rel = String(relativePath || '').replace(/^\/+/, '');
    return `${base}/${rel}`;
  }

  function setGlobalAlert(message, type = 'error') {
    if (!message) {
      dom.globalAlert.hidden = true;
      dom.globalAlert.textContent = '';
      dom.globalAlert.classList.remove('is-warn');
      return;
    }
    dom.globalAlert.hidden = false;
    dom.globalAlert.textContent = message;
    dom.globalAlert.classList.toggle('is-warn', type === 'warn');
  }

  function setStatusBadge(text, kind) {
    dom.statusBadge.textContent = text;
    dom.statusBadge.classList.remove('is-ok', 'is-warn', 'is-error');
    if (kind) dom.statusBadge.classList.add(kind);
  }

  function getPublishedPhotoEntry(playerId) {
    const id = String(playerId || '').trim();
    if (!id || !state.photoManifest || !state.photoManifest.players) return null;
    if (!Object.prototype.hasOwnProperty.call(state.photoManifest.players, id)) return null;
    const raw = state.photoManifest.players[id];
    if (!raw || typeof raw !== 'object') return null;
    const primaryHash = typeof raw.primaryHash === 'string' ? raw.primaryHash.trim() : (typeof raw.primary === 'string' ? raw.primary.trim() : '');
    const secondaryHash = typeof raw.secondaryHash === 'string' ? raw.secondaryHash.trim() : (typeof raw.secondary === 'string' ? raw.secondary.trim() : '');
    const primary = raw.primary === true || Boolean(primaryHash);
    const secondary = raw.secondary === true || Boolean(secondaryHash);
    if (!primary && !secondary) return null;
    return { primary, primaryHash, secondary, secondaryHash };
  }

  function getPublishedPhotoUrl(playerId, slot) {
    const entry = getPublishedPhotoEntry(playerId);
    if (!entry) return '';
    const id = String(playerId).trim();
    if (slot === 'primary' && entry.primary) {
      const q = entry.primaryHash ? `?v=${encodeURIComponent(entry.primaryHash)}` : '';
      return buildUrl(state.settings.assetsBaseUrl, `players/primary/${encodeURIComponent(id)}.webp${q}`);
    }
    if (slot === 'secondary' && entry.secondary) {
      const q = entry.secondaryHash ? `?v=${encodeURIComponent(entry.secondaryHash)}` : '';
      return buildUrl(state.settings.assetsBaseUrl, `players/secondary/${encodeURIComponent(id)}.webp${q}`);
    }
    return '';
  }

  function getSelectedPlayer() {
    if (!state.selectedPlayerId) return null;
    return state.players.find(p => p.playerId === state.selectedPlayerId) || null;
  }

  function getOutputPath(playerId, slot) {
    const id = String(playerId || '').trim();
    if (!id) return '';
    const dir = slot === 'secondary' ? 'secondary' : 'primary';
    return `players/${dir}/${id}.webp`;
  }

  function queueKey(playerId, slot) {
    return `${String(playerId).trim()}::${slot === 'secondary' ? 'secondary' : 'primary'}`;
  }

  async function fetchJsonStrict(url) {
    const res = await fetch(url, { cache: 'no-cache', credentials: 'omit' });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} (${url})`);
    }
    return res.json();
  }

  function normalizePlayerRow(raw) {
    if (!raw || typeof raw !== 'object') return null;
    // 個人番号は必ず文字列のまま保持し、数値変換による先頭ゼロ消失を防ぐ
    const playerId = String(raw.player_id === null || raw.player_id === undefined ? '' : raw.player_id).trim();
    if (!playerId) return null;
    const name = String(raw.name || '').trim();
    const aliases = Array.isArray(raw.aliases)
      ? raw.aliases.map(a => String(a || '').trim()).filter(Boolean)
      : String(raw.aliases || '').split(/[、,/／\s]+/).map(s => s.trim()).filter(Boolean);
    const team = String(raw.team || '').trim();
    const uniformNumber = String(raw.uniform_number === null || raw.uniform_number === undefined ? '' : raw.uniform_number).trim();
    const position = String(raw.position || '').trim();
    const registrationType = String(raw.registration_type || '').trim();
    const status = String(raw.status || '').trim();
    const affiliationStatus = String(raw.affiliation_status || '').trim();
    const searchBlob = [playerId, name, aliases.join(' '), team, uniformNumber, position].join(' ').toLowerCase();
    return {
      playerId,
      name,
      aliases,
      team,
      uniformNumber,
      position,
      registrationType,
      status,
      affiliationStatus,
      searchBlob
    };
  }

  async function loadAllData() {
    setStatusBadge('データ読み込み中…', '');
    setGlobalAlert('');
    dom.searchError.hidden = true;
    dom.playerList.innerHTML = '<p class="empty-state">選手インデックスを読み込んでいます…</p>';

    const dataManifestUrl = buildUrl(state.settings.dataBaseUrl, 'manifest.json');
    const photoManifestUrl = buildUrl(state.settings.assetsBaseUrl, 'players/manifest.json');

    let photoManifestWarning = '';
    const photoPromise = fetchJsonStrict(photoManifestUrl)
      .then(json => {
        if (!json || json.schemaVersion !== 1 || !json.players || typeof json.players !== 'object' || Array.isArray(json.players)) {
          throw new Error('写真マニフェストの形式が不正です。');
        }
        state.photoManifest = json;
      })
      .catch(err => {
        state.photoManifest = null;
        photoManifestWarning = `写真マニフェストの取得に失敗しました（選手検索・加工は続行できます）: ${err.message}`;
      });

    try {
      const dataManifest = await fetchJsonStrict(dataManifestUrl);
      const indexEntry = dataManifest && dataManifest.datasets && dataManifest.datasets.playerIndex;
      if (!indexEntry || !indexEntry.path) {
        throw new Error('配信マニフェストに playerIndex のパスが含まれていません。');
      }
      const indexUrl = buildUrl(state.settings.dataBaseUrl, indexEntry.path);
      const rawIndex = await fetchJsonStrict(indexUrl);
      if (!Array.isArray(rawIndex)) {
        throw new Error('playerIndex の形式が配列ではありません。');
      }

      const normalized = rawIndex.map(normalizePlayerRow).filter(Boolean);
      state.players = normalized;

      // 同姓同名検出
      const nameCounts = new Map();
      for (const p of normalized) {
        if (!p.name) continue;
        nameCounts.set(p.name, (nameCounts.get(p.name) || 0) + 1);
      }
      state.duplicateNames = new Set(
        Array.from(nameCounts.entries()).filter(([, count]) => count > 1).map(([name]) => name)
      );

      populateTeamFilter(normalized);
      await photoPromise;

      if (photoManifestWarning) {
        setGlobalAlert(photoManifestWarning, 'warn');
        setStatusBadge(`選手 ${normalized.length}名（写真状況未取得）`, 'is-warn');
      } else {
        const registeredCount = state.photoManifest ? Object.keys(state.photoManifest.players).length : 0;
        setStatusBadge(`選手 ${normalized.length}名 / 写真登録 ${registeredCount}名`, 'is-ok');
      }

      renderPlayerList();
      renderSelectedPlayerBanner();
      renderSlotWarnings();
      renderQueue();
    } catch (err) {
      await photoPromise;
      state.players = [];
      setStatusBadge('選手インデックス取得失敗', 'is-error');
      dom.searchError.hidden = false;
      dom.searchError.textContent = `選手インデックスの取得に失敗しました: ${err.message}。接続設定の JPBL_Data ベースURLやネットワーク状態を確認して再読み込みしてください。`;
      dom.playerList.innerHTML = '<p class="empty-state">選手データを読み込めませんでした。</p>';
      dom.playerCountMeta.textContent = '0件';
    }
  }

  function populateTeamFilter(players) {
    const current = dom.filterTeam.value;
    const teams = Array.from(new Set(players.map(p => p.team).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, 'ja'));
    dom.filterTeam.innerHTML = '<option value="">すべての球団</option>' +
      teams.map(team => `<option value="${escapeHtml(team)}">${escapeHtml(team)}</option>`).join('');
    if (teams.includes(current)) {
      dom.filterTeam.value = current;
    }
  }

  function getFilteredPlayers() {
    const query = String(dom.searchQuery.value || '').trim().toLowerCase();
    const team = dom.filterTeam.value;
    const photoStatus = dom.filterPhotoStatus.value;

    return state.players.filter(player => {
      if (team && player.team !== team) return false;
      if (photoStatus !== 'all') {
        const entry = getPublishedPhotoEntry(player.playerId);
        const hasPhoto = Boolean(entry && (entry.primary || entry.secondary));
        if (photoStatus === 'has' && !hasPhoto) return false;
        if (photoStatus === 'none' && hasPhoto) return false;
      }
      if (!query) return true;
      return player.searchBlob.includes(query);
    });
  }

  function renderPlayerList() {
    if (!state.players.length) {
      dom.playerCountMeta.textContent = '0件';
      return;
    }
    const filtered = getFilteredPlayers();
    dom.playerCountMeta.textContent = `${filtered.length}件 / 全${state.players.length}名`;

    if (!filtered.length) {
      dom.playerList.innerHTML = '<p class="empty-state">条件に一致する選手は見つかりませんでした。</p>';
      return;
    }

    const slice = filtered.slice(0, MAX_RENDERED_PLAYERS);
    const html = slice.map(player => {
      const selected = player.playerId === state.selectedPlayerId;
      const published = getPublishedPhotoEntry(player.playerId);
      const hasPrimaryQueue = state.queue.has(queueKey(player.playerId, 'primary'));
      const hasSecondaryQueue = state.queue.has(queueKey(player.playerId, 'secondary'));
      const isDuplicate = state.duplicateNames.has(player.name);

      const metaParts = [
        `ID: ${player.playerId}`,
        player.team || '所属なし',
        player.uniformNumber ? `#${player.uniformNumber}` : '',
        player.position || '',
        player.registrationType || player.status || ''
      ].filter(Boolean);

      const badges = [];
      if (published && published.primary) badges.push('<span class="pill is-primary">公開: Primary</span>');
      if (published && published.secondary) badges.push('<span class="pill is-secondary">公開: Secondary</span>');
      if (hasPrimaryQueue) badges.push('<span class="pill is-queued">待機: Primary</span>');
      if (hasSecondaryQueue) badges.push('<span class="pill is-queued">待機: Secondary</span>');

      return `<button type="button" class="player-item" role="option" aria-selected="${String(selected)}" data-select-player="${escapeHtml(player.playerId)}">
        <div>
          <div class="player-item-name">
            <span>${escapeHtml(player.name || '名前不明')}</span>
            ${isDuplicate ? '<span class="pill is-duplicate-name">同姓同名あり</span>' : ''}
          </div>
          <div class="player-item-meta">${escapeHtml(metaParts.join(' / '))}</div>
        </div>
        <div class="player-item-badges">${badges.join('')}</div>
      </button>`;
    }).join('');

    const overflowNote = filtered.length > MAX_RENDERED_PLAYERS
      ? `<p class="empty-state">上位 ${MAX_RENDERED_PLAYERS} 件のみ表示しています。検索条件や球団で絞り込んでください。</p>`
      : '';

    dom.playerList.innerHTML = html + overflowNote;
  }

  function renderSelectedPlayerBanner() {
    const player = getSelectedPlayer();
    if (!player) {
      dom.selectedPlayerBanner.className = 'selected-player-banner is-empty';
      dom.selectedPlayerBanner.textContent = '左の一覧から対象選手を選択してください（個人番号は自動設定されます）。';
      dom.outputPathPreview.textContent = '—';
      updateAddButtonState();
      return;
    }

    const published = getPublishedPhotoEntry(player.playerId);
    const primaryUrl = getPublishedPhotoUrl(player.playerId, 'primary');
    const secondaryUrl = getPublishedPhotoUrl(player.playerId, 'secondary');
    const metaText = [
      `個人番号: ${player.playerId}`,
      player.team || '所属なし',
      player.uniformNumber ? `#${player.uniformNumber}` : '',
      player.position || '',
      player.registrationType || player.status || ''
    ].filter(Boolean).join(' / ');

    const thumbs = [];
    if (published && published.primary && primaryUrl) {
      thumbs.push(`<div class="existing-thumb-card"><img src="${escapeHtml(primaryUrl)}" alt="公開済み Primary"><span>公開 Primary</span></div>`);
    }
    if (published && published.secondary && secondaryUrl) {
      thumbs.push(`<div class="existing-thumb-card"><img src="${escapeHtml(secondaryUrl)}" alt="公開済み Secondary"><span>公開 Secondary</span></div>`);
    }

    dom.selectedPlayerBanner.className = 'selected-player-banner';
    dom.selectedPlayerBanner.innerHTML = `
      <div class="selected-player-info">
        <strong>${escapeHtml(player.name || '名前不明')}</strong>
        <p>${escapeHtml(metaText)}</p>
      </div>
      ${thumbs.length ? `<div class="existing-thumbs">${thumbs.join('')}</div>` : '<span class="meta-text">公開写真なし</span>'}
    `;

    dom.outputPathPreview.textContent = getOutputPath(player.playerId, state.slot);
    updateAddButtonState();
  }

  function renderSlotWarnings() {
    const player = getSelectedPlayer();
    if (!player) {
      dom.slotWarnings.hidden = true;
      dom.slotWarnings.innerHTML = '';
      return;
    }

    const messages = [];
    const published = getPublishedPhotoEntry(player.playerId);
    const isPublishedOverwrite = Boolean(
      published && ((state.slot === 'primary' && published.primary) || (state.slot === 'secondary' && published.secondary))
    );
    const isQueuedDuplicate = state.queue.has(queueKey(player.playerId, state.slot));

    if (isPublishedOverwrite) {
      messages.push(`注意: この選手の ${state.slot === 'primary' ? 'Primary' : 'Secondary'} はすでに公開されています。JPBL_Assets へ配置すると既存の公開画像を上書きします。`);
    }
    if (isQueuedDuplicate) {
      messages.push(`登録待ちキューに同一選手・同一種別の画像がすでに存在します。追加すると重複作成せず既存の待機画像を差し替えます。`);
    }

    if (!messages.length) {
      dom.slotWarnings.hidden = true;
      dom.slotWarnings.innerHTML = '';
      return;
    }
    dom.slotWarnings.hidden = false;
    dom.slotWarnings.innerHTML = messages.map(msg => `<div>${escapeHtml(msg)}</div>`).join('');
  }

  function selectPlayer(playerId) {
    state.selectedPlayerId = String(playerId || '').trim();
    renderPlayerList();
    renderSelectedPlayerBanner();
    renderSlotWarnings();
  }

  // === 画像取り込み・正方形トリミング・WebPエンコード ===

  function clampOffsets() {
    const ed = state.editor;
    if (!ed.image) return;
    const drawW = ed.image.naturalWidth * ed.baseScale * ed.zoom;
    const drawH = ed.image.naturalHeight * ed.baseScale * ed.zoom;
    const maxOffsetX = Math.max(0, (drawW - OUTPUT_SIZE) / 2);
    const maxOffsetY = Math.max(0, (drawH - OUTPUT_SIZE) / 2);
    ed.offsetX = Math.min(maxOffsetX, Math.max(-maxOffsetX, ed.offsetX));
    ed.offsetY = Math.min(maxOffsetY, Math.max(-maxOffsetY, ed.offsetY));
  }

  function drawCropCanvas() {
    const ctx = dom.cropCanvas.getContext('2d');
    ctx.clearRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

    const ed = state.editor;
    if (!ed.image) {
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      ctx.fillStyle = '#64748b';
      ctx.font = '600 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('画像を選択してください', OUTPUT_SIZE / 2, OUTPUT_SIZE / 2);
      return;
    }

    clampOffsets();
    const scale = ed.baseScale * ed.zoom;
    const drawW = ed.image.naturalWidth * scale;
    const drawH = ed.image.naturalHeight * scale;
    const dx = (OUTPUT_SIZE - drawW) / 2 + ed.offsetX;
    const dy = (OUTPUT_SIZE - drawH) / 2 + ed.offsetY;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(ed.image, dx, dy, drawW, drawH);
  }

  function isValidWebpSignature(bytes) {
    if (!bytes || bytes.length < 12) return false;
    return bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  }

  function canvasToWebpBlob(canvas, quality) {
    return new Promise((resolve, reject) => {
      if (typeof canvas.toBlob !== 'function') {
        reject(new Error('このブラウザは Canvas.toBlob に対応していません。'));
        return;
      }
      canvas.toBlob(blob => {
        if (!blob) {
          reject(new Error('WebP 画像の生成に失敗しました。'));
          return;
        }
        if (blob.type !== 'image/webp') {
          reject(new Error(`WebP への変換に対応していないブラウザです（出力形式: ${blob.type || '不明'}）。別形式の画像を .webp として保存することはできません。`));
          return;
        }
        resolve(blob);
      }, 'image/webp', quality);
    });
  }

  async function reencodePreview() {
    const ed = state.editor;
    if (!ed.image) {
      ed.blob = null;
      ed.bytes = null;
      ed.encodingError = '';
      dom.outputSizePreview.textContent = '—';
      dom.editorError.hidden = true;
      updateAddButtonState();
      return;
    }

    const seq = ++state.encodeSeq;
    dom.outputSizePreview.textContent = '変換中…';
    dom.editorError.hidden = true;
    ed.encodingError = '';

    try {
      const blob = await canvasToWebpBlob(dom.cropCanvas, ed.quality);
      const buffer = await blob.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      if (!isValidWebpSignature(bytes)) {
        throw new Error('出力バイナリが有効な WebP ヘッダ（RIFF/WEBP）を持ちません。保存を中止しました。');
      }
      if (seq !== state.encodeSeq) return;
      ed.blob = blob;
      ed.bytes = bytes;
      ed.encodingError = '';
      dom.outputSizePreview.textContent = `${formatBytes(bytes.length)}（画質 ${Math.round(ed.quality * 100)}%）`;
    } catch (err) {
      if (seq !== state.encodeSeq) return;
      ed.blob = null;
      ed.bytes = null;
      ed.encodingError = err.message || 'WebP 変換に失敗しました。';
      dom.outputSizePreview.textContent = '変換エラー';
      dom.editorError.hidden = false;
      dom.editorError.textContent = ed.encodingError;
    }
    updateAddButtonState();
  }

  function updateAddButtonState() {
    const player = getSelectedPlayer();
    const ready = Boolean(player && state.editor.image && state.editor.bytes && !state.editor.encodingError);
    dom.addQueueBtn.disabled = !ready;
    if (player && state.queue.has(queueKey(player.playerId, state.slot))) {
      dom.addQueueBtn.textContent = '登録待ちキューの画像を差し替える';
    } else {
      dom.addQueueBtn.textContent = '登録待ちキューへ追加';
    }
  }

  function setEditorImage(image, fileName, restoreState) {
    if (!image.naturalWidth || !image.naturalHeight) {
      dom.editorError.hidden = false;
      dom.editorError.textContent = '画像の幅または高さを読み取れませんでした。';
      return;
    }

    const ed = state.editor;
    ed.image = image;
    ed.fileName = fileName || 'image';
    // 元画像の縦横比を維持しつつ正方形500x500を覆う最小倍率を基準とする
    ed.baseScale = Math.max(OUTPUT_SIZE / image.naturalWidth, OUTPUT_SIZE / image.naturalHeight);
    ed.zoom = restoreState && Number.isFinite(restoreState.zoom) ? restoreState.zoom : 1;
    ed.offsetX = restoreState && Number.isFinite(restoreState.offsetX) ? restoreState.offsetX : 0;
    ed.offsetY = restoreState && Number.isFinite(restoreState.offsetY) ? restoreState.offsetY : 0;
    ed.quality = restoreState && Number.isFinite(restoreState.quality) ? restoreState.quality : Number(dom.qualitySlider.value) / 100;

    dom.zoomSlider.disabled = false;
    dom.qualitySlider.disabled = false;
    dom.fitImageBtn.disabled = false;
    dom.zoomSlider.value = String(Math.round(ed.zoom * 100));
    dom.zoomValue.textContent = `${Math.round(ed.zoom * 100)}%`;
    dom.qualitySlider.value = String(Math.round(ed.quality * 100));
    dom.qualityValue.textContent = `${Math.round(ed.quality * 100)}%`;
    dom.sourceFileMeta.hidden = false;
    dom.sourceFileMeta.textContent = `読込済み: ${ed.fileName}（元サイズ ${image.naturalWidth} × ${image.naturalHeight} px）`;

    drawCropCanvas();
    reencodePreview();
  }

  function loadFileIntoEditor(file) {
    if (!file) return;
    if (!file.type || !file.type.startsWith('image/')) {
      dom.editorError.hidden = false;
      dom.editorError.textContent = '画像ファイル（PNG / JPEG / WebP 等）を選択してください。';
      return;
    }
    dom.editorError.hidden = true;
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      setEditorImage(img, file.name, null);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      dom.editorError.hidden = false;
      dom.editorError.textContent = '選択された画像ファイルを読み込めませんでした。ファイル形式を確認してください。';
    };
    img.src = objectUrl;
  }

  // === 登録待ちキュー & ZIPエクスポート ===

  function addCurrentToQueue() {
    const player = getSelectedPlayer();
    const ed = state.editor;
    if (!player || !ed.image || !ed.bytes || !ed.blob) return;

    const key = queueKey(player.playerId, state.slot);
    const existing = state.queue.get(key);
    if (existing && existing.previewUrl) {
      URL.revokeObjectURL(existing.previewUrl);
    }

    const published = getPublishedPhotoEntry(player.playerId);
    const overwritesPublished = Boolean(
      published && ((state.slot === 'primary' && published.primary) || (state.slot === 'secondary' && published.secondary))
    );

    const item = {
      key,
      playerId: player.playerId,
      playerName: player.name,
      team: player.team,
      slot: state.slot,
      outputPath: getOutputPath(player.playerId, state.slot),
      bytes: new Uint8Array(ed.bytes),
      size: ed.bytes.length,
      previewUrl: URL.createObjectURL(ed.blob),
      sourceImage: ed.image,
      sourceFileName: ed.fileName,
      zoom: ed.zoom,
      offsetX: ed.offsetX,
      offsetY: ed.offsetY,
      quality: ed.quality,
      overwritesPublished
    };

    state.queue.set(key, item);
    renderQueue();
    renderPlayerList();
    renderSlotWarnings();
    updateAddButtonState();
  }

  function removeQueueItem(key) {
    const item = state.queue.get(key);
    if (!item) return;
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    state.queue.delete(key);
    renderQueue();
    renderPlayerList();
    renderSlotWarnings();
    updateAddButtonState();
  }

  function editQueueItem(key) {
    const item = state.queue.get(key);
    if (!item) return;
    state.selectedPlayerId = item.playerId;
    state.slot = item.slot;
    dom.slotInputs.forEach(input => {
      input.checked = input.value === state.slot;
    });
    renderPlayerList();
    renderSelectedPlayerBanner();
    renderSlotWarnings();
    setEditorImage(item.sourceImage, item.sourceFileName, {
      zoom: item.zoom,
      offsetX: item.offsetX,
      offsetY: item.offsetY,
      quality: item.quality
    });
    dom.cropCanvas.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function clearQueue() {
    for (const item of state.queue.values()) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    }
    state.queue.clear();
    renderQueue();
    renderPlayerList();
    renderSlotWarnings();
    updateAddButtonState();
  }

  function renderQueue() {
    const items = Array.from(state.queue.values()).sort((a, b) => a.outputPath.localeCompare(b.outputPath));
    const totalBytes = items.reduce((sum, item) => sum + item.size, 0);
    dom.queueSummary.textContent = `登録待ち: ${items.length}件（合計 ${formatBytes(totalBytes)}）`;
    dom.clearQueueBtn.disabled = items.length === 0;
    dom.exportZipBtn.disabled = items.length === 0;

    if (!items.length) {
      dom.queueList.innerHTML = '<p class="empty-state">登録待ちの画像はありません。選手を選択して画像を加工し、「登録待ちキューへ追加」を押してください。</p>';
      return;
    }

    dom.queueList.innerHTML = items.map(item => `
      <article class="queue-card">
        <img class="queue-thumb" src="${escapeHtml(item.previewUrl)}" alt="${escapeHtml(item.playerName)} (${escapeHtml(item.slot)})">
        <div>
          <div class="queue-meta-title">
            <span>${escapeHtml(item.playerName || '名前不明')}</span>
            <span class="pill ${item.slot === 'primary' ? 'is-primary' : 'is-secondary'}">${item.slot === 'primary' ? 'Primary' : 'Secondary'}</span>
            ${item.overwritesPublished ? '<span class="pill is-overwrite">公開済み画像を上書き</span>' : ''}
          </div>
          <div class="queue-meta-sub">
            <span>個人番号: <code class="mono">${escapeHtml(item.playerId)}</code></span>
            <span>所属: ${escapeHtml(item.team || '所属なし')}</span>
            <span>容量: ${escapeHtml(formatBytes(item.size))}</span>
            <span>出力先: <code class="mono">${escapeHtml(item.outputPath)}</code></span>
          </div>
        </div>
        <div class="queue-item-actions">
          <button type="button" class="btn secondary" data-queue-edit="${escapeHtml(item.key)}">再編集</button>
          <button type="button" class="btn danger" data-queue-remove="${escapeHtml(item.key)}">削除</button>
        </div>
      </article>
    `).join('');
  }

  function exportQueueZip() {
    const items = Array.from(state.queue.values()).sort((a, b) => a.outputPath.localeCompare(b.outputPath));
    if (!items.length) return;

    const files = items.map(item => ({
      path: item.outputPath,
      data: item.bytes
    }));
    const zipBlob = window.PlayerPhotoZip.createZipBlob(files);

    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const filename = `jpbl-player-photos-${stamp}.zip`;

    const url = URL.createObjectURL(zipBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  // === イベントバインド ===

  function bindEvents() {
    dom.dataBaseUrlInput.value = state.settings.dataBaseUrl;
    dom.assetsBaseUrlInput.value = state.settings.assetsBaseUrl;

    dom.toggleSettingsBtn.addEventListener('click', () => {
      const nextHidden = !dom.settingsPanel.hidden;
      dom.settingsPanel.hidden = nextHidden;
      dom.toggleSettingsBtn.setAttribute('aria-expanded', String(!nextHidden));
    });

    dom.settingsForm.addEventListener('submit', event => {
      event.preventDefault();
      state.settings = {
        dataBaseUrl: normalizeBaseUrl(dom.dataBaseUrlInput.value, DEFAULT_DATA_BASE_URL),
        assetsBaseUrl: normalizeBaseUrl(dom.assetsBaseUrlInput.value, DEFAULT_ASSETS_BASE_URL)
      };
      dom.dataBaseUrlInput.value = state.settings.dataBaseUrl;
      dom.assetsBaseUrlInput.value = state.settings.assetsBaseUrl;
      saveSettings();
      loadAllData();
    });

    dom.resetSettingsBtn.addEventListener('click', () => {
      state.settings = {
        dataBaseUrl: DEFAULT_DATA_BASE_URL,
        assetsBaseUrl: DEFAULT_ASSETS_BASE_URL
      };
      dom.dataBaseUrlInput.value = state.settings.dataBaseUrl;
      dom.assetsBaseUrlInput.value = state.settings.assetsBaseUrl;
      saveSettings();
      loadAllData();
    });

    dom.reloadDataBtn.addEventListener('click', () => loadAllData());

    dom.searchQuery.addEventListener('input', renderPlayerList);
    dom.filterTeam.addEventListener('change', renderPlayerList);
    dom.filterPhotoStatus.addEventListener('change', renderPlayerList);

    dom.playerList.addEventListener('click', event => {
      const item = event.target.closest('[data-select-player]');
      if (item) selectPlayer(item.dataset.selectPlayer);
    });

    dom.slotInputs.forEach(input => {
      input.addEventListener('change', () => {
        if (!input.checked) return;
        state.slot = input.value === 'secondary' ? 'secondary' : 'primary';
        renderSelectedPlayerBanner();
        renderSlotWarnings();
        updateAddButtonState();
      });
    });

    dom.dropZone.addEventListener('click', () => dom.fileInput.click());
    dom.dropZone.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        dom.fileInput.click();
      }
    });
    dom.dropZone.addEventListener('dragover', event => {
      event.preventDefault();
      dom.dropZone.classList.add('is-dragover');
    });
    dom.dropZone.addEventListener('dragleave', () => dom.dropZone.classList.remove('is-dragover'));
    dom.dropZone.addEventListener('drop', event => {
      event.preventDefault();
      dom.dropZone.classList.remove('is-dragover');
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) loadFileIntoEditor(file);
    });
    dom.fileInput.addEventListener('change', () => {
      const file = dom.fileInput.files && dom.fileInput.files[0];
      if (file) loadFileIntoEditor(file);
      dom.fileInput.value = '';
    });

    dom.zoomSlider.addEventListener('input', () => {
      state.editor.zoom = Number(dom.zoomSlider.value) / 100;
      dom.zoomValue.textContent = `${dom.zoomSlider.value}%`;
      drawCropCanvas();
      reencodePreview();
    });

    dom.qualitySlider.addEventListener('input', () => {
      state.editor.quality = Number(dom.qualitySlider.value) / 100;
      dom.qualityValue.textContent = `${dom.qualitySlider.value}%`;
      reencodePreview();
    });

    dom.fitImageBtn.addEventListener('click', () => {
      if (!state.editor.image) return;
      state.editor.zoom = 1;
      state.editor.offsetX = 0;
      state.editor.offsetY = 0;
      dom.zoomSlider.value = '100';
      dom.zoomValue.textContent = '100%';
      drawCropCanvas();
      reencodePreview();
    });

    dom.toggleGuideCheck.addEventListener('change', () => {
      dom.cropGuide.classList.toggle('is-hidden', !dom.toggleGuideCheck.checked);
    });

    // キャンバス上のドラッグによる位置調整（マウス・タッチ対応）
    dom.cropCanvas.addEventListener('pointerdown', event => {
      if (!state.editor.image) return;
      state.drag.active = true;
      state.drag.pointerId = event.pointerId;
      state.drag.startX = event.clientX;
      state.drag.startY = event.clientY;
      state.drag.originOffsetX = state.editor.offsetX;
      state.drag.originOffsetY = state.editor.offsetY;
      dom.cropCanvas.setPointerCapture(event.pointerId);
      dom.cropCanvas.classList.add('is-dragging');
    });

    dom.cropCanvas.addEventListener('pointermove', event => {
      if (!state.drag.active || event.pointerId !== state.drag.pointerId) return;
      const rect = dom.cropCanvas.getBoundingClientRect();
      const ratio = rect.width > 0 ? OUTPUT_SIZE / rect.width : 1;
      state.editor.offsetX = state.drag.originOffsetX + (event.clientX - state.drag.startX) * ratio;
      state.editor.offsetY = state.drag.originOffsetY + (event.clientY - state.drag.startY) * ratio;
      drawCropCanvas();
    });

    const endDrag = event => {
      if (!state.drag.active || (event && event.pointerId !== state.drag.pointerId)) return;
      state.drag.active = false;
      state.drag.pointerId = null;
      dom.cropCanvas.classList.remove('is-dragging');
      reencodePreview();
    };
    dom.cropCanvas.addEventListener('pointerup', endDrag);
    dom.cropCanvas.addEventListener('pointercancel', endDrag);

    // ホイールでの拡大・縮小
    dom.cropCanvas.addEventListener('wheel', event => {
      if (!state.editor.image) return;
      event.preventDefault();
      const current = Number(dom.zoomSlider.value);
      const step = event.deltaY < 0 ? 10 : -10;
      const next = Math.min(400, Math.max(100, current + step));
      if (next === current) return;
      dom.zoomSlider.value = String(next);
      state.editor.zoom = next / 100;
      dom.zoomValue.textContent = `${next}%`;
      drawCropCanvas();
      reencodePreview();
    }, { passive: false });

    dom.addQueueBtn.addEventListener('click', addCurrentToQueue);
    dom.clearQueueBtn.addEventListener('click', clearQueue);
    dom.exportZipBtn.addEventListener('click', exportQueueZip);

    dom.queueList.addEventListener('click', event => {
      const editBtn = event.target.closest('[data-queue-edit]');
      if (editBtn) {
        editQueueItem(editBtn.dataset.queueEdit);
        return;
      }
      const removeBtn = event.target.closest('[data-queue-remove]');
      if (removeBtn) {
        removeQueueItem(removeBtn.dataset.queueRemove);
      }
    });
  }

  bindEvents();
  drawCropCanvas();
  loadAllData();
})();
