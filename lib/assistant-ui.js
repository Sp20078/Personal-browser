/* Orbit AI assistant panel. Loaded after bridge.js and before app.js; uses app globals at call time. */
const assistantState = {
  open: false,
  busy: false,
  status: null,
  messages: [],
  settingsOpen: false,
  useMemory: false,
  error: '',
};

const ASSISTANT_QUICK = [
  { mode: 'summary', label: 'Summarize page' },
  { mode: 'keypoints', label: 'Key points' },
  { mode: 'explain', label: 'Explain simply' },
  { mode: 'selection', label: 'Summarize selection' },
  { mode: 'tabs', label: 'Summarize all tabs' },
  { mode: 'memory', label: 'Summarize Memory' },
];
const ASSISTANT_PROMPTS = {
  summary: 'Summarize this page',
  keypoints: 'List the key points of this page',
  explain: 'Explain this page simply',
  selection: 'Summarize the selected text',
  tabs: 'Summarize all open tabs',
  memory: 'Summarize Memory',
  'memory-ask': 'Ask about saved Memory',
};
const ASSISTANT_FALLBACK_PROVIDERS = [
  { id: 'none', name: 'Off' },
  { id: 'openai', name: 'OpenAI' },
  { id: 'openrouter', name: 'OpenRouter' },
  { id: 'ollama', name: 'Ollama (local)' },
  { id: 'custom', name: 'Custom OpenAI-compatible' },
];

function assistantDesktop() {
  return Boolean(window.orbit) && typeof window.orbit.aiSummarize === 'function';
}

function assistantStatusLine(st, desktop) {
  if (!desktop) return 'Needs the desktop app';
  if (!st) return 'Loading…';
  if (st.provider === 'none') return 'Not set up';
  if (!st.configured) return st.needsKey && !st.hasKey ? 'Add an API key to finish setup' : 'Finish setup';
  return `${st.providerName || st.provider} · ${st.model}`;
}

function toggleAssistant(force) {
  const next = typeof force === 'boolean' ? force : !assistantState.open;
  assistantState.open = next;
  const panel = $('#aiPanel');
  const content = $('#content');
  if (!panel || !content) return;
  panel.hidden = !next;
  content.classList.toggle('ai-open', next);
  const btn = $('#assistantButton');
  if (btn) {
    btn.setAttribute('aria-expanded', String(next));
    btn.classList.toggle('on', next);
  }
  if (next) {
    assistantState.settingsOpen = !(assistantState.status && assistantState.status.configured);
    assistantState.error = '';
    renderAssistantPanel();
    refreshAssistantStatus();
  }
  if (typeof syncBounds === 'function') syncBounds();
}

function refreshAssistantStatus() {
  if (!assistantDesktop()) {
    assistantState.status = null;
    renderAssistantPanel();
    return;
  }
  window.orbit.aiStatus().then(status => {
    assistantState.status = status || null;
    if (assistantState.open) {
      renderAssistantPanel();
      const input = $('#aiQuestion');
      if (input && status && status.configured) input.focus();
    }
  }).catch(() => {
    assistantState.error = 'Could not load the AI settings.';
    if (assistantState.open) renderAssistantPanel();
  });
}

function renderAssistantSource(source) {
  const list = Array.isArray(source) ? source : [source];
  const links = list
    .filter(s => s && (s.title || s.url))
    .map(s => (s.url
      ? `<button class="ai-link" type="button" data-ai="open-source" data-url="${esc(s.url)}" data-title="${esc(s.title || s.url)}">${esc(s.title || s.url)}</button>`
      : `<span class="ai-link ai-source-name">${esc(s.title || 'Untitled')}</span>`))
    .join('');
  return links ? `<div class="ai-source"><span class="ai-hint">Source</span>${links}</div>` : '';
}

