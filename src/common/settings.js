(function (global) {
  const ext = typeof browser !== 'undefined' ? browser : chrome;

  const DEFAULT_SETTINGS = {
    enabled: true,
    displayMode: 'rows', // 'rows' or 'custom_count'
    rowCount: 2,
    customVideoCount: 8,
    columnsPerRow: 4,
    feedMode: 'prepend', // 'prepend' or 'replace'
    hideShortsOnHome: false,
    sortOrder: 'default', // 'default', 'reverse', 'in_progress', 'random'
    showOneClickRemove: true,
    showLoadMoreButton: true,
    showAddButtonOnFeed: false,
    autoHideWatched: false,
    watchedThreshold: 90,
    showDurationFilters: true,
    showCleanWatchedButton: true,
    collapsed: false,
    cacheTtlMinutes: 10
  };

  const CACHE_KEY = 'yt_wl_cached_videos_v1';
  const SETTINGS_KEY = 'yt_wl_settings_v1';

  async function getSettings() {
    try {
      const res = await ext.storage.local.get(SETTINGS_KEY);
      return { ...DEFAULT_SETTINGS, ...(res[SETTINGS_KEY] || {}) };
    } catch (e) {
      return { ...DEFAULT_SETTINGS };
    }
  }

  async function saveSettings(patch) {
    const current = await getSettings();
    const updated = { ...current, ...patch };
    await ext.storage.local.set({ [SETTINGS_KEY]: updated });
    return updated;
  }

  async function getCachedVideos() {
    try {
      const res = await ext.storage.local.get(CACHE_KEY);
      return res[CACHE_KEY] || null;
    } catch (e) {
      return null;
    }
  }

  async function setCachedVideos(videos) {
    try {
      const data = {
        timestamp: Date.now(),
        videos: Array.isArray(videos) ? videos : []
      };
      await ext.storage.local.set({ [CACHE_KEY]: data });
      return data;
    } catch (e) {
      return null;
    }
  }

  async function clearCachedVideos() {
    try {
      await ext.storage.local.remove(CACHE_KEY);
    } catch (e) {
      // ignore
    }
  }

  function onSettingsChanged(cb) {
    ext.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[SETTINGS_KEY]) {
        cb({
          ...DEFAULT_SETTINGS,
          ...(changes[SETTINGS_KEY].newValue || {})
        });
      }
    });
  }

  global.YTWLSettings = {
    DEFAULT_SETTINGS,
    CACHE_KEY,
    SETTINGS_KEY,
    getSettings,
    saveSettings,
    getCachedVideos,
    setCachedVideos,
    clearCachedVideos,
    onSettingsChanged
  };
})(typeof window !== 'undefined' ? window : this);
