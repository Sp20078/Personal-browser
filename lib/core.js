/* Orbit pure helpers. Shared by the UI (as window.OrbitCore) and Electron main (via require). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OrbitCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TRACKER_HOSTS = [
    'google-analytics.com', 'googletagmanager.com', 'doubleclick.net', 'googlesyndication.com', 'googleadservices.com',
    'connect.facebook.net', 'facebook.net', 'scorecardresearch.com', 'quantserve.com', 'adnxs.com', 'criteo.com',
    'hotjar.com', 'mixpanel.com', 'segment.io', 'segment.com', 'amplitude.com', 'fullstory.com', 'clarity.ms',
    'taboola.com', 'outbrain.com', 'ads.twitter.com', 'analytics.tiktok.com', 'static.ads-twitter.com', 'bat.bing.com'
  ];

  function hostOf(url) {
    try { return new URL(String(url)).hostname.replace(/^www\./i, ''); } catch { return ''; }
  }

  function isTrackerHost(hostname) {
    const host = String(hostname || '').toLowerCase();
    if (!host) return false;
    return TRACKER_HOSTS.some(d => host === d || host.endsWith('.' + d));
  }

  function looksLikeUrl(value) {
    const v = String(value || '').trim();
    if (!v || /\s/.test(v)) return false;
    if (/^https?:\/\//i.test(v)) return true;
    if (/^www\./i.test(v)) return true;
    if (/^(localhost|(\d{1,3}\.){3}\d{1,3})(:\d+)?(\/|$)/i.test(v)) return true;
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/|\?|#|$)/i.test(v);
  }

  function resolveInput(value, searchBase, options) {
    const clean = String(value || '').trim();
    if (!clean) return null;
    if (looksLikeUrl(clean)) {
      let url = clean;
      if (!/^https?:\/\//i.test(url)) url = 'https://' + url.replace(/^\/+/, '');
      if (options && options.httpsOnly) url = url.replace(/^http:\/\//i, 'https://');
      let host = '';
      try { host = new URL(url).hostname.replace(/^www\./i, ''); } catch { return null; }
      let title = host;
      try { const p = new URL(url).pathname; if (p && p !== '/') title = host + p; } catch { /* keep host */ }
      return { isUrl: true, url, title, host, query: null };
    }
    const base = typeof searchBase === 'string' && searchBase ? searchBase : 'https://duckduckgo.com/?q=';
    return { isUrl: false, url: base + encodeURIComponent(clean), title: 'Search: ' + clean, host: hostOf(base), query: clean };
  }

  function timeAgo(ts, now) {
    const diff = Math.max(0, (now || Date.now()) - Number(ts || 0));
    const m = Math.floor(diff / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    const h = Math.floor(m / 60);
    if (h < 24) return h + (h === 1 ? ' hr ago' : ' hrs ago');
    const d = Math.floor(h / 24);
    return d === 1 ? 'Yesterday' : d + ' days ago';
  }

  function dayLabel(ts, now) {
    const d = new Date(Number(ts) || 0);
    const ref = new Date(now || Date.now());
    const startOf = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diffDays = Math.round((startOf(ref) - startOf(d)) / 86400000);
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === ref.getFullYear() ? undefined : 'numeric' });
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1048576).toFixed(2) + ' MB';
  }

  function clamp(n, min, max) { return Math.min(max, Math.max(min, Number(n) || 0)); }

  return { TRACKER_HOSTS, hostOf, isTrackerHost, looksLikeUrl, resolveInput, timeAgo, dayLabel, formatBytes, clamp };
});
