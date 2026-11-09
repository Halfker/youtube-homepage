(function (global) {
  const ext = typeof browser !== 'undefined' ? browser : chrome;

  const DEFAULT_SETTINGS = {
    enabled: true,
    displayMode: 'rows', // 'rows' or 'custom_count'
    rowCount: 2,
    customVideoCount: 8,
    columnsPerRow: 4, // 2..6
    syncGridWithYoutube: false,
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
    showSurpriseMeButton: true,
    collapsed: false,
    cacheTtlMinutes: 10,
    showCacheIndicator: true,

    // Multiple playlist shelves
    shelves: [
      { id: 'WL', title: 'Watch Later', enabled: true }
    ],
    collapsedShelves: {},
    shelfSortOrders: {},

    // Card & Grid metadata visibility (applies to shelves + homepage feed)
    showChannelLogo: true,
    showViewCount: true,
    showUploadDate: true,

    // Shelf background customization
    shelfBgTheme: 'default', // 'default' | 'transparent' | 'solid_dark' | 'glass' | 'custom'
    shelfCustomColor: '#1a2433',
    shelfCustomOpacity: 85
  };

  const LEGACY_CACHE_KEY = 'yt_wl_cached_videos_v1';
  const PLAYLIST_CACHE_KEY = 'yt_wl_playlists_cache_v2';
  const KNOWN_PLAYLISTS_KEY = 'yt_wl_known_playlists_v1';
  const SETTINGS_KEY = 'yt_wl_settings_v1';

  async function getSettings() {
    try {
      const res = await ext.storage.local.get(SETTINGS_KEY);
      const saved = res[SETTINGS_KEY] || {};
      const merged = { ...DEFAULT_SETTINGS, ...saved };
      if (!Array.isArray(merged.shelves) || merged.shelves.length === 0) {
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
      const res = await ext.storage.local.get([PLAYLIST_CACHE_KEY, LEGACY_CACHE_KEY]);
      const map = res[PLAYLIST_CACHE_KEY] || {};
      if (!map.WL && res[LEGACY_CACHE_KEY] && Array.isArray(res[LEGACY_CACHE_KEY].videos)) {
        map.WL = {
          timestamp: res[LEGACY_CACHE_KEY].timestamp || Date.now(),
          title: 'Watch Later',
          videos: res[LEGACY_CACHE_KEY].videos
        };
      }
      return map;
    } catch (e) {
      return {};
    }
  }

  async function getCachedPlaylist(playlistId = 'WL') {
    const map = await getAllCachedPlaylists();
    return map[playlistId] || null;
  }

  async function setCachedPlaylist(playlistId, videos, title) {
    try {
      const map = await getAllCachedPlaylists();
      const entry = {
        timestamp: Date.now(),
        title: title || (map[playlistId] && map[playlistId].title) || playlistId,
        videos: Array.isArray(videos) ? videos : []
      };
      map[playlistId] = entry;
      const toStore = { [PLAYLIST_CACHE_KEY]: map };
      if (playlistId === 'WL') {
        toStore[LEGACY_CACHE_KEY] = { timestamp: entry.timestamp, videos: entry.videos };
      }
      await ext.storage.local.set(toStore);
      return entry;
    } catch (e) {
      return null;
    }
  }

  async function getCachedVideos() {
    return await getCachedPlaylist('WL');
  }

  async function setCachedVideos(videos) {
    return await setCachedPlaylist('WL', videos, 'Watch Later');
  }

  async function clearCachedVideos() {
    try {
      await ext.storage.local.remove([PLAYLIST_CACHE_KEY, LEGACY_CACHE_KEY]);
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
      if (!Array.isArray(list)) return;
      await ext.storage.local.set({ [KNOWN_PLAYLISTS_KEY]: list });
    } catch (e) {}
  }

  function extractPlaylistId(input) {
    if (!input || typeof input !== 'string') return null;
    const trimmed = input.trim();
    if (!trimmed) return null;
    try {
      if (trimmed.includes('list=')) {
        const m = trimmed.match(/[?&]list=([a-zA-Z0-9_-]+)/);
        if (m && m[1]) return m[1];
      }
    } catch (e) {}
    if (/^[a-zA-Z0-9_-]{2,64}$/.test(trimmed)) {
      return trimmed.startsWith('VL') && trimmed.length > 4 ? trimmed.slice(2) : trimmed;
    }
    return null;
  }

  function onSettingsChanged(cb) {
    ext.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[SETTINGS_KEY]) {
        const next = {
          ...DEFAULT_SETTINGS,
          ...(changes[SETTINGS_KEY].newValue || {})
        };
        if (!Array.isArray(next.shelves) || next.shelves.length === 0) {
          next.shelves = [{ id: 'WL', title: 'Watch Later', enabled: true }];
        }
        cb(next);
      }
    });
  }

  global.YTWLSettings = {
    DEFAULT_SETTINGS,
    PLAYLIST_CACHE_KEY,
    SETTINGS_KEY,
    getSettings,
    saveSettings,
    getAllCachedPlaylists,
    getCachedPlaylist,
    setCachedPlaylist,
    getCachedVideos,
    setCachedVideos,
    clearCachedVideos,
    getKnownPlaylists,
    setKnownPlaylists,
    extractPlaylistId,
    onSettingsChanged
  };
})(typeof window !== 'undefined' ? window : this);