function renderAssistantMessages() {
  const box = $('#aiMessages');
  if (!box) return;
  const rows = assistantState.messages.map(m => {
    const source = m.source ? renderAssistantSource(m.source) : '';
    return `<div class="ai-msg ${m.role}"><strong>${m.role === 'user' ? 'You' : 'Orbit AI'}</strong><div class="ai-text">${esc(m.text).replace(/\n/g, '<br>')}</div>${source}</div>`;
  }).join('');
  box.innerHTML = rows || '<p class="ai-hint">Ask about the page you are on, or use a quick action above.</p>';
  const body = $('#aiBody');
  if (body) body.scrollTop = body.scrollHeight;
  const err = $('#aiError');
  if (err) {
    err.hidden = !assistantState.error;
    err.textContent = assistantState.error || '';
  }
}
function renderAssistantPanel() {
  const panel = $('#aiPanel');
  if (!panel) return;
  const st = assistantState.status;
  const desktop = assistantDesktop();
  const providers = st && Array.isArray(st.providers) && st.providers.length ? st.providers : ASSISTANT_FALLBACK_PROVIDERS;
  const current = st ? st.provider : 'none';
  const providerOptions = providers
    .map(p => `<option value="${esc(p.id)}"${p.id === current ? ' selected' : ''}>${esc(p.name)}</option>`)
    .join('');
  const showBaseUrl = current === 'custom';
  const setup = assistantState.settingsOpen ? `<div class="ai-setup">
      <label class="field"><span>Provider</span><select id="aiProvider">${providerOptions}</select></label>
      <label class="field"><span>Model</span><input id="aiModel" value="${esc(st ? st.model : '')}" placeholder="Model name" autocomplete="off" spellcheck="false"></label>
      <label class="field" id="aiBaseUrlField"${showBaseUrl ? '' : ' hidden'}><span>Provider address</span><input id="aiBaseUrl" value="${esc(st ? st.baseUrl : '')}" placeholder="https://example.com/v1" autocomplete="off" spellcheck="false"></label>
      <label class="field"><span>API key</span><input id="aiKey" type="password" placeholder="${st && st.hasKey ? 'Key saved. Type a new key to replace it.' : 'Paste a key (not needed for Ollama)'}" autocomplete="off" spellcheck="false"></label>
      <div class="ai-row">
        <button class="btn primary" type="button" data-ai="save-settings">Save</button>
        ${st && st.hasKey ? '<button class="btn" type="button" data-ai="clear-key">Clear saved key</button>' : ''}
      </div>
      <p class="ai-hint">The key stays in the desktop app and is never added to web pages. Page text goes to your provider only when you ask.</p>
    </div>` : '';
  const disabled = assistantState.busy || !desktop ? ' disabled' : '';
  panel.innerHTML = `<div class="ai-head">
      <span class="ai-mark" aria-hidden="true">✦</span>
      <div><strong>Orbit AI</strong><small id="aiStatusLine">${esc(assistantStatusLine(st, desktop))}</small></div>
      <button class="icon-close" type="button" data-ai="settings" aria-label="AI settings" aria-expanded="${assistantState.settingsOpen}" title="AI settings">⚙</button>
      <button class="icon-close" type="button" data-ai="close" aria-label="Close assistant" title="Close">×</button>
    </div>
    <div class="ai-body" id="aiBody">
      ${setup}
      <div class="ai-actions">
        <button class="btn${assistantState.useMemory ? ' active' : ''}" type="button" data-ai="use-memory" aria-pressed="${assistantState.useMemory}"${disabled}>Use Memory</button>
        ${ASSISTANT_QUICK.map(q => `<button class="btn" type="button" data-ai="${q.mode}"${disabled}>${esc(q.label)}</button>`).join('')}
        ${assistantState.busy ? '<span class="ai-busy" role="status">Thinking…</span>' : ''}
      </div>
      <p class="ai-error" id="aiError" role="alert" hidden></p>
      <div class="ai-messages" id="aiMessages" aria-live="polite"></div>
      ${!desktop ? '<p class="ai-hint">The AI assistant works in the desktop app (npm start).</p>' : ''}
    </div>
    <div class="ai-foot">
      <form class="ai-form" id="aiForm">
        <input id="aiQuestion" placeholder="${assistantState.useMemory ? 'Ask about saved Memory' : 'Ask about this page'}" aria-label="${assistantState.useMemory ? 'Ask about saved Memory' : 'Ask about this page'}" autocomplete="off"${disabled}>
        <button class="btn primary" type="submit"${disabled}>Ask</button>
      </form>
      <div class="ai-foot-row">
        <span class="ai-hint">AI answers can be wrong. Check the source.</span>
        <button class="btn" type="button" data-ai="new-chat" title="New chat">New chat</button>
      </div>
    </div>`;
  renderAssistantMessages();
  const providerSelect = $('#aiProvider');
  if (providerSelect) providerSelect.addEventListener('change', () => {
    const field = $('#aiBaseUrlField');
    if (field) field.hidden = providerSelect.value !== 'custom';
  });
}

