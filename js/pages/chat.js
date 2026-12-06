import { mountAppShell } from '../components/app-shell.js';
import { apiRequest, streamChatRequest } from '../services/api.js';
import { renderMarkdown, escapeHtml } from '../components/markdown.js';
import { showToast } from '../components/toast.js';

let currentConversationId = new URLSearchParams(window.location.search).get('id') || null;
let currentMode = 'agent';
let attachments = [];
let activeAbortController = null;
let pendingRunId = null;
let currentStudioCode = '';
let studioPaused = false;
let studioEditOpen = false;

const shell = await mountAppShell({
  activeNav: 'chat',
  pageTitle: 'PARA Workspace',
  onSelectConversation: (id) => loadConversation(id),
  onNewChat: () => startNewChat()
});

if (!shell) {
  throw new Error('Redirecting to auth');
}

const messagesEl = document.getElementById('chat-messages');
const welcomeEl = document.getElementById('welcome-screen');
const inputEl = document.getElementById('chat-input');
const sendBtn = document.getElementById('send-btn');
const stopBtn = document.getElementById('stop-btn');
const traceWrap = document.getElementById('agent-trace-container');
const traceOrb = document.getElementById('trace-orb');
const traceLabel = document.getElementById('trace-stage-label');
const traceDetail = document.getElementById('trace-stage-detail');
const projectSelect = document.getElementById('project-context-select');
const studioDrawer = document.getElementById('studio-drawer');
const studioIframe = document.getElementById('studio-iframe');
const studioCodeEditor = document.getElementById('studio-code-editor');

// Load user projects into selector
async function loadProjectsDropdown() {
  try {
    const { projects } = await apiRequest('/api/projects');
    projectSelect.innerHTML = `<option value="">No Project</option>`;
    (projects || []).forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      projectSelect.appendChild(opt);
    });
  } catch {
    // non-fatal
  }
}
loadProjectsDropdown();

function startNewChat() {
  currentConversationId = null;
  const url = new URL(window.location.href);
  url.searchParams.delete('id');
  window.history.replaceState({}, '', url);
  messagesEl.innerHTML = '';
  messagesEl.appendChild(welcomeEl);
  welcomeEl.style.display = 'flex';
}

function formatTime(iso) {
  try {
    return new Date(iso || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function appendMessageElement({ id, role, content, created_at }) {
  if (welcomeEl.parentNode === messagesEl) {
    welcomeEl.style.display = 'none';
  }
  const row = document.createElement('div');
  row.className = `msg-row ${role}`;
  if (id) row.dataset.msgId = id;

  const avatar =
    role === 'assistant'
      ? `<para-orb size="sm" state="idle"></para-orb>`
      : `<div class="user-avatar">${escapeHtml((shell.user.email || 'U').slice(0, 2).toUpperCase())}</div>`;

  const bodyHtml = role === 'assistant' ? renderMarkdown(content) : `<div class="md-body"><p>${escapeHtml(content).replace(/\n/g, '<br>')}</p></div>`;

  const actionsHtml =
    role === 'assistant'
      ? `
      <button type="button" class="msg-action-btn copy-msg-btn">Copy</button>
      <button type="button" class="msg-action-btn regen-msg-btn">Regenerate</button>`
      : `<button type="button" class="msg-action-btn edit-msg-btn">Edit &amp; Resend</button>`;

  row.innerHTML = `
    ${avatar}
    <div class="msg-bubble">
      <div class="msg-content">${bodyHtml}</div>
      <div class="msg-meta">
        <span>${formatTime(created_at)}</span>
        <div class="msg-actions">${actionsHtml}</div>
      </div>
    </div>
  `;

  row._rawContent = content;
  bindMessageActions(row);
  messagesEl.appendChild(row);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return row;
}

function bindMessageActions(row) {
  const copyBtn = row.querySelector('.copy-msg-btn');
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      navigator.clipboard.writeText(row._rawContent || '');
      showToast('Response copied to clipboard');
    });
  }

  const regenBtn = row.querySelector('.regen-msg-btn');
  if (regenBtn) {
    regenBtn.addEventListener('click', () => {
      const userRows = [...messagesEl.querySelectorAll('.msg-row.user')];
      const lastUser = userRows[userRows.length - 1];
      if (lastUser?._rawContent) {
        sendMessage(lastUser._rawContent);
      }
    });
  }

  const editBtn = row.querySelector('.edit-msg-btn');
  if (editBtn) {
    editBtn.addEventListener('click', () => {
      inputEl.value = row._rawContent || '';
      inputEl.focus();
    });
  }

  row.querySelectorAll('.copy-code-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigator.clipboard.writeText(decodeURIComponent(btn.getAttribute('data-code') || ''));
      showToast('Code copied');
    });
  });

  row.querySelectorAll('.preview-code-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const code = decodeURIComponent(btn.getAttribute('data-code') || '');
      openStudioPreview(code);
    });
  });
}

