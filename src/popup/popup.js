(function () {
  const ext = typeof browser !== 'undefined' ? browser : chrome;

  const els = {
    enabled: document.getElementById('enabled'),
    playlistList: document.getElementById('playlistList'),
    detectPlaylistsBtn: document.getElementById('detectPlaylistsBtn'),
    customPlaylistInput: document.getElementById('customPlaylistInput'),
    addPlaylistBtn: document.getElementById('addPlaylistBtn'),
    feedModeRadios: document.querySelectorAll('input[name="feedMode"]'),
    hideShortsOnHome: document.getElementById('hideShortsOnHome'),
    displayMode: document.getElementById('displayMode'),
    rowCountGroup: document.getElementById('rowCountGroup'),
    customCountGroup: document.getElementById('customCountGroup'),
    rowCount: document.getElementById('rowCount'),
    customVideoCount: document.getElementById('customVideoCount'),
    columnsPerRow: document.getElementById('columnsPerRow'),
    syncGridWithYoutube: document.getElementById('syncGridWithYoutube'),
    shelfBgTheme: document.getElementById('shelfBgTheme'),
    customBgGroup: document.getElementById('customBgGroup'),
    shelfCustomColor: document.getElementById('shelfCustomColor'),
    shelfCustomOpacity: document.getElementById('shelfCustomOpacity'),
    opacityVal: document.getElementById('opacityVal'),
    showChannelLogo: document.getElementById('showChannelLogo'),
    showViewCount: document.getElementById('showViewCount'),
    showUploadDate: document.getElementById('showUploadDate'),
    sortOrder: document.getElementById('sortOrder'),
    showSurpriseMeButton: document.getElementById('showSurpriseMeButton'),
    showOneClickRemove: document.getElementById('showOneClickRemove'),
    showLoadMoreButton: document.getElementById('showLoadMoreButton'),
    showAddButtonOnFeed: document.getElementById('showAddButtonOnFeed'),
    showDurationFilters: document.getElementById('showDurationFilters'),
    showCleanWatchedButton: document.getElementById('showCleanWatchedButton'),
    autoHideWatched: document.getElementById('autoHideWatched'),
    cacheInfoText: document.getElementById('cacheInfoText'),
    syncCacheBtn: document.getElementById('syncCacheBtn'),
    clearCacheBtn: document.getElementById('clearCacheBtn'),
    cacheTtlMinutes: document.getElementById('cacheTtlMinutes'),
    showCacheIndicator: document.getElementById('showCacheIndicator'),
    saveStatus: document.getElementById('saveStatus'),
    resetBtn: document.getElementById('resetBtn')
  };

  let currentShelves = [];
  let timer = null;

  function showStatus(text = 'Saved') {
    els.saveStatus.textContent = text;
    els.saveStatus.classList.add('saved');
    clearTimeout(timer);
    timer = setTimeout(() => {
      els.saveStatus.textContent = 'Auto-saves on change';
      els.saveStatus.classList.remove('saved');
    }, 1500);
  }

  function toggleCountInputs(mode) {
    const isCustom = mode === 'custom_count';
    els.rowCountGroup.classList.toggle('hidden', isCustom);
    els.customCountGroup.classList.toggle('hidden', !isCustom);
  }

  function toggleCustomBgInputs(theme) {
    els.customBgGroup.classList.toggle('hidden', theme !== 'custom');
  }

  function mergeShelvesWithKnown(shelves, known) {
    const result = Array.isArray(shelves) ? shelves.map((s) => ({ ...s })) : [];
    const seen = new Set(result.map((s) => s.id));

    if (!seen.has('WL')) {
      result.unshift({ id: 'WL', title: 'Watch Later', enabled: true });
      seen.add('WL');
    }

    for (const kp of known) {
      if (kp && kp.id && !seen.has(kp.id)) {
        result.push({ id: kp.id, title: kp.title || kp.id, enabled: false });
        seen.add(kp.id);
      } else if (kp && kp.id && kp.title) {
        const idx = result.findIndex((s) => s.id === kp.id);
        if (idx !== -1 && (!result[idx].title || result[idx].title === kp.id)) {
          result[idx].title = kp.title;
        }
      }
    }
    return result;
  }

  function renderPlaylistList() {
    while (els.playlistList.firstChild) {
      els.playlistList.removeChild(els.playlistList.firstChild);
    }

    currentShelves.forEach((shelf, idx) => {
      const row = document.createElement('div');
      row.className = 'playlist-item';

      const label = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = shelf.enabled !== false;
      cb.addEventListener('change', async () => {
        currentShelves[idx].enabled = cb.checked;
        await saveAll();
      });

      const titleSpan = document.createElement('span');
      titleSpan.className = 'playlist-title';
      titleSpan.textContent = shelf.title || shelf.id;
      titleSpan.title = `${shelf.title || shelf.id} (${shelf.id})`;

      label.appendChild(cb);
      label.appendChild(titleSpan);

      if (shelf.id !== 'WL' && shelf.id !== 'LL') {
        const idTag = document.createElement('span');
        idTag.className = 'playlist-id-tag';
        idTag.textContent = shelf.id.slice(0, 10);
        label.appendChild(idTag);
      }

      const controls = document.createElement('div');
      controls.className = 'playlist-controls';

      if (idx > 0) {
        const upBtn = document.createElement('button');
        upBtn.type = 'button';
        upBtn.className = 'icon-mini-btn';
        upBtn.textContent = '▲';
        upBtn.title = 'Move shelf up';
        upBtn.addEventListener('click', async () => {
          const tmp = currentShelves[idx - 1];
          currentShelves[idx - 1] = currentShelves[idx];
          currentShelves[idx] = tmp;
          renderPlaylistList();
          await saveAll();
        });
        controls.appendChild(upBtn);
      }

      if (idx < currentShelves.length - 1) {
        const downBtn = document.createElement('button');
        downBtn.type = 'button';
        downBtn.className = 'icon-mini-btn';
        downBtn.textContent = '▼';
        downBtn.title = 'Move shelf down';
        downBtn.addEventListener('click', async () => {
          const tmp = currentShelves[idx + 1];
          currentShelves[idx + 1] = currentShelves[idx];
          currentShelves[idx] = tmp;
          renderPlaylistList();
          await saveAll();
        });
        controls.appendChild(downBtn);
      }

      if (shelf.id !== 'WL') {
        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'icon-mini-btn danger';
        rmBtn.textContent = '✕';
        rmBtn.title = 'Remove from list';
        rmBtn.addEventListener('click', async () => {
          currentShelves.splice(idx, 1);
          renderPlaylistList();
          await saveAll();
        });
        controls.appendChild(rmBtn);
      }

      row.appendChild(label);
      row.appendChild(controls);
      els.playlistList.appendChild(row);
    });
  }

  async function updateCacheLabel() {
    const map = await window.YTWLSettings.getAllCachedPlaylists();
    const entries = Object.values(map).filter((e) => e && Array.isArray(e.videos) && e.videos.length > 0);
    if (!entries.length) {
      els.cacheInfoText.textContent = 'No cached playlists';
      els.cacheInfoText.style.color = '#aaaaaa';
      return;
    }

    const totalVideos = entries.reduce((acc, e) => acc + e.videos.length, 0);
    const latestTs = Math.max(...entries.map((e) => e.timestamp || 0));
    const sec = Math.max(0, Math.floor((Date.now() - latestTs) / 1000));
    let age = 'just now';
    if (sec >= 3600) age = `${Math.floor(sec / 3600)}h ago`;
    else if (sec >= 60) age = `${Math.floor(sec / 60)}m ago`;

    els.cacheInfoText.textContent = `${entries.length} shelf(s), ${totalVideos} videos (${age})`;
    els.cacheInfoText.style.color = '#2ecc71';
  }

  function fillForm(s, known) {
    els.enabled.checked = Boolean(s.enabled);
    currentShelves = mergeShelvesWithKnown(s.shelves, known);
    renderPlaylistList();

    els.feedModeRadios.forEach((r) => {
      r.checked = r.value === (s.feedMode || 'prepend');
    });

    els.hideShortsOnHome.checked = Boolean(s.hideShortsOnHome);
    els.displayMode.value = s.displayMode || 'rows';
    toggleCountInputs(els.displayMode.value);

    els.rowCount.value = String(s.rowCount || 2);
    els.customVideoCount.value = String(s.customVideoCount || 8);
    els.columnsPerRow.value = String(s.columnsPerRow || 4);
    els.syncGridWithYoutube.checked = Boolean(s.syncGridWithYoutube);

    els.shelfBgTheme.value = s.shelfBgTheme || 'default';
    toggleCustomBgInputs(els.shelfBgTheme.value);
    els.shelfCustomColor.value = s.shelfCustomColor || '#1a2433';
    const op = s.shelfCustomOpacity !== undefined ? s.shelfCustomOpacity : 85;
    els.shelfCustomOpacity.value = String(op);
    els.opacityVal.textContent = String(op);

    els.showChannelLogo.checked = s.showChannelLogo !== false;
    els.showViewCount.checked = s.showViewCount !== false;
    els.showUploadDate.checked = s.showUploadDate !== false;

    els.sortOrder.value = s.sortOrder || 'default';
    els.showSurpriseMeButton.checked = s.showSurpriseMeButton !== false;
    els.showOneClickRemove.checked = Boolean(s.showOneClickRemove);
    els.showLoadMoreButton.checked = Boolean(s.showLoadMoreButton);
    els.showAddButtonOnFeed.checked = Boolean(s.showAddButtonOnFeed);
    els.showDurationFilters.checked = Boolean(s.showDurationFilters);
    els.showCleanWatchedButton.checked = Boolean(s.showCleanWatchedButton);
    els.autoHideWatched.checked = Boolean(s.autoHideWatched);

    const ttl = s.cacheTtlMinutes !== undefined ? s.cacheTtlMinutes : 10;
    els.cacheTtlMinutes.value = String(ttl);
    els.showCacheIndicator.checked = s.showCacheIndicator !== false;
  }

  function readForm() {
    let feedMode = 'prepend';
    els.feedModeRadios.forEach((r) => {
      if (r.checked) feedMode = r.value;
    });

    return {
      enabled: els.enabled.checked,
      shelves: currentShelves,
      feedMode,
      hideShortsOnHome: els.hideShortsOnHome.checked,
      displayMode: els.displayMode.value,
      rowCount: Math.max(1, parseInt(els.rowCount.value, 10) || 2),
      customVideoCount: Math.max(1, Math.min(50, parseInt(els.customVideoCount.value, 10) || 8)),
      columnsPerRow: Math.max(2, Math.min(6, parseInt(els.columnsPerRow.value, 10) || 4)),
      syncGridWithYoutube: els.syncGridWithYoutube.checked,
      shelfBgTheme: els.shelfBgTheme.value,
      shelfCustomColor: els.shelfCustomColor.value,
      shelfCustomOpacity: parseInt(els.shelfCustomOpacity.value, 10) || 85,
      showChannelLogo: els.showChannelLogo.checked,
      showViewCount: els.showViewCount.checked,
      showUploadDate: els.showUploadDate.checked,
      sortOrder: els.sortOrder.value,
      showSurpriseMeButton: els.showSurpriseMeButton.checked,
      showOneClickRemove: els.showOneClickRemove.checked,
      showLoadMoreButton: els.showLoadMoreButton.checked,
      showAddButtonOnFeed: els.showAddButtonOnFeed.checked,
      showDurationFilters: els.showDurationFilters.checked,
      showCleanWatchedButton: els.showCleanWatchedButton.checked,
      autoHideWatched: els.autoHideWatched.checked,
      cacheTtlMinutes: parseInt(els.cacheTtlMinutes.value, 10) || 0,
      showCacheIndicator: els.showCacheIndicator.checked
    };
  }

  async function saveAll() {
    toggleCountInputs(els.displayMode.value);
    toggleCustomBgInputs(els.shelfBgTheme.value);
    els.opacityVal.textContent = els.shelfCustomOpacity.value;
    await window.YTWLSettings.saveSettings(readForm());
    showStatus('Saved');
  }

  async function handleAddCustomPlaylist() {
    const raw = els.customPlaylistInput.value;
    const id = window.YTWLSettings.extractPlaylistId(raw);
    if (!id) {
      showStatus('Invalid Playlist URL/ID');
      return;
    }

    const existing = currentShelves.find((s) => s.id === id);
    if (existing) {
      existing.enabled = true;
    } else {
      currentShelves.push({ id, title: id, enabled: true });
    }

    els.customPlaylistInput.value = '';
    renderPlaylistList();
    await saveAll();
  }

  async function init() {
    const [s, known] = await Promise.all([
      window.YTWLSettings.getSettings(),
      window.YTWLSettings.getKnownPlaylists()
    ]);

    fillForm(s, known);
    await updateCacheLabel();

    document.querySelectorAll('#settingsForm input:not(#customPlaylistInput), #settingsForm select').forEach((node) => {
      if (node.closest('#playlistList')) return;
      node.addEventListener('change', saveAll);
      if (node.type === 'range' || node.type === 'color') {
        node.addEventListener('input', saveAll);
      }
    });

    els.enabled.addEventListener('change', saveAll);

    els.addPlaylistBtn.addEventListener('click', handleAddCustomPlaylist);
    els.customPlaylistInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAddCustomPlaylist();
      }
    });

    els.detectPlaylistsBtn.addEventListener('click', async () => {
      els.detectPlaylistsBtn.textContent = 'Scanning...';
      els.detectPlaylistsBtn.disabled = true;
      try {
        if (ext.tabs?.query) {
          const tabs = await ext.tabs.query({ url: '*://*.youtube.com/*' });
          for (const t of tabs) {
            if (t.id) {
              try {
                const res = await ext.tabs.sendMessage(t.id, { type: 'DISCOVER_PLAYLISTS' });
                if (res && Array.isArray(res.playlists)) {
                  currentShelves = mergeShelvesWithKnown(currentShelves, res.playlists);
                  renderPlaylistList();
                  await saveAll();
                }
              } catch (e) {}
            }
          }
        }
        const latestKnown = await window.YTWLSettings.getKnownPlaylists();
        currentShelves = mergeShelvesWithKnown(currentShelves, latestKnown);
        renderPlaylistList();
        showStatus('Playlists updated');
      } finally {
        els.detectPlaylistsBtn.textContent = 'Detect Playlists';
        els.detectPlaylistsBtn.disabled = false;
      }
    });

    els.syncCacheBtn.addEventListener('click', async () => {
      els.syncCacheBtn.textContent = '...';
      els.syncCacheBtn.disabled = true;
      try {
        if (ext.tabs?.query) {
          const tabs = await ext.tabs.query({ url: '*://*.youtube.com/*' });
          for (const t of tabs) {
            if (t.id) {
              try {
                await ext.tabs.sendMessage(t.id, { type: 'FORCE_SYNC_CACHE' });
              } catch (e) {}
            }
          }
        }
        await updateCacheLabel();
        showStatus('Cache synced');
      } finally {
        els.syncCacheBtn.textContent = 'Sync';
        els.syncCacheBtn.disabled = false;
      }
    });

    els.clearCacheBtn.addEventListener('click', async () => {
      await window.YTWLSettings.clearCachedVideos();
      await updateCacheLabel();
      showStatus('Cache cleared');
    });

    els.resetBtn.addEventListener('click', async () => {
      const defaults = { ...window.YTWLSettings.DEFAULT_SETTINGS };
      await window.YTWLSettings.saveSettings(defaults);
      const latestKnown = await window.YTWLSettings.getKnownPlaylists();
      fillForm(defaults, latestKnown);
      showStatus('Defaults restored');
    });
  }

  init();
})();
