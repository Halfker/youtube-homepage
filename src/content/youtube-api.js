(function (global) {
  const ext = typeof browser !== 'undefined' ? browser : chrome;
  let bridgeInjected = false;
  let cachedCfg = null;

  function injectBridge() {
    if (bridgeInjected || document.getElementById('yt-wl-page-bridge')) {
      bridgeInjected = true;
      return;
    }
    try {
      const s = document.createElement('script');
      s.id = 'yt-wl-page-bridge';
      s.src = ext.runtime.getURL('src/content/page-bridge.js');
      (document.head || document.documentElement).appendChild(s);
      bridgeInjected = true;
    } catch (e) {}
  }

  function getCfgFromBridge(timeout = 350) {
    injectBridge();
    return new Promise((resolve) => {
      const reqId = 'r_' + Math.random().toString(36).slice(2);
      let done = false;

      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          window.removeEventListener('yt-wl-bridge-response', onMsg);
          resolve(null);
        }
      }, timeout);

      function onMsg(e) {
        const d = e.detail || {};
        if (d.requestId === reqId) {
          done = true;
          clearTimeout(timer);
          window.removeEventListener('yt-wl-bridge-response', onMsg);
          resolve(d.success ? d.data : null);
        }
      }

      window.addEventListener('yt-wl-bridge-response', onMsg);
      window.dispatchEvent(
        new CustomEvent('yt-wl-bridge-request', {
          detail: { requestId: reqId, type: 'GET_YTCFG' }
        })
      );
    });
  }

  function parseCfgFromHtml(html) {
    const src = html || document.documentElement.innerHTML;
    const key = src.match(/"INNERTUBE_API_KEY"\s*:\s*"([^"]+)"/);
    const ver = src.match(/"INNERTUBE_CONTEXT_CLIENT_VERSION"\s*:\s*"([^"]+)"/);
    const sess = src.match(/"SESSION_INDEX"\s*:\s*"(\d+)"/);
    const deleg = src.match(/"DELEGATED_SESSION_ID"\s*:\s*"([^"]+)"/);
    const sync = src.match(/"DATASYNC_ID"\s*:\s*"([^"]+)"/);

    const clientVersion = ver ? ver[1] : '2.20250201.00.00';
    return {
      apiKey: key ? key[1] : null,
      clientName: 1,
      clientVersion,
      sessionIndex: sess ? sess[1] : '0',
      delegatedSessionId: deleg ? deleg[1] : null,
      datasyncId: sync ? sync[1] : null,
      context: {
        client: {
          hl: document.documentElement.lang || 'en',
          gl: 'US',
          clientName: 'WEB',
          clientVersion,
          platform: 'DESKTOP'
        }
      }
    };
  }

  async function getYtCfg() {
    if (cachedCfg && cachedCfg.apiKey && cachedCfg.context) {
      return cachedCfg;
    }
    const fromBridge = await getCfgFromBridge();
    if (fromBridge && fromBridge.context) {
      cachedCfg = fromBridge;
      return fromBridge;
    }
    cachedCfg = parseCfgFromHtml();
    return cachedCfg;
  }

  function getCookie(name) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = document.cookie.match(new RegExp('(?:^|;\\s*)' + escaped + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : null;
  }

  async function sha1(str) {
    const buf = new TextEncoder().encode(str);
    const hash = await crypto.subtle.digest('SHA-1', buf);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  async function getSapisidHeader() {
    const origin = window.location.origin || 'https://www.youtube.com';
    const ts = Math.floor(Date.now() / 1000);
    const sapisid = getCookie('SAPISID');
    const p1 = getCookie('__Secure-1PAPISID');
    const p3 = getCookie('__Secure-3PAPISID');

    const base = sapisid || p3 || p1;
    if (!base) return null;

    const parts = [];
    parts.push(`SAPISIDHASH ${ts}_${await sha1(`${ts} ${base} ${origin}`)}`);
    if (p1) parts.push(`SAPISID1PHASH ${ts}_${await sha1(`${ts} ${p1} ${origin}`)}`);
    if (p3) parts.push(`SAPISID3PHASH ${ts}_${await sha1(`${ts} ${p3} ${origin}`)}`);

    return parts.join(' ');
  }

  async function makeHeaders(cfg) {
    const auth = await getSapisidHeader();
    const headers = {
      'Content-Type': 'application/json',
      'X-Origin': window.location.origin || 'https://www.youtube.com',
      'X-Youtube-Client-Name': String(cfg.clientName || 1),
      'X-Youtube-Client-Version': String(cfg.clientVersion || '2.20250201.00.00'),
      'X-Goog-AuthUser': String(cfg.sessionIndex || '0')
    };

    if (auth) headers['Authorization'] = auth;

    if (cfg.delegatedSessionId) {
      headers['X-Goog-PageId'] = cfg.delegatedSessionId;
    } else if (cfg.datasyncId && cfg.datasyncId.includes('||')) {
      const pageId = cfg.datasyncId.split('||')[0];
      if (pageId) headers['X-Goog-PageId'] = pageId;
    }

    return headers;
  }

  function toSeconds(str) {
    if (!str || typeof str !== 'string') return 0;
    const nums = str.trim().split(':').map((n) => parseInt(n, 10));
    if (nums.some(isNaN)) return 0;
    if (nums.length === 3) return nums[0] * 3600 + nums[1] * 60 + nums[2];
    if (nums.length === 2) return nums[0] * 60 + nums[1];
    return nums[0] || 0;
  }

  function getText(node) {
    if (!node) return '';
    if (typeof node === 'string') return node;
    if (node.simpleText) return node.simpleText;
    if (Array.isArray(node.runs)) return node.runs.map((r) => r.text || '').join('');
    return '';
  }

  function parseVideoItem(r, idx) {
    if (!r || !r.videoId) return null;

    const videoId = r.videoId;
    let setVideoId = r.setVideoId || null;

    if (!setVideoId && r.menu?.menuRenderer?.items) {
      for (const item of r.menu.menuRenderer.items) {
        const actions = item.menuServiceItemRenderer?.serviceEndpoint?.playlistEditEndpoint?.actions;
        if (Array.isArray(actions)) {
          for (const a of actions) {
            if (a.setVideoId) {
              setVideoId = a.setVideoId;
              break;
            }
          }
        }
      }
    }

    const title = getText(r.title) || 'Untitled';
    const byline = r.shortBylineText?.runs?.[0];
    const channelName = byline ? byline.text : getText(r.shortBylineText) || '';
    const channelUrl = byline?.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl || '';

    let thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    const thumbs = r.thumbnail?.thumbnails;
    if (Array.isArray(thumbs) && thumbs.length > 0) {
      const last = thumbs[thumbs.length - 1];
      if (last?.url) thumbnail = last.url;
    }

    const durationText = getText(r.lengthText) || '';
    const durationSeconds = r.lengthSeconds
      ? parseInt(r.lengthSeconds, 10)
      : toSeconds(durationText);

    const videoInfoText = getText(r.videoInfo) || '';

    let percentWatched = 0;
    if (Array.isArray(r.thumbnailOverlays)) {
      for (const ov of r.thumbnailOverlays) {
        const pct = ov.thumbnailOverlayResumePlaybackRenderer?.percentDurationWatched;
        if (typeof pct === 'number') percentWatched = pct;
      }
    }

    return {
      videoId,
      setVideoId,
      title,
      channelName,
      channelUrl,
      thumbnail,
      durationText,
      durationSeconds,
      videoInfoText,
      percentWatched,
      index: typeof idx === 'number' ? idx : 0
    };
  }

  function collectPlaylistVideos(node, out = [], seen = new Set()) {
    if (!node || typeof node !== 'object') return out;

    if (node.playlistVideoRenderer) {
      const v = parseVideoItem(node.playlistVideoRenderer, out.length);
      if (v && !seen.has(v.videoId)) {
        seen.add(v.videoId);
        out.push(v);
      }
      return out;
    }

    if (Array.isArray(node)) {
      for (const item of node) collectPlaylistVideos(item, out, seen);
    } else {
      for (const k of Object.keys(node)) {
        if (k === 'responseContext' || k === 'frameworkUpdates' || k === 'playerOverlays') continue;
        collectPlaylistVideos(node[k], out, seen);
      }
    }

    return out;
  }

  async function fetchViaBrowseApi() {
    const cfg = await getYtCfg();
    if (!cfg?.context) throw new Error('No ytcfg');

    const headers = await makeHeaders(cfg);
    if (!headers['Authorization']) throw new Error('No auth cookie');

    const url = cfg.apiKey
      ? `https://www.youtube.com/youtubei/v1/browse?key=${encodeURIComponent(cfg.apiKey)}&prettyPrint=false`
      : 'https://www.youtube.com/youtubei/v1/browse?prettyPrint=false';

    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({
        context: cfg.context,
        browseId: 'VLWL'
      })
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    return collectPlaylistVideos(json);
  }

  async function fetchViaPlaylistPage() {
    const res = await fetch('https://www.youtube.com/playlist?list=WL', {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'text/html' }
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();

    if (!cachedCfg?.apiKey) {
      cachedCfg = parseCfgFromHtml(html);
    }

    const m =
      html.match(/var\s+ytInitialData\s*=\s*(\{.+?\});\s*<\/script>/s) ||
      html.match(/window\["ytInitialData"\]\s*=\s*(\{.+?\});/s);

    if (!m?.[1]) throw new Error('ytInitialData not found');
    return collectPlaylistVideos(JSON.parse(m[1]));
  }

  async function fetchWatchLaterVideos() {
    try {
      const list = await fetchViaBrowseApi();
      if (Array.isArray(list) && list.length > 0) return list;
    } catch (e) {
      // fall back to HTML scrape
    }
    return await fetchViaPlaylistPage();
  }

  async function editPlaylist(actions) {
    const cfg = await getYtCfg();
    const headers = await makeHeaders(cfg);
    if (!headers['Authorization']) throw new Error('Not logged in');

    const url = cfg.apiKey
      ? `https://www.youtube.com/youtubei/v1/browse/edit_playlist?key=${encodeURIComponent(cfg.apiKey)}&prettyPrint=false`
      : 'https://www.youtube.com/youtubei/v1/browse/edit_playlist?prettyPrint=false';

    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({
        context: cfg.context,
        playlistId: 'WL',
        actions
      })
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  }

  async function addVideoToWatchLater(videoId) {
    return await editPlaylist([{ action: 'ACTION_ADD_VIDEO', addedVideoId: videoId }]);
  }

  async function removeVideoFromWatchLater(videoId, setVideoId) {
    const action = setVideoId
      ? { action: 'ACTION_REMOVE_VIDEO', setVideoId, removedVideoId: videoId }
      : { action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID', removedVideoId: videoId };
    return await editPlaylist([action]);
  }

  async function removeMultipleVideosFromWatchLater(videos) {
    if (!Array.isArray(videos) || !videos.length) return null;
    const actions = videos.map((v) =>
      v.setVideoId
        ? { action: 'ACTION_REMOVE_VIDEO', setVideoId: v.setVideoId, removedVideoId: v.videoId }
        : { action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID', removedVideoId: v.videoId }
    );
    return await editPlaylist(actions);
  }

  global.YTWLApi = {
    fetchWatchLaterVideos,
    addVideoToWatchLater,
    removeVideoFromWatchLater,
    removeMultipleVideosFromWatchLater
  };
})(typeof window !== 'undefined' ? window : this);
