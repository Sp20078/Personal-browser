/* Orbit page context menu. Injected into a tab page by the main process.
   Draws a dark menu inside the page so it stays readable on any page and on dark themes. */
(function () {
  'use strict';

  var HOST_ID = '__orbit_context_menu__';
  var cleanup = null;

  function removeHost() {
    if (cleanup) cleanup();
    cleanup = null;
  }

  function reportClose() {
    try {
      if (window.orbitTabMenu && typeof window.orbitTabMenu.close === 'function') window.orbitTabMenu.close();
    } catch (err) { /* ignore */ }
  }

  function open(labels, x, y) {
    var list = Array.isArray(labels) ? labels : [];
    removeHost();
    var old = document.getElementById(HOST_ID);
    if (old) old.remove();
    if (!list.length) return;

    var host = document.createElement('div');
    host.id = HOST_ID;
    host.setAttribute('data-orbit-menu', '');
    var shadow = host.attachShadow({ mode: 'open' });
    var menu = document.createElement('div');
    menu.className = 'menu';
    menu.setAttribute('role', 'menu');
    menu.style.position = 'fixed';
    menu.style.minWidth = '190px';
    menu.style.maxWidth = '280px';
    menu.style.padding = '5px';
    menu.style.boxSizing = 'border-box';
    menu.style.background = '#1c2030';
    menu.style.border = '1px solid #3d4660';
    menu.style.borderRadius = '8px';
    menu.style.boxShadow = '0 10px 28px rgba(0, 0, 0, 0.45)';
    menu.style.display = 'flex';
    menu.style.flexDirection = 'column';
    menu.style.gap = '2px';
    menu.style.font = '13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif';
    menu.style.color = '#e9ebf4';
    menu.style.textAlign = 'left';

    try {
      var sheet = new CSSStyleSheet();
      sheet.replaceSync('button{appearance:none;-webkit-appearance:none;border:0;margin:0;background:transparent;color:#e9ebf4;font:inherit;text-align:left;padding:8px 12px;border-radius:5px;cursor:pointer;white-space:nowrap}button:hover,button:focus{background:#303a56;color:#fff;outline:none}');
      shadow.adoptedStyleSheets = [sheet];
    } catch (err) { /* keep the inline fallback styles below */ }

    function paint(active) {
      for (var i = 0; i < buttons.length; i++) {
        buttons[i].style.background = i === active ? '#303a56' : 'transparent';
        buttons[i].style.color = i === active ? '#ffffff' : '#e9ebf4';
      }
    }

    function choose(index) {
      removeHost();
      try {
        if (window.orbitTabMenu && typeof window.orbitTabMenu.choose === 'function') window.orbitTabMenu.choose(index);
      } catch (err) { /* ignore */ }
    }

    function dismiss() {
      removeHost();
      reportClose();
    }

    var buttons = list.map(function (label, index) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.textContent = String(label == null ? '' : label);
      b.style.appearance = 'none';
      b.style.border = '0';
      b.style.margin = '0';
      b.style.background = 'transparent';
      b.style.color = '#e9ebf4';
      b.style.font = '13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif';
      b.style.textAlign = 'left';
      b.style.padding = '8px 12px';
      b.style.borderRadius = '5px';
      b.style.cursor = 'pointer';
      b.style.whiteSpace = 'nowrap';
      b.addEventListener('mouseenter', function () { paint(index); });
      b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); choose(index); });
      menu.appendChild(b);
      return b;
    });

    shadow.appendChild(menu);
    host.style.position = 'fixed';
    host.style.left = '0';
    host.style.top = '0';
    host.style.zIndex = '2147483647';
    host.style.visibility = 'hidden';

    function onKey(ev) {
      var current = buttons.indexOf(shadow.activeElement);
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); dismiss(); return; }
      if (ev.key === 'ArrowDown') { ev.preventDefault(); ev.stopPropagation(); current = (current + 1 + buttons.length) % buttons.length; buttons[current].focus(); paint(current); return; }
      if (ev.key === 'ArrowUp') { ev.preventDefault(); ev.stopPropagation(); current = (current - 1 + buttons.length) % buttons.length; buttons[current].focus(); paint(current); }
    }
    function onDown(ev) {
      if (ev.target === host) return;
      dismiss();
    }
    function onBlur() { dismiss(); }

    cleanup = function () {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onBlur);
      if (host.parentNode) host.parentNode.removeChild(host);
    };

    document.documentElement.appendChild(host);
    var rect = menu.getBoundingClientRect();
    var maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
    var maxTop = Math.max(8, window.innerHeight - rect.height - 8);
    menu.style.left = Math.round(Math.max(8, Math.min(x, maxLeft))) + 'px';
    menu.style.top = Math.round(Math.max(8, Math.min(y, maxTop))) + 'px';
    host.style.visibility = 'visible';

    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onBlur);
    paint(0);
    try { buttons[0].focus(); } catch (err) { /* ignore */ }
  }

  window.__orbitPageMenu = { open: open, close: function () { removeHost(); reportClose(); } };
})();
