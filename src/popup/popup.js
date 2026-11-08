(function () {
  const ext = typeof browser !== 'undefined' ? browser : chrome;

  const els = {
    enabled: document.getElementById('enabled'),
    feedModeRadios: document.querySelectorAll('input[name="feedMode"]'),
    hideShortsOnHome: document.getElementById('hideShortsOnHome'),
    displayMode: document.getElementById('displayMode'),
    rowCountGroup: document.getElementById('rowCountGroup'),
    customCountGroup: document.getElementById('customCountGroup'),
    rowCount: document.getElementById('rowCount'),
    customVideoCount: document.getElementById('customVideoCount'),
    columnsPerRow: document.getElementById('columnsPerRow'),
    sortOrder: document.getElementById('sortOrder'),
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
    saveStatus: document.getElementById('saveStatus'),
    resetBtn: document.getElementById('resetBtn')
  };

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

  async function updateCacheLabel() {
    const cached = await window.YTWLSettings.getCachedVideos();
    if (!cached || !Array.isArray(cached.videos) || !cached.videos.length) {
      els.cacheInfoText.textContent = 'No cached videos';
      els.cacheInfoText.style.color = '#aaaaaa';
      return;
    }

    const count = cached.videos.length;
    const sec = Math.max(0, Math.floor((Date.now() - (cached.timestamp || 0)) / 1000));
    let age = 'just now';
    if (sec >= 3600) age = `${Math.floor(sec / 3600)}h ago`;
    else if (sec >= 60) age = `${Math.floor(sec / 60)}m ago`;

    els.cacheInfoText.textContent = `${count} videos (${age})`;
    els.cacheInfoText.style.color = '#2ecc71';
  }

  function fillForm(s) {
    els.enabled.checked = Boolean(s.enabled);
    els.feedModeRadios.forEach((r) => {
      r.checked = r.value === (s.feedMode || 'prepend');
    });

    els.hideShortsOnHome.checked = Boolean(s.hideShortsOnHome);
    els.displayMode.value = s.displayMode || 'rows';
    toggleCountInputs(els.displayMode.value);

    els.rowCount.value = String(s.rowCount || 2);
    els.customVideoCount.value = String(s.customVideoCount || 8);
    els.columnsPerRow.value = String(s.columnsPerRow || 4);
    els.sortOrder.value = s.sortOrder || 'default';

    els.showOneClickRemove.checked = Boolean(s.showOneClickRemove);
    els.showLoadMoreButton.checked = Boolean(s.showLoadMoreButton);
    els.showAddButtonOnFeed.checked = Boolean(s.showAddButtonOnFeed);
    els.showDurationFilters.checked = Boolean(s.showDurationFilters);
    els.showCleanWatchedButton.checked = Boolean(s.showCleanWatchedButton);
    els.autoHideWatched.checked = Boolean(s.autoHideWatched);

    const ttl = s.cacheTtlMinutes !== undefined ? s.cacheTtlMinutes : 10;
    els.cacheTtlMinutes.value = String(ttl);
  }

  function readForm() {
    let feedMode = 'prepend';
    els.feedModeRadios.forEach((r) => {
      if (r.checked) feedMode = r.value;
    });

    return {
      enabled: els.enabled.checked,
      feedMode,
      hideShortsOnHome: els.hideShortsOnHome.checked,
      displayMode: els.displayMode.value,
      rowCount: Math.max(1, parseInt(els.rowCount.value, 10) || 2),
      customVideoCount: Math.max(1, Math.min(50, parseInt(els.customVideoCount.value, 10) || 8)),
      columnsPerRow: Math.max(3, Math.min(5, parseInt(els.columnsPerRow.value, 10) || 4)),
      sortOrder: els.sortOrder.value,
      showOneClickRemove: els.showOneClickRemove.checked,
      showLoadMoreButton: els.showLoadMoreButton.checked,
      showAddButtonOnFeed: els.showAddButtonOnFeed.checked,
      showDurationFilters: els.showDurationFilters.checked,
      showCleanWatchedButton: els.showCleanWatchedButton.checked,
      autoHideWatched: els.autoHideWatched.checked,
      cacheTtlMinutes: parseInt(els.cacheTtlMinutes.value, 10) || 0
    };
  }

  async function onChange() {
    toggleCountInputs(els.displayMode.value);
    await window.YTWLSettings.saveSettings(readForm());
    showStatus('Saved');
  }

  async function init() {
    const s = await window.YTWLSettings.getSettings();
    fillForm(s);
    await updateCacheLabel();

    document.querySelectorAll('input, select').forEach((el) => {
      el.addEventListener('change', onChange);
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
      fillForm(defaults);
      showStatus('Defaults restored');
    });
  }

  init();
})();
