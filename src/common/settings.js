(function (global) {
  const ext = typeof browser !== 'undefined' ? browser : chrome;

  const DEFAULT_SETTINGS = {
    enabled: true,
    displayMode: 'rows',
    rowCount: 2,
    customVideoCount: 8,
    columnsPerRow: 4,
    syncGridWithYoutube: false,
    feedMode: 'prepend',
    hideShortsOnHome: false,
    sortOrder: 'default',
    showOneClickRemove: true,
    showPlaylistPageRemove: true,
    showLoadMoreButton: true,
    showAddButtonOnFeed: false,
    autoHideWatched: false,
    watchedThreshold: 90,
    showDurationFilters: true,
    showCleanWatchedButton: true,
    showSurpriseMeButton: true,
    cacheTtlMinutes: 10,
    showCacheIndicator: true,
    shelves: [{ id: 'WL', title: 'Watch Later', enabled: true }],
    collapsedShelves: {},
    shelfSortOrders: {},
    showChannelLogo: true,
    showViewCount: true,
    showUploadDate: true,
    shelfBgTheme: 'default',
    shelfCustomColor: '#1a2433',
    shelfCustomOpacity: 85
  };

  const PLAYLIST_CACHE_KEY = 'yt_wl_playlists_cache_v2';
  const KNOWN_PLAYLISTS_KEY = 'yt_wl_known_playlists_v1';
  const SETTINGS_KEY = 'yt_wl_settings_v1';

  async function getSettings() {
    try {
      const res = await ext.storage.local.get(SETTINGS_KEY);
      const merged = { ...DEFAULT_SETTINGS, ...(res[SETTINGS_KEY] || {}) };
      if (!Array.isArray(merged.shelves) || !merged.shelves.length) {
        merged.shelves = [{ id: 'WL', title: 'Watch Later', enabled: true }];
      }
      return merged;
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

  async function getAllCachedPlaylists() {
    try {
      const res = await ext.storage.local.get(PLAYLIST_CACHE_KEY);
      return res[PLAYLIST_CACHE_KEY] || {};
    } catch (e) {
      return {};
    }
  }

  async function setCachedPlaylist(playlistId, videos, title) {
    try {
      const map = await getAllCachedPlaylists();
      const entry = {
        timestamp: Date.now(),
        title: title || map[playlistId]?.title || playlistId,
        videos: Array.isArray(videos) ? videos : []
      };
      map[playlistId] = entry;
      await ext.storage.local.set({ [PLAYLIST_CACHE_KEY]: map });
      return entry;
    } catch (e) {
      return null;
    }
  }

  async function clearCachedVideos() {
    try {
      await ext.storage.local.remove(PLAYLIST_CACHE_KEY);
    } catch (e) {}
  }

  async function getKnownPlaylists() {
    try {
      const res = await ext.storage.local.get(KNOWN_PLAYLISTS_KEY);
      return Array.isArray(res[KNOWN_PLAYLISTS_KEY]) ? res[KNOWN_PLAYLISTS_KEY] : [];
    } catch (e) {
      return [];
    }
  }

  async function setKnownPlaylists(list) {
    try {
      if (Array.isArray(list)) {
        await ext.storage.local.set({ [KNOWN_PLAYLISTS_KEY]: list });
      }
    } catch (e) {}
  }

  function extractPlaylistId(input) {
    if (!input || typeof input !== 'string') return null;
    const trimmed = input.trim();
    if (!trimmed) return null;
    if (trimmed.includes('list=')) {
      const m = trimmed.match(/[?&]list=([a-zA-Z0-9_-]+)/);
      if (m?.[1]) return m[1];
    }
    if (/^[a-zA-Z0-9_-]{2,64}$/.test(trimmed)) {
      return trimmed.startsWith('VL') && trimmed.length > 4 ? trimmed.slice(2) : trimmed;
    }
    return null;
  }

  function onSettingsChanged(cb) {
    ext.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[SETTINGS_KEY]) {
        const next = { ...DEFAULT_SETTINGS, ...(changes[SETTINGS_KEY].newValue || {}) };
        if (!Array.isArray(next.shelves) || !next.shelves.length) {
          next.shelves = [{ id: 'WL', title: 'Watch Later', enabled: true }];
        }
        cb(next);
      }
    });
  }

  global.YTWLSettings = {
    DEFAULT_SETTINGS,
    getSettings,
    saveSettings,
    getAllCachedPlaylists,
    setCachedPlaylist,
    clearCachedVideos,
    getKnownPlaylists,
    setKnownPlaylists,
    extractPlaylistId,
    onSettingsChanged
  };
})(typeof window !== 'undefined' ? window : this);
