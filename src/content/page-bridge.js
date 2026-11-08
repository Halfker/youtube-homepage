(function () {
  if (window.__ytWlBridgeLoaded) return;
  window.__ytWlBridgeLoaded = true;

  function readYtCfg() {
    try {
      if (window.ytcfg && typeof window.ytcfg.get === 'function') {
        return {
          apiKey: window.ytcfg.get('INNERTUBE_API_KEY') || null,
          context: window.ytcfg.get('INNERTUBE_CONTEXT') || null,
          clientName: window.ytcfg.get('INNERTUBE_CONTEXT_CLIENT_NAME') || 1,
          clientVersion: window.ytcfg.get('INNERTUBE_CONTEXT_CLIENT_VERSION') || '2.20250101.00.00',
          sessionIndex: window.ytcfg.get('SESSION_INDEX') || '0',
          delegatedSessionId: window.ytcfg.get('DELEGATED_SESSION_ID') || null,
          datasyncId: window.ytcfg.get('DATASYNC_ID') || null,
          loggedIn: Boolean(window.ytcfg.get('LOGGED_IN'))
        };
      }
    } catch (e) {}
    return null;
  }

  window.addEventListener('yt-wl-bridge-request', (e) => {
    const detail = e.detail || {};
    if (!detail.requestId) return;

    if (detail.type === 'GET_YTCFG') {
      const data = readYtCfg();
      window.dispatchEvent(
        new CustomEvent('yt-wl-bridge-response', {
          detail: { requestId: detail.requestId, success: Boolean(data), data }
        })
      );
    }
  });
})();
