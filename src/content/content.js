(function () {
  const ext = typeof browser !== 'undefined' ? browser : chrome;
  const ROOT_ID = 'yt-wl-shelves-root';
  const TOAST_ID = 'yt-wl-toast-container';
  const TRASH_ICON =
    'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

  let settings = { ...window.YTWLSettings.DEFAULT_SETTINGS };
  const shelfState = new Map();
  let observer = null;

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'className') node.className = v;
      else if (k === 'textContent') node.textContent = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
      else if (k.startsWith('on') && typeof v === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else if (k === 'dataset' && typeof v === 'object') {
        for (const [dk, dv] of Object.entries(v)) node.dataset[dk] = dv;
      } else {
        node.setAttribute(k, String(v));
      }
    }
    const list = Array.isArray(children) ? children : [children];
    for (const c of list) {
      if (c === null || c === undefined || c === false) continue;
      if (typeof c === 'string' || typeof c === 'number') {
        node.appendChild(document.createTextNode(String(c)));
      } else if (c instanceof Node) {
        node.appendChild(c);
      }
    }
    return node;
  }

  function icon(pathData, viewBox = '0 0 24 24', size = 18) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('aria-hidden', 'true');
    const paths = Array.isArray(pathData) ? pathData : [pathData];
    for (const d of paths) {
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    }
    return svg;
  }

  function isHome() {
    const p = window.location.pathname;
    return p === '/' || p === '/index';
  }

  function isPlaylistPage() {
    return window.location.pathname === '/playlist';
  }

  function getCurrentPlaylistId() {
    return new URLSearchParams(window.location.search).get('list');
  }

  function getState(playlistId, fallbackTitle) {
    if (!shelfState.has(playlistId)) {
      shelfState.set(playlistId, {
        id: playlistId,
        title: fallbackTitle || (playlistId === 'WL' ? 'Watch Later' : playlistId),
        videos: [],
        timestamp: 0,
        loading: false,
        error: null,
        extraRows: 0,
        durationFilter: 'all',
        shuffledIds: []
      });
    }
    const st = shelfState.get(playlistId);
    if (fallbackTitle && (!st.title || st.title === playlistId)) {
      st.title = fallbackTitle;
    }
    return st;
  }

  function formatCacheTime(ts) {
    if (!ts) return '';
    const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (sec < 30) return 'cached just now';
    if (sec < 3600) return `cached ${Math.floor(sec / 60)}m ago`;
    return `cached ${Math.floor(sec / 3600)}h ago`;
  }

  function isCacheValid(st) {
    if (!st.timestamp || !st.videos.length) return false;
    const ttl = parseInt(settings.cacheTtlMinutes, 10);
    if (isNaN(ttl) || ttl <= 0) return false;
    return Date.now() - st.timestamp < ttl * 60 * 1000;
  }

  function hexToRgba(hex, opacityPercent) {
    const clean = (hex || '#1a2433').replace('#', '');
    const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    const a = Math.min(1, Math.max(0, (parseInt(opacityPercent, 10) ?? 85) / 100));
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }

  function updateShortsVisibility() {
    if (!isHome()) return;
    const hide = Boolean(settings.enabled && settings.hideShortsOnHome);

    document
      .querySelectorAll(
        'ytd-browse[page-subtype="home"] ytd-rich-section-renderer, ytd-rich-grid-renderer ytd-rich-section-renderer, ytd-browse[page-subtype="home"] ytd-rich-item-renderer'
      )
      .forEach((node) => {
        const isShorts =
          node.querySelector(
            'ytd-rich-shelf-renderer[is-shorts], ytd-reel-shelf-renderer, ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2, a[href^="/shorts/"]'
          ) !== null;
        if (isShorts) {
          node.setAttribute('data-yt-wl-shorts', 'true');
          node.style.display = hide ? 'none' : '';
        }
      });

    document
      .querySelectorAll('ytd-rich-shelf-renderer[is-shorts], ytd-reel-shelf-renderer')
      .forEach((sh) => {
        sh.setAttribute('data-yt-wl-shorts', 'true');
        sh.style.display = hide ? 'none' : '';
      });
  }

  function tagFeedMetadataSpans() {
    if (!isHome() || !settings.enabled) return;

    document
      .querySelectorAll(
        'ytd-browse[page-subtype="home"] #metadata-line, ytd-browse[page-subtype="home"] .yt-content-metadata-view-model__metadata-row'
      )
      .forEach((row) => {
        row
          .querySelectorAll('span.inline-metadata-item, span.yt-core-attributed-string')
          .forEach((sp) => {
            if (sp.hasAttribute('data-yt-wl-meta')) return;
            const txt = (sp.textContent || '').trim().toLowerCase();
            if (!txt) return;
            if (txt.includes('view') || txt.includes('watching') || txt.includes('görüntüleme')) {
              sp.setAttribute('data-yt-wl-meta', 'views');
            } else if (
              txt.includes('ago') ||
              txt.includes('streamed') ||
              txt.includes('premier') ||
              txt.includes('önce') ||
              /\d+\s*(hour|day|week|month|year|minute|second)/i.test(txt)
            ) {
              sp.setAttribute('data-yt-wl-meta', 'date');
            }
          });
      });
  }

  function injectFeedBottomButtons() {
    const existing = document.querySelectorAll('.yt-wl-feed-bottom-btn-wrap');
    if (!isHome() || !settings.enabled || !settings.showAddButtonOnFeed) {
      existing.forEach((b) => b.remove());
      return;
    }

    const wlState = getState('WL', 'Watch Later');
    const wlIds = new Set(wlState.videos.map((v) => v.videoId));
    const items = document.querySelectorAll(
      'ytd-browse[page-subtype="home"] ytd-rich-item-renderer'
    );

    items.forEach((item) => {
      if (item.getAttribute('data-yt-wl-shorts') === 'true') return;

      const link =
        item.querySelector('a#thumbnail[href*="watch?v="]') ||
        item.querySelector('a[href*="/watch?v="]');
      if (!link) return;

      const m = (link.getAttribute('href') || '').match(/[?&]v=([a-zA-Z0-9_-]{11})/);
      if (!m) return;
      const videoId = m[1];

      const inWl = wlIds.has(videoId);
      let wrap = item.querySelector('.yt-wl-feed-bottom-btn-wrap');

      if (wrap) {
        const btn = wrap.querySelector('.yt-wl-feed-bottom-btn');
        if (btn && btn.dataset.inWl !== String(inWl)) {
          btn.dataset.inWl = String(inWl);
          btn.classList.toggle('yt-wl-in-playlist', inWl);
          btn.textContent = inWl ? 'In Watch Later (Remove)' : '+ Watch Later';
        }
        return;
      }

      const btn = el('button', {
        type: 'button',
        className: `yt-wl-feed-bottom-btn ${inWl ? 'yt-wl-in-playlist' : ''}`,
        dataset: { videoId, inWl: String(inWl) },
        textContent: inWl ? 'In Watch Later (Remove)' : '+ Watch Later',
        onClick: async (e) => {
          e.preventDefault();
          e.stopPropagation();
          btn.disabled = true;

          try {
            if (btn.dataset.inWl === 'true') {
              const entry = wlState.videos.find((v) => v.videoId === videoId);
              await window.YTWLApi.removeVideoFromPlaylist('WL', videoId, entry?.setVideoId || null);
              wlState.videos = wlState.videos.filter((v) => v.videoId !== videoId);
              const saved = await window.YTWLSettings.setCachedPlaylist('WL', wlState.videos, 'Watch Later');
              if (saved) wlState.timestamp = saved.timestamp;
              toast('Removed from Watch Later', 'info');
            } else {
              await window.YTWLApi.addVideoToWatchLater(videoId, 'WL');
              toast('Added to Watch Later', 'success');
              await syncShelf('WL', false, true);
            }
            renderAllShelves();
            injectFeedBottomButtons();
          } catch (err) {
            toast('Failed to update Watch Later', 'error');
          } finally {
            btn.disabled = false;
          }
        }
      });

      wrap = el('div', { className: 'yt-wl-feed-bottom-btn-wrap' }, [btn]);
      (item.querySelector('#content') || item).appendChild(wrap);
    });
  }

  function getRowRendererData(item) {
    try {
      const raw = item.wrappedJSObject || item;
      return raw?.data || raw?.__data?.data || raw?.__data || null;
    } catch (e) {
      return null;
    }
  }

  function extractVideoIdFromPlaylistRow(item) {
    const d = getRowRendererData(item);
    if (d?.videoId) return d.videoId;

    const link = item.querySelector(
      'a#video-title[href], a#thumbnail[href], a[href*="/watch?v="], a[href*="/shorts/"]'
    );
    if (!link) return null;

    const href = link.getAttribute('href') || '';
    const m = href.match(/[?&]v=([a-zA-Z0-9_-]{11})/) || href.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
    return m ? m[1] : null;
  }

  function extractSetVideoIdFromPlaylistRow(item, targetVideoId) {
    const d = getRowRendererData(item);
    if (!d || (d.videoId && d.videoId !== targetVideoId)) return null;
    if (d.setVideoId) return d.setVideoId;

    const items = d.menu?.menuRenderer?.items;
    if (Array.isArray(items)) {
      for (const mItem of items) {
        const actions = mItem?.menuServiceItemRenderer?.serviceEndpoint?.playlistEditEndpoint?.actions;
        if (Array.isArray(actions)) {
          const found = actions.find((a) => a.setVideoId);
          if (found) return found.setVideoId;
        }
      }
    }
    return null;
  }

  function renumberPlaylistPageIndices() {
    let n = 1;
    document.querySelectorAll('ytd-playlist-video-renderer #index').forEach((node) => {
      if (/^\d+$/.test((node.textContent || '').trim())) {
        node.textContent = String(n);
      }
      n += 1;
    });
  }

  function injectPlaylistPageButtons() {
    const existing = document.querySelectorAll('.yt-wl-playlist-remove-wrap');
    const playlistId = getCurrentPlaylistId();
    if (!isPlaylistPage() || !playlistId || !settings.enabled || settings.showPlaylistPageRemove === false) {
      existing.forEach((b) => b.remove());
      return;
    }

    document.querySelectorAll('ytd-playlist-video-renderer').forEach((item) => {
      const videoId = extractVideoIdFromPlaylistRow(item);
      if (!videoId) return;

      let wrap = item.querySelector('.yt-wl-playlist-remove-wrap');
      if (wrap) {
        const btn = wrap.querySelector('.yt-wl-playlist-remove-btn');
        if (btn && (btn.dataset.videoId !== videoId || btn.dataset.playlistId !== playlistId)) {
          btn.dataset.videoId = videoId;
          btn.dataset.playlistId = playlistId;
          btn.disabled = false;
          item.classList.remove('yt-wl-playlist-row-removing');
        }
        return;
      }

      const btn = el(
        'button',
        {
          type: 'button',
          className: 'yt-wl-playlist-remove-btn',
          title: 'Remove from playlist',
          dataset: { videoId, playlistId },
          onClick: async (e) => {
            e.preventDefault();
            e.stopPropagation();

            const vid = btn.dataset.videoId;
            const pid = btn.dataset.playlistId || getCurrentPlaylistId() || 'WL';
            if (!vid) return;

            btn.disabled = true;
            item.classList.add('yt-wl-playlist-row-removing');
            const videoTitle = (item.querySelector('#video-title')?.textContent || '').trim() || 'video';

            try {
              let setVideoId =
                extractSetVideoIdFromPlaylistRow(item, vid) ||
                (await window.YTWLApi.getSetVideoIdFromBridge(vid)) ||
                shelfState.get(pid)?.videos.find((v) => v.videoId === vid)?.setVideoId ||
                null;

              await window.YTWLApi.removeVideoFromPlaylist(pid, vid, setVideoId);

              if (shelfState.has(pid)) {
                const st = shelfState.get(pid);
                st.videos = st.videos.filter((v) => v.videoId !== vid);
                const saved = await window.YTWLSettings.setCachedPlaylist(pid, st.videos, st.title);
                if (saved) st.timestamp = saved.timestamp;
              }

              item.remove();
              renumberPlaylistPageIndices();
              toast(`Removed "${videoTitle.slice(0, 40)}"`, 'success');
            } catch (err) {
              btn.disabled = false;
              item.classList.remove('yt-wl-playlist-row-removing');
              toast('Could not remove video from playlist', 'error');
            }
          }
        },
        [
          icon(TRASH_ICON, '0 0 24 24', 16),
          el('span', { className: 'yt-wl-playlist-remove-label', textContent: 'Remove' })
        ]
      );

      wrap = el('div', { className: 'yt-wl-playlist-remove-wrap' }, [btn]);
      const menu = item.querySelector('#menu');
      if (menu?.parentElement) {
        menu.parentElement.insertBefore(wrap, menu);
      } else {
        item.appendChild(wrap);
      }
    });
  }

  function updatePageClasses() {
    const root = document.documentElement;
    const active = isHome() && settings.enabled;

    root.classList.toggle('yt-wl-hide-recommendations', active && settings.feedMode === 'replace');
    root.classList.toggle('yt-wl-hide-shorts-home', active && Boolean(settings.hideShortsOnHome));
    root.classList.toggle('yt-wl-hide-channel-logo', active && !settings.showChannelLogo);
    root.classList.toggle('yt-wl-hide-view-count', active && !settings.showViewCount);
    root.classList.toggle('yt-wl-hide-upload-date', active && !settings.showUploadDate);
    root.classList.toggle('yt-wl-sync-yt-grid', active && Boolean(settings.syncGridWithYoutube));

    if (active && settings.syncGridWithYoutube) {
      root.style.setProperty('--yt-wl-yt-grid-cols', String(getColumns()));
    } else {
      root.style.removeProperty('--yt-wl-yt-grid-cols');
    }

    updateShortsVisibility();
    tagFeedMetadataSpans();
  }

  function toast(msg, type = 'info') {
    let box = document.getElementById(TOAST_ID);
    if (!box) {
      box = el('div', { id: TOAST_ID, className: 'yt-wl-toast-container' });
      document.body.appendChild(box);
    }

    const item = el('div', { className: `yt-wl-toast yt-wl-toast-${type}` }, [
      el('span', { className: 'yt-wl-toast-text', textContent: msg })
    ]);
    box.appendChild(item);

    setTimeout(() => {
      item.classList.add('yt-wl-toast-hide');
      setTimeout(() => item.remove(), 300);
    }, 3000);
  }

  function getColumns() {
    const col = parseInt(settings.columnsPerRow, 10) || 4;
    const w = window.innerWidth;
    if (w < 700) return 1;
    if (w < 1050) return Math.min(2, col);
    if (w < 1350) return Math.min(3, col);
    return col;
  }

  function getDisplayLimit(st) {
    const cols = getColumns();
    if (settings.displayMode === 'custom_count') {
      const base = Math.max(1, parseInt(settings.customVideoCount, 10) || 8);
      return base + st.extraRows * cols;
    }
    const rows = Math.max(1, parseInt(settings.rowCount, 10) || 2);
    return (rows + st.extraRows) * cols;
  }

  function getShelfSortOrder(playlistId) {
    return settings.shelfSortOrders?.[playlistId] || settings.sortOrder || 'default';
  }

  function isShelfCollapsed(playlistId) {
    return Boolean(settings.collapsedShelves?.[playlistId]);
  }

  function getProcessedVideos(st) {
    const threshold = parseInt(settings.watchedThreshold, 10) || 90;
    let list = st.videos.slice();

    if (settings.autoHideWatched) {
      list = list.filter((v) => (v.percentWatched || 0) < threshold);
    }

    if (st.durationFilter !== 'all') {
      list = list.filter((v) => {
        const s = v.durationSeconds || 0;
        if (!s) return true;
        if (st.durationFilter === 'short') return s < 600;
        if (st.durationFilter === 'medium') return s >= 600 && s <= 1800;
        if (st.durationFilter === 'long') return s > 1800;
        return true;
      });
    }

    const order = getShelfSortOrder(st.id);
    if (order === 'reverse') {
      list.reverse();
    } else if (order === 'in_progress') {
      list.sort((a, b) => {
        const ap = a.percentWatched > 0 && a.percentWatched < threshold ? 1 : 0;
        const bp = b.percentWatched > 0 && b.percentWatched < threshold ? 1 : 0;
        if (bp !== ap) return bp - ap;
        if (b.percentWatched !== a.percentWatched) return b.percentWatched - a.percentWatched;
        return a.index - b.index;
      });
    } else if (order === 'random') {
      if (!st.shuffledIds.length) {
        st.shuffledIds = st.videos.map((v) => v.videoId).sort(() => Math.random() - 0.5);
      }
      const rank = new Map(st.shuffledIds.map((id, i) => [id, i]));
      list.sort((a, b) => (rank.get(a.videoId) ?? 9999) - (rank.get(b.videoId) ?? 9999));
    }

    return list;
  }

  function getWatchedList(st) {
    const threshold = parseInt(settings.watchedThreshold, 10) || 90;
    return st.videos.filter((v) => (v.percentWatched || 0) >= threshold);
  }

  async function removeVideo(playlistId, video, cardNode) {
    if (!video?.videoId) return;
    const st = getState(playlistId);

    cardNode.classList.add('yt-wl-card-removing');
    try {
      await window.YTWLApi.removeVideoFromPlaylist(playlistId, video.videoId, video.setVideoId);
      st.videos = st.videos.filter((v) => v.videoId !== video.videoId);
      const saved = await window.YTWLSettings.setCachedPlaylist(playlistId, st.videos, st.title);
      if (saved) st.timestamp = saved.timestamp;
      toast(`Removed "${video.title.slice(0, 40)}"`, 'success');
      renderAllShelves();
      injectFeedBottomButtons();
    } catch (e) {
      cardNode.classList.remove('yt-wl-card-removing');
      toast('Could not remove video from playlist', 'error');
    }
  }

  async function cleanWatched(playlistId) {
    const st = getState(playlistId);
    const watched = getWatchedList(st);
    if (!watched.length) return;

    try {
      toast(`Removing ${watched.length} watched video(s)...`, 'info');
      await window.YTWLApi.removeMultipleVideosFromPlaylist(playlistId, watched);
      const ids = new Set(watched.map((v) => v.videoId));
      st.videos = st.videos.filter((v) => !ids.has(v.videoId));
      const saved = await window.YTWLSettings.setCachedPlaylist(playlistId, st.videos, st.title);
      if (saved) st.timestamp = saved.timestamp;
      toast(`Removed ${watched.length} watched video(s)`, 'success');
      renderAllShelves();
      injectFeedBottomButtons();
    } catch (e) {
      toast('Failed to remove watched videos', 'error');
    }
  }

  function formatVideoMetaText(video) {
    let views = video.viewsText || '';
    let date = video.dateText || '';

    if (!views && !date && video.videoInfoText) {
      const parts = video.videoInfoText.split(/[•·]/).map((s) => s.trim()).filter(Boolean);
      views = parts[0] || '';
      date = parts.slice(1).join(' ');
    }

    const out = [];
    if (settings.showViewCount && views) out.push(views);
    if (settings.showUploadDate && date) out.push(date);
    return out.join(' • ');
  }

  function buildCard(playlistId, video) {
    const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}&list=${encodeURIComponent(playlistId)}`;
    const channelHref = video.channelUrl ? `https://www.youtube.com${video.channelUrl}` : watchUrl;

    const card = el('article', {
      className: 'yt-wl-card',
      dataset: { videoId: video.videoId }
    });

    const thumb = el('a', { className: 'yt-wl-thumb-wrap', href: watchUrl }, [
      el('img', {
        className: 'yt-wl-thumb-img',
        src: video.thumbnail,
        alt: video.title,
        loading: 'lazy'
      }),
      video.durationText
        ? el('span', { className: 'yt-wl-duration-badge', textContent: video.durationText })
        : null,
      video.percentWatched > 0
        ? el('div', { className: 'yt-wl-progress-track' }, [
            el('div', {
              className: 'yt-wl-progress-bar',
              style: { width: `${Math.min(100, Math.max(0, video.percentWatched))}%` }
            })
          ])
        : null,
      settings.showOneClickRemove
        ? el(
            'button',
            {
              type: 'button',
              className: 'yt-wl-remove-btn',
              title: 'Remove from playlist',
              onClick: (e) => {
                e.preventDefault();
                e.stopPropagation();
                removeVideo(playlistId, video, card);
              }
            },
            [
              icon(TRASH_ICON, '0 0 24 24', 16),
              el('span', { className: 'yt-wl-remove-btn-label', textContent: 'Remove' })
            ]
          )
        : null
    ]);

    card.appendChild(thumb);

    const metaText = formatVideoMetaText(video);
    const channelInitial = (video.channelName || 'Y').trim().charAt(0).toUpperCase();

    card.appendChild(
      el('div', { className: 'yt-wl-details-row' }, [
        settings.showChannelLogo
          ? el(
              'a',
              {
                className: 'yt-wl-channel-avatar',
                href: channelHref,
                title: video.channelName
              },
              [el('span', { textContent: channelInitial })]
            )
          : null,

        el('div', { className: 'yt-wl-meta' }, [
          el('a', {
            className: 'yt-wl-video-title',
            href: watchUrl,
            title: video.title,
            textContent: video.title
          }),
          el('div', { className: 'yt-wl-subline' }, [
            el('a', {
              className: 'yt-wl-channel-name',
              href: channelHref,
              textContent: video.channelName
            }),
            metaText ? el('div', { className: 'yt-wl-video-info', textContent: metaText }) : null
          ])
        ])
      ])
    );

    return card;
  }

  function handleSurpriseMe(st, filtered) {
    const pool = filtered.length ? filtered : st.videos;
    if (!pool.length) {
      toast('No videos available to pick from', 'info');
      return;
    }
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    window.location.href = `https://www.youtube.com/watch?v=${encodeURIComponent(chosen.videoId)}&list=${encodeURIComponent(st.id)}`;
  }

  function buildHeader(st, filtered) {
    const collapsed = isShelfCollapsed(st.id);
    const watched = getWatchedList(st);
    const first = filtered[0] || st.videos[0];
    const playlistUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(st.id)}`;
    const playUrl = first
      ? `https://www.youtube.com/watch?v=${encodeURIComponent(first.videoId)}&list=${encodeURIComponent(st.id)}`
      : playlistUrl;

    const shelfIconPath =
      st.id === 'WL'
        ? 'M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm4.2 14.2L11 13V7h1.5v5.2l4.5 2.7-.8 1.3z'
        : 'M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-8 12.5v-9l6 4.5-6 4.5z';

    const left = el('div', { className: 'yt-wl-header-left' }, [
      el('a', { className: 'yt-wl-title-link', href: playlistUrl }, [
        el('span', { className: 'yt-wl-icon-badge' }, [icon(shelfIconPath, '0 0 24 24', 20)]),
        el('h2', { className: 'yt-wl-shelf-title', textContent: st.title || st.id }),
        el('span', { className: 'yt-wl-count-pill', textContent: `${st.videos.length}` })
      ]),

      st.videos.length > 0
        ? el('a', { className: 'yt-wl-action-btn yt-wl-play-all-btn', href: playUrl }, [
            icon('M8 5v14l11-7z', '0 0 24 24', 16),
            el('span', { textContent: 'Play All' })
          ])
        : null,

      settings.showSurpriseMeButton && st.videos.length > 0
        ? el(
            'button',
            {
              type: 'button',
              className: 'yt-wl-action-btn yt-wl-surprise-btn',
              title: 'Pick a random video from this shelf and play it now',
              onClick: () => handleSurpriseMe(st, filtered)
            },
            [
              icon(
                'M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM7.5 18c-.83 0-1.5-.67-1.5-1.5S6.67 15 7.5 15s1.5.67 1.5 1.5S8.33 18 7.5 18zm0-9C6.67 9 6 8.33 6 7.5S6.67 6 7.5 6 9 6.67 9 7.5 8.33 9 7.5 9zm4.5 4.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm4.5 4.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm0-9c-.83 0-1.5-.67-1.5-1.5S15.67 6 16.5 6s1.5.67 1.5 1.5S17.33 9 16.5 9z',
                '0 0 24 24',
                16
              ),
              el('span', { textContent: 'Surprise Me' })
            ]
          )
        : null,

      settings.showCacheIndicator && st.timestamp > 0
        ? el('span', {
            className: 'yt-wl-cache-badge',
            title: `Last synced at ${new Date(st.timestamp).toLocaleTimeString()}`,
            textContent: formatCacheTime(st.timestamp)
          })
        : null
    ]);

    let chips = null;
    if (settings.showDurationFilters && !collapsed) {
      const opts = [
        { id: 'all', label: 'All' },
        { id: 'short', label: '< 10 min' },
        { id: 'medium', label: '10–30 min' },
        { id: 'long', label: '30+ min' }
      ];
      chips = el(
        'div',
        { className: 'yt-wl-filter-chips' },
        opts.map((o) =>
          el('button', {
            type: 'button',
            className: `yt-wl-chip ${st.durationFilter === o.id ? 'yt-wl-chip-active' : ''}`,
            textContent: o.label,
            onClick: () => {
              st.durationFilter = o.id;
              renderAllShelves();
            }
          })
        )
      );
    }

    const activeSort = getShelfSortOrder(st.id);
    const sortSelect = el(
      'select',
      {
        className: 'yt-wl-sort-select',
        onChange: async (e) => {
          const val = e.target.value;
          if (val === 'random') {
            st.shuffledIds = st.videos.map((v) => v.videoId).sort(() => Math.random() - 0.5);
          }
          const shelfSortOrders = { ...(settings.shelfSortOrders || {}), [st.id]: val };
          const patch = { shelfSortOrders };
          if (st.id === 'WL') patch.sortOrder = val;
          settings = await window.YTWLSettings.saveSettings(patch);
          renderAllShelves();
        }
      },
      [
        el('option', { value: 'default', textContent: 'Order: Default' }),
        el('option', { value: 'reverse', textContent: 'Order: Oldest First' }),
        el('option', { value: 'in_progress', textContent: 'Order: In-Progress' }),
        el('option', { value: 'random', textContent: 'Order: Random' })
      ]
    );
    sortSelect.value = activeSort;

    const right = el('div', { className: 'yt-wl-header-right' }, [
      !collapsed ? sortSelect : null,

      !collapsed && activeSort === 'random'
        ? el(
            'button',
            {
              type: 'button',
              className: 'yt-wl-icon-btn',
              title: 'Shuffle',
              onClick: () => {
                st.shuffledIds = st.videos.map((v) => v.videoId).sort(() => Math.random() - 0.5);
                renderAllShelves();
              }
            },
            [icon('M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z', '0 0 24 24', 16)]
          )
        : null,

      !collapsed && settings.showCleanWatchedButton && watched.length > 0
        ? el(
            'button',
            {
              type: 'button',
              className: 'yt-wl-action-btn yt-wl-clean-btn',
              onClick: () => cleanWatched(st.id)
            },
            [
              icon('M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z', '0 0 24 24', 15),
              el('span', { textContent: `Clean Watched (${watched.length})` })
            ]
          )
        : null,

      el(
        'button',
        {
          type: 'button',
          className: `yt-wl-icon-btn ${st.loading ? 'yt-wl-spinning' : ''}`,
          title: 'Refresh playlist',
          onClick: () => syncShelf(st.id, true, true)
        },
        [icon('M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z', '0 0 24 24', 18)]
      ),

      el(
        'button',
        {
          type: 'button',
          className: 'yt-wl-icon-btn',
          title: collapsed ? 'Expand' : 'Collapse',
          onClick: async () => {
            const collapsedShelves = {
              ...(settings.collapsedShelves || {}),
              [st.id]: !collapsed
            };
            settings = await window.YTWLSettings.saveSettings({ collapsedShelves });
            renderAllShelves();
          }
        },
        [
          icon(
            collapsed
              ? 'M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z'
              : 'M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z',
            '0 0 24 24',
            20
          )
        ]
      )
    ]);

    return el('header', { className: 'yt-wl-shelf-header' }, [left, chips, right]);
  }

  function buildSingleShelfElement(shelfCfg, cols) {
    const st = getState(shelfCfg.id, shelfCfg.title);
    const collapsed = isShelfCollapsed(st.id);
    const bgTheme = settings.shelfBgTheme || 'default';

    const shelf = el('section', {
      className: 'yt-wl-shelf-container',
      dataset: { playlistId: st.id, bgTheme }
    });

    shelf.style.setProperty('--yt-wl-columns', String(cols));
    if (bgTheme === 'custom') {
      shelf.style.setProperty(
        '--yt-wl-custom-bg',
        hexToRgba(settings.shelfCustomColor, settings.shelfCustomOpacity)
      );
    }

    const filtered = getProcessedVideos(st);
    const limit = getDisplayLimit(st);
    const visible = filtered.slice(0, limit);

    shelf.appendChild(buildHeader(st, filtered));
    if (collapsed) return shelf;

    if (st.loading && !st.videos.length) {
      shelf.appendChild(
        el(
          'div',
          { className: 'yt-wl-grid' },
          Array.from({ length: limit }).map(() =>
            el('div', { className: 'yt-wl-card yt-wl-skeleton-card' }, [
              el('div', { className: 'yt-wl-skeleton-thumb' }),
              el('div', { className: 'yt-wl-skeleton-line yt-wl-skeleton-line-lg' }),
              el('div', { className: 'yt-wl-skeleton-line yt-wl-skeleton-line-sm' })
            ])
          )
        )
      );
      return shelf;
    }

    if (st.error && !st.videos.length) {
      shelf.appendChild(
        el('div', { className: 'yt-wl-empty-state' }, [
          el('p', { className: 'yt-wl-empty-title', textContent: `Could not load "${st.title}".` }),
          el('p', { className: 'yt-wl-empty-subtitle', textContent: 'Check that the playlist exists and you are logged in.' }),
          el('button', {
            type: 'button',
            className: 'yt-wl-action-btn',
            textContent: 'Retry',
            onClick: () => syncShelf(st.id, true, true)
          })
        ])
      );
      return shelf;
    }

    if (!visible.length) {
      const msg = !st.videos.length
        ? `"${st.title}" is empty.`
        : 'No videos match the selected filter.';
      shelf.appendChild(
        el('div', { className: 'yt-wl-empty-state' }, [
          el('p', { className: 'yt-wl-empty-title', textContent: msg }),
          st.videos.length > 0 && st.durationFilter !== 'all'
            ? el('button', {
                type: 'button',
                className: 'yt-wl-action-btn',
                textContent: 'Clear Filter',
                onClick: () => {
                  st.durationFilter = 'all';
                  renderAllShelves();
                }
              })
            : null
        ])
      );
      return shelf;
    }

    shelf.appendChild(
      el('div', { className: 'yt-wl-grid' }, visible.map((v) => buildCard(st.id, v)))
    );

    const remaining = Math.max(0, filtered.length - visible.length);
    if (settings.showLoadMoreButton && (remaining > 0 || st.extraRows > 0)) {
      shelf.appendChild(
        el('div', { className: 'yt-wl-bottom-actions-bar' }, [
          remaining > 0
            ? el(
                'button',
                {
                  type: 'button',
                  className: 'yt-wl-bottom-load-btn',
                  onClick: () => {
                    st.extraRows += 1;
                    renderAllShelves();
                  }
                },
                [
                  icon('M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z', '0 0 24 24', 18),
                  el('span', { textContent: `Show More (+${Math.min(cols, remaining)})` })
                ]
              )
            : null,

          st.extraRows > 0
            ? el(
                'button',
                {
                  type: 'button',
                  className: 'yt-wl-bottom-load-btn yt-wl-bottom-collapse-btn',
                  onClick: () => {
                    st.extraRows = 0;
                    renderAllShelves();
                  }
                },
                [
                  icon('M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z', '0 0 24 24', 18),
                  el('span', { textContent: 'Show Less' })
                ]
              )
            : null
        ])
      );
    }

    shelf.appendChild(
      el('div', { className: 'yt-wl-shelf-footer' }, [
        el('span', {
          className: 'yt-wl-footer-info',
          textContent:
            remaining > 0
              ? `Showing ${visible.length} of ${filtered.length} videos`
              : `Showing ${visible.length} video(s)`
        }),
        el('a', {
          className: 'yt-wl-view-all-link',
          href: `https://www.youtube.com/playlist?list=${encodeURIComponent(st.id)}`,
          textContent: 'View Full Playlist →'
        })
      ])
    );

    return shelf;
  }

  function getGridContainer() {
    return (
      document.querySelector('ytd-browse[page-subtype="home"] ytd-rich-grid-renderer') ||
      document.querySelector('ytd-browse:not([hidden]) ytd-rich-grid-renderer')
    );
  }

  function removeRoot() {
    document.getElementById(ROOT_ID)?.remove();
  }

  function getEnabledShelves() {
    const list = Array.isArray(settings.shelves) ? settings.shelves : [];
    return list.filter((s) => s?.id && s.enabled !== false);
  }

  function renderAllShelves() {
    updatePageClasses();

    const activeShelves = getEnabledShelves();
    if (!isHome() || !settings.enabled || !activeShelves.length) {
      removeRoot();
      return;
    }

    const grid = getGridContainer();
    const contents = grid?.querySelector('#contents');
    if (!grid || !contents) return;

    let root = document.getElementById(ROOT_ID);
    if (!root) {
      root = el('div', { id: ROOT_ID, className: 'yt-wl-shelves-root' });
      grid.insertBefore(root, contents);
    } else if (root.parentElement !== grid || root.nextElementSibling !== contents) {
      grid.insertBefore(root, contents);
    }

    while (root.firstChild) root.removeChild(root.firstChild);

    const cols = getColumns();
    for (const shelfCfg of activeShelves) {
      root.appendChild(buildSingleShelfElement(shelfCfg, cols));
    }
  }

  function hasListChanged(a, b) {
    if (a.length !== b.length) return true;
    for (let i = 0; i < a.length; i++) {
      if (a[i].videoId !== b[i].videoId || a[i].percentWatched !== b[i].percentWatched) {
        return true;
      }
    }
    return false;
  }

  async function syncShelf(playlistId, notify = false, force = false) {
    const st = getState(playlistId);
    if (st.loading) return;

    if (!force && isCacheValid(st)) {
      renderAllShelves();
      return;
    }

    st.loading = true;
    st.error = null;
    if (!st.videos.length || notify) renderAllShelves();

    try {
      const data = await window.YTWLApi.fetchPlaylistData(playlistId);
      const list = Array.isArray(data?.videos) ? data.videos : [];
      const changed = hasListChanged(st.videos, list);

      st.videos = list;
      if (data?.title && data.title !== playlistId) {
        st.title = data.title;
        const idx = (settings.shelves || []).findIndex((s) => s.id === playlistId);
        if (idx !== -1 && settings.shelves[idx].title === playlistId) {
          settings.shelves[idx].title = data.title;
          await window.YTWLSettings.saveSettings({ shelves: settings.shelves });
        }
      }

      if (getShelfSortOrder(playlistId) === 'random' && (changed || !st.shuffledIds.length)) {
        st.shuffledIds = st.videos.map((v) => v.videoId).sort(() => Math.random() - 0.5);
      }

      const saved = await window.YTWLSettings.setCachedPlaylist(playlistId, st.videos, st.title);
      st.timestamp = saved ? saved.timestamp : Date.now();

      if (notify) toast(`Synced ${st.videos.length} videos for "${st.title}"`, 'success');
    } catch (e) {
      st.error = e.message || 'Error';
      if (notify) toast(`Failed to sync "${st.title}"`, 'error');
    } finally {
      st.loading = false;
      renderAllShelves();
      injectFeedBottomButtons();
    }
  }

  async function syncAllEnabledShelves(notify = false, force = false) {
    await Promise.all(getEnabledShelves().map((s) => syncShelf(s.id, notify, force)));
  }

  async function discoverAndCachePlaylists() {
    try {
      const list = await window.YTWLApi.fetchUserPlaylists();
      if (list?.length) {
        await window.YTWLSettings.setKnownPlaylists(list);
      }
      return list;
    } catch (e) {
      return [];
    }
  }

  function initObserver() {
    if (observer) return;
    let timer = null;

    observer = new MutationObserver(() => {
      if (!settings.enabled) return;

      if (isHome() && !document.getElementById(ROOT_ID)) {
        const g = getGridContainer();
        if (g?.querySelector('#contents')) renderAllShelves();
      }

      clearTimeout(timer);
      timer = setTimeout(() => {
        if (isHome()) {
          updateShortsVisibility();
          tagFeedMetadataSpans();
          if (settings.showAddButtonOnFeed) injectFeedBottomButtons();
        } else if (isPlaylistPage()) {
          injectPlaylistPageButtons();
        }
      }, 150);
    });

    observer.observe(document.body || document.documentElement, {
      childList: true,
      subtree: true
    });
  }

  async function init() {
    settings = await window.YTWLSettings.getSettings();
    updatePageClasses();

    const cachedMap = await window.YTWLSettings.getAllCachedPlaylists();
    for (const [id, entry] of Object.entries(cachedMap)) {
      if (entry && Array.isArray(entry.videos)) {
        const st = getState(id, entry.title);
        st.videos = entry.videos;
        st.timestamp = entry.timestamp || Date.now();
        if (getShelfSortOrder(id) === 'random') {
          st.shuffledIds = st.videos.map((v) => v.videoId).sort(() => Math.random() - 0.5);
        }
      }
    }

    renderAllShelves();

    window.YTWLSettings.onSettingsChanged((next) => {
      settings = next;
      renderAllShelves();
      syncAllEnabledShelves(false, false);
      injectFeedBottomButtons();
      injectPlaylistPageButtons();
    });

    ext.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg?.type === 'FORCE_SYNC_CACHE') {
        syncAllEnabledShelves(true, true).then(() => {
          const wl = getState('WL');
          sendResponse({ ok: true, count: wl.videos.length, timestamp: wl.timestamp });
        });
        return true;
      }
      if (msg?.type === 'DISCOVER_PLAYLISTS') {
        discoverAndCachePlaylists().then((list) => {
          sendResponse({ ok: true, playlists: list });
        });
        return true;
      }
      return false;
    });

    window.addEventListener('yt-navigate-finish', () => {
      updatePageClasses();
      if (isHome()) {
        renderAllShelves();
        syncAllEnabledShelves(false, false);
      } else {
        removeRoot();
        if (isPlaylistPage()) injectPlaylistPageButtons();
      }
    });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (isHome() && settings.enabled) renderAllShelves();
      }, 200);
    });

    initObserver();

    if (isHome()) {
      renderAllShelves();
      syncAllEnabledShelves(false, false);
      discoverAndCachePlaylists();
    } else if (isPlaylistPage()) {
      injectPlaylistPageButtons();
    }
  }

  init();
})();
