/**
 * Lightweight, safe Markdown + Syntax-Highlighted Code Block renderer for PARA.
 */

export function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function highlightCode(code, lang) {
  let escaped = escapeHtml(code);
  if (/^(js|javascript|ts|typescript|json|css|html|python|py|sql)$/i.test(lang || '')) {
    escaped = escaped
      .replace(/(\/\/.*$|#.*$)/gm, '<span class="tok-com">$1</span>')
      .replace(/(&quot;.*?&quot;|&#39;.*?&#39;)/g, '<span class="tok-str">$1</span>')
      .replace(
        /\b(const|let|var|function|async|await|return|if|else|for|while|import|export|from|class|def|SELECT|FROM|WHERE|INSERT|UPDATE|CREATE|TABLE)\b/g,
        '<span class="tok-kw">$1</span>'
      )
      .replace(/\b(\d+(\.\d+)?)\b/g, '<span class="tok-num">$1</span>');
  }
  return escaped;
}

export function renderMarkdown(markdown) {
  const codeBlocks = [];
  const withPlaceholders = String(markdown || '').replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_m, lang, code) => {
    const idx = codeBlocks.length;
    const cleanLang = (lang || 'text').toLowerCase();
    const isHtml = cleanLang === 'html';
    const encodedRaw = encodeURIComponent(code.trim());
    codeBlocks.push(`
      <div class="code-block-wrap">
        <div class="code-block-header">
          <span>${escapeHtml(cleanLang)}</span>
          <div style="display:flex;gap:8px;">
            ${isHtml ? `<button type="button" class="msg-action-btn preview-code-btn" data-code="${encodedRaw}">Live Preview</button>` : ''}
            <button type="button" class="msg-action-btn copy-code-btn" data-code="${encodedRaw}">Copy</button>
          </div>
        </div>
        <pre><code>${highlightCode(code.trim(), cleanLang)}</code></pre>
      </div>
    `);
    return `@@CODE_BLOCK_${idx}@@`;
  });

  let html = escapeHtml(withPlaceholders);

  // Headings
  html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
  html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
  html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');

  // Bold, italic, inline code, links
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');

  // Bullet lists
  html = html.replace(/(?:^|\n)((?:- .+(?:\n|$))+)/g, (_m, block) => {
    const items = block
      .trim()
      .split('\n')
      .map((l) => `<li>${l.replace(/^- /, '')}</li>`)
      .join('');
    return `<ul>${items}</ul>`;
  });

  // Paragraphs
  html = html
    .split(/\n{2,}/)
    .map((p) => {
      const trimmed = p.trim();
      if (!trimmed) return '';
      if (/^<(h1|h2|h3|ul|ol|div|@@CODE_BLOCK)/.test(trimmed)) return trimmed;
      if (/^@@CODE_BLOCK_\d+@@$/.test(trimmed)) return trimmed;
      return `<p>${trimmed.replace(/\n/g, '<br>')}</p>`;
    })
    .join('');

  codeBlocks.forEach((block, idx) => {
    html = html.replace(`@@CODE_BLOCK_${idx}@@`, block);
  });

  return `<div class="md-body">${html}</div>`;
}