async function saveAssistantSettings() {
  if (!assistantDesktop()) return;
  const provider = $('#aiProvider') ? $('#aiProvider').value : 'none';
  const model = $('#aiModel') ? $('#aiModel').value.trim() : '';
  const baseUrl = $('#aiBaseUrl') ? $('#aiBaseUrl').value.trim() : '';
  const apiKey = $('#aiKey') ? $('#aiKey').value.trim() : '';
  try {
    const res = await window.orbit.aiConfigure({ provider, model, baseUrl, apiKey: apiKey || undefined });
    if (!res || !res.ok) {
      assistantState.error = (res && res.error) || 'Could not save the AI settings.';
      renderAssistantMessages();
      return;
    }
    assistantState.status = res.status || assistantState.status;
    assistantState.settingsOpen = false;
    assistantState.error = '';
    renderAssistantPanel();
    toast('AI settings saved');
  } catch {
    assistantState.error = 'Could not save the AI settings.';
    renderAssistantMessages();
  }
}

async function clearAssistantKey() {
  if (!assistantDesktop()) return;
  try {
    const res = await window.orbit.aiClearKey();
    assistantState.status = (res && res.status) || assistantState.status;
    assistantState.error = '';
    renderAssistantPanel();
    toast('Saved AI key cleared');
  } catch {
    assistantState.error = 'Could not clear the key.';
    renderAssistantMessages();
  }
}

async function runAssistant(mode, question) {
  if (assistantState.busy) return;
  if (!assistantDesktop()) {
    assistantState.error = 'The AI assistant works in the desktop app (npm start).';
    renderAssistantMessages();
    return;
  }
  const q = String(question || '').trim();
  if ((mode === 'ask' || mode === 'memory-ask') && !q) return;
  const label = mode === 'ask' || mode === 'memory-ask' ? q : (ASSISTANT_PROMPTS[mode] || 'Summarize this page');
  const history = assistantState.messages.map(m => ({ role: m.role, content: m.text }));
  assistantState.messages.push({ role: 'user', text: label });
  assistantState.busy = true;
  assistantState.error = '';
  renderAssistantPanel();
  try {
    const res = await window.orbit.aiSummarize({ mode, question: mode === 'ask' || mode === 'memory-ask' ? q : '', history });
    if (res && res.ok) assistantState.messages.push({ role: 'assistant', text: res.text, source: res.source });
    else assistantState.error = (res && res.error) || 'The AI request failed.';
  } catch {
    assistantState.error = 'The AI request failed. Check your connection and settings.';
  }
  assistantState.busy = false;
  if (!assistantState.open) return;
  renderAssistantPanel();
  const input = $('#aiQuestion');
  if (input) input.focus();
}

function initAssistant() {
  const panel = $('#aiPanel');
  if (!panel) return;
  panel.addEventListener('click', (e) => {
    const el = e.target.closest('[data-ai]');
    if (!el) return;
    e.preventDefault();
    const act = el.dataset.ai;
    if (act === 'close') {
      toggleAssistant(false);
      const btn = $('#assistantButton');
      if (btn) btn.focus();
    } else if (act === 'settings') {
      assistantState.settingsOpen = !assistantState.settingsOpen;
      renderAssistantPanel();
    } else if (act === 'save-settings') {
      saveAssistantSettings();
    } else if (act === 'clear-key') {
      clearAssistantKey();
    } else if (act === 'new-chat') {
      assistantState.messages = [];
      assistantState.error = '';
      renderAssistantPanel();
      const input = $('#aiQuestion');
      if (input) input.focus();
    } else if (act === 'open-source') {
      const url = el.dataset.url;
      if (url) openInNewTab(url, el.dataset.title || url);
      toggleAssistant(false);
    } else if (act === 'use-memory') {
      assistantState.useMemory = !assistantState.useMemory;
      renderAssistantPanel();
      const input = $('#aiQuestion');
      if (input) input.focus();
    } else if (ASSISTANT_QUICK.some(q => q.mode === act)) {
      runAssistant(act);
    }
  });
  panel.addEventListener('submit', (e) => {
    if (e.target && e.target.id === 'aiForm') {
      e.preventDefault();
      const input = $('#aiQuestion');
      const q = input ? input.value.trim() : '';
      if (q) runAssistant(assistantState.useMemory ? 'memory-ask' : 'ask', q);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !assistantState.open) return;
    const dlg = $('#dialog');
    if (dlg && !dlg.hidden) return;
    toggleAssistant(false);
  });
}