async function loadConversation(convId) {
  try {
    const { conversation, messages } = await apiRequest(`/api/conversations?id=${encodeURIComponent(convId)}`);
    currentConversationId = conversation.id;
    const url = new URL(window.location.href);
    url.searchParams.set('id', convId);
    window.history.replaceState({}, '', url);

    if (conversation.mode) setMode(conversation.mode);
    if (conversation.project_id) projectSelect.value = conversation.project_id;

    messagesEl.innerHTML = '';
    if (!messages || messages.length === 0) {
      messagesEl.appendChild(welcomeEl);
      welcomeEl.style.display = 'flex';
    } else {
      messages.forEach((m) => appendMessageElement(m));
    }
  } catch (err) {
    showToast(err.message);
  }
}

if (currentConversationId) {
  loadConversation(currentConversationId);
}

function setMode(mode) {
  currentMode = mode;
  document.querySelectorAll('.mode-pill').forEach((p) => {
    p.classList.toggle('active', p.getAttribute('data-mode') === mode);
  });
  document.getElementById('toggle-studio-btn').style.display =
    mode === 'creative' || mode === 'animation' || currentStudioCode ? 'inline-flex' : 'none';
}

document.querySelectorAll('.mode-pill').forEach((pill) => {
  pill.addEventListener('click', () => setMode(pill.getAttribute('data-mode')));
});

document.querySelectorAll('.prompt-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    setMode(chip.getAttribute('data-mode') || 'agent');
    sendMessage(chip.getAttribute('data-prompt'));
  });
});

// Attachments
document.getElementById('attach-btn').addEventListener('click', () => {
  document.getElementById('file-attach-input').click();
});

document.getElementById('file-attach-input').addEventListener('change', async (e) => {
  for (const file of e.target.files) {
    if (file.size > 250_000) {
      showToast(`${file.name} is too large (max 250KB text/code).`);
      continue;
    }
    const content = await file.text();
    attachments.push({ name: file.name, type: file.type || 'text/plain', content });
  }
  renderAttachmentsBar();
  e.target.value = '';
});

function renderAttachmentsBar() {
  const bar = document.getElementById('attachments-bar');
  if (attachments.length === 0) {
    bar.style.display = 'none';
    bar.innerHTML = '';
    return;
  }
  bar.style.display = 'flex';
  bar.innerHTML = attachments
    .map(
      (a, idx) => `
      <span class="attachment-pill">
        <span>${escapeHtml(a.name)}</span>
        <button type="button" class="msg-action-btn" data-rm-att="${idx}">✕</button>
      </span>`
    )
    .join('');
  bar.querySelectorAll('[data-rm-att]').forEach((btn) => {
    btn.addEventListener('click', () => {
      attachments.splice(Number(btn.getAttribute('data-rm-att')), 1);
      renderAttachmentsBar();
    });
  });
}

// Auto-resize textarea
inputEl.addEventListener('input', () => {
  inputEl.style.height = 'auto';
  inputEl.style.height = Math.min(180, inputEl.scrollHeight) + 'px';
  const welcomeOrb = document.getElementById('welcome-orb');
  if (welcomeOrb) {
    welcomeOrb.setAttribute('state', inputEl.value.trim() ? 'listening' : 'idle');
  }
});

inputEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

sendBtn.addEventListener('click', () => sendMessage());
stopBtn.addEventListener('click', () => {
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
});

