(function () {
  const ext = typeof browser !== 'undefined' ? browser : chrome;
  const SHELF_ID = 'yt-wl-homepage-shelf';
  const TOAST_ID = 'yt-wl-toast-container';

  let settings = { ...window.YTWLSettings.DEFAULT_SETTINGS };
  let videos = [];
  let cacheTimestamp = 0;
  let extraRows = 0;
  let shuffledIds = [];
  let durationFilter = 'all';
  let loading = false;
  let loadError = null;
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

  function formatCacheTime(ts) {
    if (!ts) return '';
    const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (sec < 30) return 'cached just now';
    if (sec < 3600) return `cached ${Math.floor(sec / 60)}m ago`;
    return `cached ${Math.floor(sec / 3600)}h ago`;
  }

  function isCacheValid() {
    if (!cacheTimestamp || !videos.length) return false;
    const ttl = parseInt(settings.cacheTtlMinutes, 10);
    if (isNaN(ttl) || ttl <= 0) return false;
    return Date.now() - cacheTimestamp < ttl * 60 * 1000;
  }

  function updateShortsVisibility() {
    if (!isHome()) return;
    const hide = Boolean(settings.enabled && settings.hideShortsOnHome);

    const sections = document.querySelectorAll(
      'ytd-browse[page-subtype="home"] ytd-rich-section-renderer, ytd-rich-grid-renderer ytd-rich-section-renderer'
    );
    sections.forEach((sec) => {
      const isShorts =
        sec.querySelector('ytd-rich-shelf-renderer[is-shorts]') !== null ||
        sec.querySelector('ytd-reel-shelf-renderer') !== null ||
        sec.querySelector('ytm-shorts-lockup-view-model') !== null ||
        sec.querySelector('ytm-shorts-lockup-view-model-v2') !== null ||
        sec.querySelector('a[href^="/shorts/"]') !== null;

      if (isShorts) {
        sec.setAttribute('data-yt-wl-shorts', 'true');
        sec.style.display = hide ? 'none' : '';
      }
    });

    const shelves = document.querySelectorAll(
      'ytd-rich-shelf-renderer[is-shorts], ytd-reel-shelf-renderer'
    );
    shelves.forEach((sh) => {
      sh.setAttribute('data-yt-wl-shorts', 'true');
      sh.style.display = hide ? 'none' : '';
    });

    const items = document.querySelectorAll(
      'ytd-browse[page-subtype="home"] ytd-rich-item-renderer'
    );
    items.forEach((item) => {
      const isShort =
        item.querySelector('a[href^="/shorts/"]') !== null ||
        item.querySelector('ytm-shorts-lockup-view-model') !== null;
      if (isShort) {
        item.setAttribute('data-yt-wl-shorts', 'true');
        item.style.display = hide ? 'none' : '';
      }
    });
  }

  function injectFeedBottomButtons() {
    const existing = document.querySelectorAll('.yt-wl-feed-bottom-btn-wrap');
    if (!isHome() || !settings.enabled || !settings.showAddButtonOnFeed) {
      existing.forEach((b) => b.remove());
      return;
    }

    const wlIds = new Set(videos.map((v) => v.videoId));
    const items = document.querySelectorAll(
      'ytd-browse[page-subtype="home"] ytd-rich-item-renderer'
    );

    items.forEach((item) => {
      if (item.getAttribute('data-yt-wl-shorts') === 'true') return;

      const link =
        item.querySelector('a#thumbnail[href*="watch?v="]') ||
        item.querySelector('a[href*="/watch?v="]');
      if (!link) return;

      const href = link.getAttribute('href') || '';
      const m = href.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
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
          const isSaved = btn.dataset.inWl === 'true';

          try {
            if (isSaved) {
              const entry = videos.find((v) => v.videoId === videoId);
              await window.YTWLApi.removeVideoFromWatchLater(videoId, entry?.setVideoId || null);
              videos = videos.filter((v) => v.videoId !== videoId);
              const saved = await window.YTWLSettings.setCachedVideos(videos);
              if (saved) cacheTimestamp = saved.timestamp;
              toast('Removed from Watch Later', 'info');
            } else {
              await window.YTWLApi.addVideoToWatchLater(videoId);
              toast('Added to Watch Later', 'success');
              await syncVideos(false, true);
            }
            renderShelf();
            injectFeedBottomButtons();
          } catch (err) {
            toast('Failed to update Watch Later', 'error');
          } finally {
            btn.disabled = false;
          }
        }
      });

      wrap = el('div', { className: 'yt-wl-feed-bottom-btn-wrap' }, [btn]);
      const target = item.querySelector('#content') || item;
      target.appendChild(wrap);
    });
  }

  function updatePageClasses() {
    const root = document.documentElement;
    const active = isHome() && settings.enabled;

    root.classList.toggle('yt-wl-hide-recommendations', active && settings.feedMode === 'replace');
    root.classList.toggle('yt-wl-hide-shorts-home', active && Boolean(settings.hideShortsOnHome));

    updateShortsVisibility();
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
    if (w < 1400) return Math.min(3, col);
    return col;
  }

  function getDisplayLimit() {
    const cols = getColumns();
    if (settings.displayMode === 'custom_count') {
      const base = Math.max(1, parseInt(settings.customVideoCount, 10) || 8);
      return base + extraRows * cols;
    }
    const rows = Math.max(1, parseInt(settings.rowCount, 10) || 2);
    return (rows + extraRows) * cols;
  }

  function getProcessedVideos() {
    const threshold = parseInt(settings.watchedThreshold, 10) || 90;
    let list = videos.slice();

    if (settings.autoHideWatched) {
      list = list.filter((v) => (v.percentWatched || 0) < threshold);
    }

    if (durationFilter !== 'all') {
      list = list.filter((v) => {
        const s = v.durationSeconds || 0;
        if (!s) return true;
        if (durationFilter === 'short') return s < 600;
        if (durationFilter === 'medium') return s >= 600 && s <= 1800;
        if (durationFilter === 'long') return s > 1800;
        return true;
      });
    }

    const order = settings.sortOrder || 'default';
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
      if (!shuffledIds.length) {
        shuffledIds = videos.map((v) => v.videoId).sort(() => Math.random() - 0.5);
      }
      const rank = new Map(shuffledIds.map((id, i) => [id, i]));
      list.sort((a, b) => (rank.get(a.videoId) ?? 9999) - (rank.get(b.videoId) ?? 9999));
    }

    return list;
  }

  function getWatchedList() {
    const threshold = parseInt(settings.watchedThreshold, 10) || 90;
    return videos.filter((v) => (v.percentWatched || 0) >= threshold);
  }

  async function removeVideo(video, cardNode) {
    if (!video?.videoId) return;

    cardNode.classList.add('yt-wl-card-removing');
    try {
      await window.YTWLApi.removeVideoFromWatchLater(video.videoId, video.setVideoId);
      videos = videos.filter((v) => v.videoId !== video.videoId);
      const saved = await window.YTWLSettings.setCachedVideos(videos);
      if (saved) cacheTimestamp = saved.timestamp;
      toast(`Removed "${video.title.slice(0, 40)}"`, 'success');
      renderShelf();
      injectFeedBottomButtons();
    } catch (e) {
      cardNode.classList.remove('yt-wl-card-removing');
      toast('Could not remove video', 'error');
    }
  }

  async function cleanWatched() {
    const watched = getWatchedList();
    if (!watched.length) return;

    try {
      toast(`Removing ${watched.length} watched video(s)...`, 'info');
      await window.YTWLApi.removeMultipleVideosFromWatchLater(watched);
      const ids = new Set(watched.map((v) => v.videoId));
      videos = videos.filter((v) => !ids.has(v.videoId));
      const saved = await window.YTWLSettings.setCachedVideos(videos);
      if (saved) cacheTimestamp = saved.timestamp;
      toast(`Removed ${watched.length} watched video(s)`, 'success');
      renderShelf();
      injectFeedBottomButtons();
    } catch (e) {
      toast('Failed to remove watched videos', 'error');
    }
  }

  function buildCard(video) {
    const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}&list=WL`;
    const channelHref = video.channelUrl ? `https://www.youtube.com${video.channelUrl}` : watchUrl;

    const card = el('article', {
      className: 'yt-wl-card',
      dataset: { videoId: video.videoId }
    });

    const thumb = el('a', { className: 'yt-wl-thumb-wrap', href: watchUrl });
    thumb.appendChild(
      el('img', {
        className: 'yt-wl-thumb-img',
        src: video.thumbnail,
        alt: video.title,
        loading: 'lazy'
      })
    );

    if (video.durationText) {
      thumb.appendChild(
        el('span', { className: 'yt-wl-duration-badge', textContent: video.durationText })
      );
    }

    if (video.percentWatched > 0) {
      thumb.appendChild(
        el('div', { className: 'yt-wl-progress-track' }, [
          el('div', {
            className: 'yt-wl-progress-bar',
            style: { width: `${Math.min(100, Math.max(0, video.percentWatched))}%` }
          })
        ])
      );
    }

    if (settings.showOneClickRemove) {
      const rmBtn = el(
        'button',
        {
          type: 'button',
          className: 'yt-wl-remove-btn',
          title: 'Remove from Watch Later',
          onClick: (e) => {
            e.preventDefault();
            e.stopPropagation();
            removeVideo(video, card);
          }
        },
        [
          icon('M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z', '0 0 24 24', 16),
          el('span', { className: 'yt-wl-remove-btn-label', textContent: 'Remove' })
        ]
      );
      thumb.appendChild(rmBtn);
    }

    card.appendChild(thumb);

    card.appendChild(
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
          video.videoInfoText
            ? el('div', { className: 'yt-wl-video-info', textContent: video.videoInfoText })
            : null
        ])
      ])
    );

    return card;
  }

  function buildHeader(filtered) {
    const watched = getWatchedList();
    const first = filtered[0] || videos[0];
    const playUrl = first
      ? `https://www.youtube.com/watch?v=${encodeURIComponent(first.videoId)}&list=WL`
      : 'https://www.youtube.com/playlist?list=WL';

    const left = el('div', { className: 'yt-wl-header-left' }, [
      el('a', { className: 'yt-wl-title-link', href: 'https://www.youtube.com/playlist?list=WL' }, [
        el('span', { className: 'yt-wl-icon-badge' }, [
          icon('M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm4.2 14.2L11 13V7h1.5v5.2l4.5 2.7-.8 1.3z', '0 0 24 24', 20)
        ]),
        el('h2', { className: 'yt-wl-shelf-title', textContent: 'Watch Later' }),
        el('span', { className: 'yt-wl-count-pill', textContent: `${videos.length}` })
      ]),

      videos.length > 0
        ? el('a', { className: 'yt-wl-action-btn yt-wl-play-all-btn', href: playUrl }, [
            icon('M8 5v14l11-7z', '0 0 24 24', 16),
            el('span', { textContent: 'Play All' })
          ])
        : null,

      cacheTimestamp > 0
        ? el('span', {
            className: 'yt-wl-cache-badge',
            title: `Last synced at ${new Date(cacheTimestamp).toLocaleTimeString()}`,
            textContent: formatCacheTime(cacheTimestamp)
          })
        : null
    ]);

    let chips = null;
    if (settings.showDurationFilters && !settings.collapsed) {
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
            className: `yt-wl-chip ${durationFilter === o.id ? 'yt-wl-chip-active' : ''}`,
            textContent: o.label,
            onClick: () => {
              durationFilter = o.id;
              renderShelf();
            }
          })
        )
      );
    }

    const sortSelect = el(
      'select',
      {
        className: 'yt-wl-sort-select',
        onChange: async (e) => {
          const val = e.target.value;
          if (val === 'random') {
            shuffledIds = videos.map((v) => v.videoId).sort(() => Math.random() - 0.5);
          }
          settings = await window.YTWLSettings.saveSettings({ sortOrder: val });
          renderShelf();
        }
      },
      [
        el('option', { value: 'default', textContent: 'Order: Default' }),
        el('option', { value: 'reverse', textContent: 'Order: Oldest First' }),
        el('option', { value: 'in_progress', textContent: 'Order: In-Progress' }),
        el('option', { value: 'random', textContent: 'Order: Random' })
      ]
    );
    sortSelect.value = settings.sortOrder || 'default';

    const right = el('div', { className: 'yt-wl-header-right' }, [
      !settings.collapsed ? sortSelect : null,

      !settings.collapsed && settings.sortOrder === 'random'
        ? el(
            'button',
            {
              type: 'button',
              className: 'yt-wl-icon-btn',
              title: 'Shuffle',
              onClick: () => {
                shuffledIds = videos.map((v) => v.videoId).sort(() => Math.random() - 0.5);
                renderShelf();
              }
            },
            [icon('M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z', '0 0 24 24', 16)]
          )
        : null,

      !settings.collapsed && settings.showCleanWatchedButton && watched.length > 0
        ? el(
            'button',
            {
              type: 'button',
              className: 'yt-wl-action-btn yt-wl-clean-btn',
              onClick: cleanWatched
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
          className: `yt-wl-icon-btn ${loading ? 'yt-wl-spinning' : ''}`,
          title: 'Refresh Watch Later',
          onClick: () => syncVideos(true, true)
        },
        [icon('M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z', '0 0 24 24', 18)]
      ),

      el(
        'button',
        {
          type: 'button',
          className: 'yt-wl-icon-btn',
          title: settings.collapsed ? 'Expand' : 'Collapse',
          onClick: async () => {
            settings = await window.YTWLSettings.saveSettings({ collapsed: !settings.collapsed });
            renderShelf();
          }
        },
        [
          icon(
            settings.collapsed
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

  function getGridContainer() {
    return (
      document.querySelector('ytd-browse[page-subtype="home"] ytd-rich-grid-renderer') ||
      document.querySelector('ytd-browse:not([hidden]) ytd-rich-grid-renderer')
    );
  }

  function removeShelf() {
    const s = document.getElementById(SHELF_ID);
    if (s) s.remove();
  }

  function renderShelf() {
    updatePageClasses();

    if (!isHome() || !settings.enabled) {
      removeShelf();
      return;
    }

    const grid = getGridContainer();
    if (!grid) return;

    const contents = grid.querySelector('#contents');
    if (!contents) return;

    let shelf = document.getElementById(SHELF_ID);
    if (!shelf) {
      shelf = el('section', { id: SHELF_ID, className: 'yt-wl-shelf-container' });
      grid.insertBefore(shelf, contents);
    } else if (shelf.parentElement !== grid || shelf.nextElementSibling !== contents) {
      grid.insertBefore(shelf, contents);
    }

    const cols = getColumns();
    shelf.style.setProperty('--yt-wl-columns', String(cols));

    const filtered = getProcessedVideos();
    const limit = getDisplayLimit();
    const visible = filtered.slice(0, limit);

    while (shelf.firstChild) shelf.removeChild(shelf.firstChild);

    shelf.appendChild(buildHeader(filtered));
    if (settings.collapsed) return;

    if (loading && !videos.length) {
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
      return;
    }

    if (loadError && !videos.length) {
      shelf.appendChild(
        el('div', { className: 'yt-wl-empty-state' }, [
          el('p', { className: 'yt-wl-empty-title', textContent: 'Could not load Watch Later.' }),
          el('p', { className: 'yt-wl-empty-subtitle', textContent: 'Check that you are logged into YouTube.' }),
          el('button', {
            type: 'button',
            className: 'yt-wl-action-btn',
            textContent: 'Retry',
            onClick: () => syncVideos(true, true)
          })
        ])
      );
      return;
    }

    if (!visible.length) {
      const msg = !videos.length
        ? 'Your Watch Later list is empty.'
        : 'No videos match the selected filter.';
      shelf.appendChild(
        el('div', { className: 'yt-wl-empty-state' }, [
          el('p', { className: 'yt-wl-empty-title', textContent: msg }),
          videos.length > 0 && durationFilter !== 'all'
            ? el('button', {
                type: 'button',
                className: 'yt-wl-action-btn',
                textContent: 'Clear Filter',
                onClick: () => {
                  durationFilter = 'all';
                  renderShelf();
                }
              })
            : null
        ])
      );
      return;
    }

    shelf.appendChild(el('div', { className: 'yt-wl-grid' }, visible.map(buildCard)));

    const remaining = Math.max(0, filtered.length - visible.length);
    if (settings.showLoadMoreButton && (remaining > 0 || extraRows > 0)) {
      shelf.appendChild(
        el('div', { className: 'yt-wl-bottom-actions-bar' }, [
          remaining > 0
            ? el(
                'button',
                {
                  type: 'button',
                  className: 'yt-wl-bottom-load-btn',
                  onClick: () => {
                    extraRows += 1;
                    renderShelf();
                  }
                },
                [
                  icon('M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z', '0 0 24 24', 18),
                  el('span', { textContent: `Show More (+${Math.min(cols, remaining)})` })
                ]
              )
            : null,

          extraRows > 0
            ? el(
                'button',
                {
                  type: 'button',
                  className: 'yt-wl-bottom-load-btn yt-wl-bottom-collapse-btn',
                  onClick: () => {
                    extraRows = 0;
                    renderShelf();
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
          href: 'https://www.youtube.com/playlist?list=WL',
          textContent: 'View Full Playlist →'
        })
      ])
    );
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

  async function syncVideos(notify = false, force = false) {
    if (loading) return;

    if (!force && isCacheValid()) {
      renderShelf();
      return;
    }

    loading = true;
    loadError = null;
    if (!videos.length || notify) renderShelf();

    try {
      const fresh = await window.YTWLApi.fetchWatchLaterVideos();
      const list = Array.isArray(fresh) ? fresh : [];
      const changed = hasListChanged(videos, list);

      videos = list;
      if (settings.sortOrder === 'random' && (changed || !shuffledIds.length)) {
        shuffledIds = videos.map((v) => v.videoId).sort(() => Math.random() - 0.5);
      }

      const saved = await window.YTWLSettings.setCachedVideos(videos);
      cacheTimestamp = saved ? saved.timestamp : Date.now();

      if (notify) toast(`Synced ${videos.length} videos`, 'success');
    } catch (e) {
      loadError = e.message || 'Error';
      if (notify) toast('Failed to sync Watch Later', 'error');
    } finally {
      loading = false;
      renderShelf();
      injectFeedBottomButtons();
    }
  }

  function initObserver() {
    if (observer) return;
    let timer = null;

    observer = new MutationObserver(() => {
      if (!isHome() || !settings.enabled) return;

      if (!document.getElementById(SHELF_ID)) {
        const g = getGridContainer();
        if (g?.querySelector('#contents')) renderShelf();
      }

      clearTimeout(timer);
      timer = setTimeout(() => {
        updateShortsVisibility();
        if (settings.showAddButtonOnFeed) injectFeedBottomButtons();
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

    const cached = await window.YTWLSettings.getCachedVideos();
    if (cached && Array.isArray(cached.videos) && cached.videos.length > 0) {
      videos = cached.videos;
      cacheTimestamp = cached.timestamp || Date.now();
      if (settings.sortOrder === 'random') {
        shuffledIds = videos.map((v) => v.videoId).sort(() => Math.random() - 0.5);
      }
      renderShelf();
    }

    window.YTWLSettings.onSettingsChanged((next) => {
      const prevSort = settings.sortOrder;
      settings = next;
      extraRows = 0;
      if (next.sortOrder === 'random' && prevSort !== 'random') {
        shuffledIds = videos.map((v) => v.videoId).sort(() => Math.random() - 0.5);
      }
      renderShelf();
      injectFeedBottomButtons();
    });

    ext.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg?.type === 'FORCE_SYNC_CACHE') {
        syncVideos(true, true).then(() => {
          sendResponse({ ok: true, count: videos.length, timestamp: cacheTimestamp });
        });
        return true;
      }
      return false;
    });

    window.addEventListener('yt-navigate-finish', () => {
      updatePageClasses();
      if (isHome()) {
        renderShelf();
        syncVideos(false, false);
      } else {
        removeShelf();
      }
    });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (isHome() && settings.enabled) renderShelf();
      }, 200);
    });

    initObserver();

    if (isHome()) {
      renderShelf();
      syncVideos(false, false);
    }
  }

  init();
})();
