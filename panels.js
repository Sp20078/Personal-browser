/* Orbit panels and dialogs: shields, settings helpers and small forms. Loaded before app.js. */
function renderShields() {
  const panel = $('#shieldsPanel');
  if (panel.hidden) return;
  const tab = activeTab();
  const host = tab.url ? Core.hostOf(tab.url) : '';
  const siteCount = host ? (app.shieldStats.bySite[host] || 0) : 0;
  panel.innerHTML = `<div class="shields-head">
      <span class="shield-mark" aria-hidden="true">⬡</span>
      <div><strong>Orbit Shields</strong><small>${host ? esc(host) : 'No site open'}</small></div>
      <button class="mini-button" type="button" data-action="close-shields" aria-label="Close shields">×</button>
    </div>
    <div class="shield-stats"><b>${siteCount}</b><span>trackers &amp; ads blocked on this site</span><small>${app.shieldStats.total || 0} blocked this session</small></div>
    ${switchRow('toggle-shields', app.settings.shields, 'Block trackers & ads', 'Stops requests to known ad and analytics hosts.')}
    ${switchRow('toggle-https', app.settings.httpsOnly, 'HTTPS only', 'Typed http:// links upgrade to https://.')}
    ${host && tab.url ? `<button class="btn-subtle" type="button" data-action="forget-site" data-host="${esc(host)}">Forget this site</button>` : ''}
    <p class="panel-note">${desktopRuntime ? 'Permissions like camera, mic and location are denied by default.' : 'Tracker blocking runs in the desktop app (npm start). In this preview the switches save your choice, but no requests are blocked.'}</p>`;
}

function toggleShieldsPanel() {
  const panel = $('#shieldsPanel');
  const open = panel.hidden;
  panel.hidden = !open;
  $('#shieldsButton').setAttribute('aria-expanded', String(open));
  if (open) renderShields();
}

function closeShields() {
  const panel = $('#shieldsPanel');
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  $('#shieldsButton').setAttribute('aria-expanded', 'false');
}

function toggleShields() {
  app.settings.shields = !app.settings.shields;
  if (desktopRuntime) window.orbit.setShields(app.settings.shields).catch(() => {});
  render();
  toast(app.settings.shields ? 'Shields are up' : 'Shields are off');
}

function toggleHttps() {
  app.settings.httpsOnly = !app.settings.httpsOnly;
  render();
  toast(app.settings.httpsOnly ? 'HTTPS only is on' : 'HTTPS only is off');
}

function forgetSite(host) {
  if (!host) return;
  app.history = app.history.filter(h => h.host !== host);
  const tab = activeTab();
  if (desktopRuntime && tab.url) {
    try { window.orbit.forgetSite(new URL(tab.url).origin).catch(() => {}); } catch { /* ignore */ }
  }
  render();
  toast(`Forgot ${host}`);
}

/* ---------- dialogs ---------- */
function openDialog({ title, body, saveLabel = 'Save', onSave }) {
  const dlg = $('#dialog');
  dlg.innerHTML = `<div class="dialog-box" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <h3>${esc(title)}</h3>
    <form id="dialogForm">${body}
      <div class="dialog-actions">
        <button type="button" class="btn-subtle" data-action="close-dialog">Cancel</button>
        <button type="submit" class="btn-primary">${esc(saveLabel)}</button>
      </div>
    </form>
  </div>`;
  dlg.hidden = false;
  dlg._onSave = onSave;
  const form = $('#dialogForm');
  form.addEventListener('submit', e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    if (dlg._onSave && dlg._onSave(data) === false) return;
    closeDialog();
  });
  const first = form.querySelector('input:not([type=radio]), select');
  if (first) first.focus();
}

function closeDialog() {
  const dlg = $('#dialog');
  dlg.hidden = true;
  dlg.innerHTML = '';
  dlg._onSave = null;
}

function openSpaceDialog() {
  openDialog({
    title: 'New space', saveLabel: 'Create space',
    body: `<label class="field"><span>Space name</span><input name="name" maxlength="24" required placeholder="e.g. Reading" autocomplete="off"></label>
      <div class="field"><span>Color</span><div class="swatches">${SPACE_COLORS.map((c, i) => `<label class="swatch"><input type="radio" name="color" value="${c}"${i === 0 ? ' checked' : ''}><i style="--c:${c}"></i></label>`).join('')}</div></div>`,
    onSave: data => {
      const name = String(data.name || '').trim();
      if (!name) return false;
      const sp = { id: uid(), name: name.slice(0, 24), color: data.color || SPACE_COLORS[0] };
      app.spaces.push(sp);
      app.activeSpace = sp.id;
      const tab = makeTab({ spaceId: sp.id });
      app.tabs.push(tab);
      selectTab(tab.id);
      toast(`Space “${sp.name}” created`);
      return true;
    },
  });
}

function openQuickDialog() {
  openDialog({
    title: 'Add quick link', saveLabel: 'Add link',
    body: `<label class="field"><span>Title</span><input name="title" maxlength="28" required placeholder="e.g. GitHub" autocomplete="off"></label>
      <label class="field"><span>Address</span><input name="url" required placeholder="github.com/Sp20078" autocomplete="off"></label>
      <div class="field"><span>Color</span><div class="swatches">${QUICK_COLORS.map((c, i) => `<label class="swatch"><input type="radio" name="color" value="${c}"${i === 0 ? ' checked' : ''}><i style="--c:${quickColor(c)}"></i></label>`).join('')}</div></div>`,
    onSave: data => {
      const title = String(data.title || '').trim();
      const raw = String(data.url || '').trim();
      if (!title || !raw) return false;
      const res = Core.resolveInput(raw, engine().base, { httpsOnly: true });
      if (!res || !res.isUrl) { toast('Enter a web address, like github.com'); return false; }
      const n = app.quickLinks.length;
      app.quickLinks.push({ id: uid(), title: title.slice(0, 28), url: res.url, sub: res.host, icon: QUICK_ICONS[n % QUICK_ICONS.length], color: data.color || 'violet' });
      render();
      toast('Quick link added');
      return true;
    },
  });
}

function confirmClearData() {
  openDialog({
    title: 'Clear browsing data', saveLabel: 'Clear data',
    body: '<p class="dialog-text">This removes your history and, in the desktop app, cookies and site storage. Bookmarks, spaces and quick links stay.</p>',
    onSave: () => {
      app.history = [];
      if (desktopRuntime) window.orbit.clearData().catch(() => {});
      render();
      toast('Browsing data cleared');
      return true;
    },
  });
}