async function sendMessage(overrideText) {
  const text = (overrideText !== undefined ? overrideText : inputEl.value).trim();
  if (!text || activeAbortController) return;

  if (overrideText === undefined) {
    inputEl.value = '';
    inputEl.style.height = 'auto';
  }

  const sentAttachments = [...attachments];
  attachments = [];
  renderAttachmentsBar();

  appendMessageElement({ role: 'user', content: text, created_at: new Date().toISOString() });
  const assistantRow = appendMessageElement({ role: 'assistant', content: '...', created_at: new Date().toISOString() });
  const assistantOrb = assistantRow.querySelector('para-orb');
  const contentContainer = assistantRow.querySelector('.msg-content');
  assistantOrb?.setAttribute('state', 'thinking');

  traceWrap.style.display = 'block';
  traceOrb?.setAttribute('state', 'thinking');
  traceLabel.textContent = 'Understanding Request';
  traceDetail.textContent = 'Connecting to PARA Agent Engine...';

  activeAbortController = new AbortController();
  sendBtn.style.display = 'none';
  stopBtn.style.display = 'inline-flex';

  let assembled = '';

  try {
    await streamChatRequest(
      {
        conversation_id: currentConversationId,
        project_id: projectSelect.value || null,
        mode: currentMode,
        message: text,
        attachments: sentAttachments
      },
      {
        signal: activeAbortController.signal,
        onEvent: (event, data) => {
          if (event === 'init') {
            if (data.conversation_id) {
              currentConversationId = data.conversation_id;
              const url = new URL(window.location.href);
              url.searchParams.set('id', currentConversationId);
              window.history.replaceState({}, '', url);
            }
            if (data.quota) shell.updateQuotaUI(data.quota);
          } else if (event === 'stage') {
            traceLabel.textContent = data.label || 'Processing';
            traceDetail.textContent = data.detail || '';
            const orbState = data.key === 'responding' ? 'responding' : data.key === 'execution' ? 'processing' : 'thinking';
            traceOrb?.setAttribute('state', orbState);
            assistantOrb?.setAttribute('state', orbState);
          } else if (event === 'token') {
            assembled += data.delta || '';
            assistantRow._rawContent = assembled;
            contentContainer.innerHTML = renderMarkdown(assembled);
            messagesEl.scrollTop = messagesEl.scrollHeight;
          } else if (event === 'confirmation_required') {
            pendingRunId = data.run_id;
            document.getElementById('confirm-summary').textContent = data.summary || 'Confirm action execution?';
            document.getElementById('confirm-args').textContent = JSON.stringify(data.arguments || {}, null, 2);
            document.getElementById('confirm-modal').classList.remove('hidden');
            contentContainer.innerHTML = renderMarkdown(`Awaiting your confirmation to execute \`${data.tool_name}\`.`);
          } else if (event === 'done') {
            bindMessageActions(assistantRow);
            if (data.quota) shell.updateQuotaUI(data.quota);
            if (data.artifact?.html_code) {
              openStudioPreview(data.artifact.html_code);
            }
            shell.refreshHistory();
          } else if (event === 'error') {
            assistantOrb?.setAttribute('state', 'error');
            showToast(data.message || 'Agent error');
          }
        }
      }
    );
  } catch (err) {
    if (err.name === 'AbortError') {
      assistantRow._rawContent = assembled || 'Generation stopped.';
      contentContainer.innerHTML = renderMarkdown(assistantRow._rawContent);
    } else {
      assistantOrb?.setAttribute('state', 'error');
      contentContainer.innerHTML = renderMarkdown(`**Error:** ${err.message}`);
      showToast(err.message);
      if (err.data?.quota) shell.updateQuotaUI(err.data.quota);
    }
  } finally {
    activeAbortController = null;
    sendBtn.style.display = 'inline-flex';
    stopBtn.style.display = 'none';
    traceWrap.style.display = 'none';
    assistantOrb?.setAttribute('state', 'idle');
  }
}

// Confirmation Modal Handlers
async function resolveConfirmation(approved) {
  const modal = document.getElementById('confirm-modal');
  modal.classList.add('hidden');
  if (!pendingRunId) return;

  const runId = pendingRunId;
  pendingRunId = null;

  try {
    const res = await apiRequest('/api/agent/confirm', {
      method: 'POST',
      body: JSON.stringify({ run_id: runId, approved })
    });
    appendMessageElement({ role: 'assistant', content: res.message, created_at: new Date().toISOString() });
  } catch (err) {
    showToast(err.message);
  }
}

document.getElementById('confirm-approve-btn').addEventListener('click', () => resolveConfirmation(true));
document.getElementById('confirm-deny-btn').addEventListener('click', () => resolveConfirmation(false));

// Creative & Animation Studio Drawer Controls
function openStudioPreview(htmlCode) {
  currentStudioCode = htmlCode;
  studioCodeEditor.value = htmlCode;
  studioDrawer.classList.remove('hidden');
  document.getElementById('toggle-studio-btn').style.display = 'inline-flex';
  renderStudioIframe();
}

function renderStudioIframe() {
  const speed = document.getElementById('studio-speed-select').value || '1';
  const speedScript = `
    <script>
      (function(){
        const rate = ${Number(speed) || 1};
        const paused = ${studioPaused ? 'true' : 'false'};
        if (document.getAnimations) {
          setTimeout(() => {
            document.getAnimations().forEach(a => {
              a.playbackRate = rate;
              if (paused) a.pause(); else a.play();
            });
          }, 50);
        }
      })();
    <\/script>
  `;
  const docHtml = currentStudioCode.includes('</body>')
    ? currentStudioCode.replace('</body>', `${speedScript}</body>`)
    : `${currentStudioCode}${speedScript}`;
  studioIframe.srcdoc = docHtml;
}

document.getElementById('toggle-studio-btn').addEventListener('click', () => {
  studioDrawer.classList.toggle('hidden');
});
document.getElementById('studio-close-btn').addEventListener('click', () => {
  studioDrawer.classList.add('hidden');
});
document.getElementById('studio-speed-select').addEventListener('change', renderStudioIframe);
document.getElementById('studio-play-btn').addEventListener('click', (e) => {
  studioPaused = !studioPaused;
  e.target.textContent = studioPaused ? 'Play' : 'Pause';
  renderStudioIframe();
});

document.getElementById('studio-size-select').addEventListener('change', (e) => {
  const val = e.target.value;
  if (val === '100%') {
    studioIframe.style.width = '100%';
    studioIframe.style.height = '100%';
  } else if (val === '16:9') {
    studioIframe.style.width = '640px';
    studioIframe.style.height = '360px';
  } else if (val === '9:16') {
    studioIframe.style.width = '320px';
    studioIframe.style.height = '568px';
  } else if (val === '1:1') {
    studioIframe.style.width = '440px';
    studioIframe.style.height = '440px';
  }
});

document.getElementById('studio-code-btn').addEventListener('click', () => {
  studioEditOpen = !studioEditOpen;
  document.getElementById('studio-stage').style.display = studioEditOpen ? 'none' : 'flex';
  document.getElementById('studio-editor-wrap').style.display = studioEditOpen ? 'flex' : 'none';
});

document.getElementById('studio-apply-code-btn').addEventListener('click', () => {
  currentStudioCode = studioCodeEditor.value;
  studioEditOpen = false;
  document.getElementById('studio-stage').style.display = 'flex';
  document.getElementById('studio-editor-wrap').style.display = 'none';
  renderStudioIframe();
});

document.getElementById('studio-copy-btn').addEventListener('click', () => {
  navigator.clipboard.writeText(currentStudioCode);
  showToast('HTML source copied');
});

document.getElementById('studio-export-btn').addEventListener('click', () => {
  const blob = new Blob([currentStudioCode], { type: 'text/html;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'para-creation.html';
  a.click();
});

document.getElementById('studio-fullscreen-btn').addEventListener('click', () => {
  if (studioIframe.requestFullscreen) studioIframe.requestFullscreen();
});

document.getElementById('studio-record-btn').addEventListener('click', async () => {
  try {
    const doc = studioIframe.contentDocument;
    const canvas = doc?.querySelector('canvas');
    if (!canvas || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      showToast('WebM video export requires an HTML5 <canvas> scene. Use Export HTML for CSS/SVG animations.');
      return;
    }
    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    const chunks = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'para-animation.webm';
      a.click();
      showToast('WebM video exported');
    };
    showToast('Recording 4-second WebM clip from Canvas...');
    recorder.start();
    setTimeout(() => recorder.stop(), 4000);
  } catch (err) {
    showToast('Unable to record WebM: ' + err.message);
  }
});
