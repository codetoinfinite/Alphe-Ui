/* ============================================================================
   stream.js — markdown renderer + response lifecycle simulator.
   Reproduces spec §12: optimistic user bubble → Musing → tool pills →
   progressive-markdown chunk/word fades → completion swap to standard-markdown.
   Chunk fade 400ms, word fade 100ms (research/css/shared-3-CL45MlPx.css).
   ========================================================================= */
(function (global) {

  /* ======================= markdown ====================================== */
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  /* inline → array of {t:'text'|'html', v} so the streamer can fade word runs
     while keeping chips/code/bold as single atoms (real behaviour: chunks). */
  function inline(src) {
    const out = [];
    const re = /(\[\[[^\]]+\]\])|(\*\*[^*]+\*\*)|(\*[^*]+\*)|(`[^`]+`)|(\[[^\]]+\]\([^)]+\))/g;
    let last = 0, m;
    while ((m = re.exec(src))) {
      if (m.index > last) out.push({ t: 'text', v: src.slice(last, m.index) });
      const tok = m[0];
      if (tok.startsWith('[[')) {
        const [label, url] = tok.slice(2, -2).split('|');
        out.push({ t: 'html', v: cite(label, url || '#') });
      } else if (tok.startsWith('**')) out.push({ t: 'html', v: `<strong>${esc(tok.slice(2, -2))}</strong>` });
      else if (tok.startsWith('`')) out.push({ t: 'html', v: `<code>${esc(tok.slice(1, -1))}</code>` });
      else if (tok.startsWith('*')) out.push({ t: 'html', v: `<em>${esc(tok.slice(1, -1))}</em>` });
      else {
        const mm = /\[([^\]]+)\]\(([^)]+)\)/.exec(tok);
        out.push({ t: 'html', v: `<a href="${mm[2]}" target="_blank" rel="noreferrer">${esc(mm[1])}</a>` });
      }
      last = m.index + tok.length;
    }
    if (last < src.length) out.push({ t: 'text', v: src.slice(last) });
    return out;
  }

  function cite(label, url) {
    return `<span class="cite-gap"></span><a class="cite" href="${url}" target="_blank" rel="noreferrer" ` +
      `aria-label="Citation: ${esc(label)}"><span class="pill"><span>${esc(label)}</span></span>` +
      `<span class="tail">${global.Icons.icon('arrow-up-right', { size: 14 })}</span></a>`;
  }

  const inlineHTML = (src) => inline(src).map((n) => (n.t === 'text' ? esc(n.v) : n.v)).join('');

  /* block parser: paragraphs, headings, lists, code fences, tables, rules */
  function parse(md) {
    const lines = md.replace(/\r/g, '').split('\n');
    const blocks = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }

      if (line.startsWith('```')) {
        const lang = line.slice(3).trim(); const buf = [];
        i++;
        while (i < lines.length && !lines[i].startsWith('```')) buf.push(lines[i++]);
        i++;
        blocks.push({ type: 'code', lang, text: buf.join('\n') });
        continue;
      }
      if (/^#{1,4}\s/.test(line)) {
        const lvl = line.match(/^#+/)[0].length;
        blocks.push({ type: 'heading', level: lvl, text: line.replace(/^#+\s/, '') });
        i++; continue;
      }
      if (/^(-{3,}|\*{3,})$/.test(line.trim())) { blocks.push({ type: 'hr' }); i++; continue; }
      if (line.trim().startsWith('>')) {
        const buf = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) buf.push(lines[i++].replace(/^\s*>\s?/, ''));
        blocks.push({ type: 'quote', text: buf.join(' ') });
        continue;
      }
      if (line.includes('|') && lines[i + 1] && /^\s*\|?[\s:|-]+\|/.test(lines[i + 1])) {
        /* split on | but never inside a [[citation|url]] atom */
        const rowOf = (l) => {
          const s = l.trim().replace(/^\||\|$/g, '');
          const out = []; let cur = '', depth = 0;
          for (let k = 0; k < s.length; k++) {
            if (s[k] === '[' && s[k + 1] === '[') { depth++; cur += '[['; k++; continue; }
            if (s[k] === ']' && s[k + 1] === ']') { depth--; cur += ']]'; k++; continue; }
            if (s[k] === '|' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
            cur += s[k];
          }
          out.push(cur.trim());
          return out;
        };
        const head = rowOf(lines[i]); i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes('|')) rows.push(rowOf(lines[i++]));
        blocks.push({ type: 'table', head, rows });
        continue;
      }
      if (/^\s*([-*]|\d+\.)\s/.test(line)) {
        const ordered = /^\s*\d+\./.test(line);
        const items = [];
        while (i < lines.length && /^\s*([-*]|\d+\.)\s/.test(lines[i])) {
          items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s/, ''));
        }
        blocks.push({ type: 'list', ordered, items });
        continue;
      }
      const buf = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|\s*([-*]|\d+\.)\s|>)/.test(lines[i])) {
        buf.push(lines[i++]);
      }
      blocks.push({ type: 'para', text: buf.join(' ') });
    }
    return blocks;
  }

  function blockEl(b) {
    let el;
    switch (b.type) {
      case 'heading': el = document.createElement('h' + Math.min(b.level, 6)); break;
      case 'quote':   el = document.createElement('blockquote'); break;
      case 'hr':      return document.createElement('hr');
      case 'code': {
        /* .code-block / .code-block__code are the live class names (see
           research/css). The header row (language + copy) is approximated —
           no capture of it exists in research/dom. */
        const wrap = document.createElement('div');
        wrap.className = 'code-block';
        const head = document.createElement('div');
        head.className = 'code-block-head';
        head.innerHTML = `<span class="cb-lang">${esc(b.lang || 'text')}</span>` +
          `<button class="btn cb-copy" type="button" aria-label="Copy code">` +
          `<span class="fill"></span><span class="label">` +
          `<span class="ic-copy">${global.Icons.icon('copy', { size: 14 })}</span>` +
          `<span class="ic-check">${global.Icons.icon('check', { size: 14 })}</span>` +
          `<span class="cb-copy-text">Copy</span></span></button>`;
        const pre = document.createElement('pre');
        const code = document.createElement('code');
        code.className = 'code-block__code';
        code.textContent = b.text;
        pre.appendChild(code);
        wrap.append(head, pre);
        head.querySelector('.cb-copy').addEventListener('click', (e) => {
          const btn = e.currentTarget;
          navigator.clipboard.writeText(b.text).catch(() => {});
          btn.classList.add('copied');
          btn.querySelector('.cb-copy-text').textContent = 'Copied';
          setTimeout(() => {
            btn.classList.remove('copied');
            btn.querySelector('.cb-copy-text').textContent = 'Copy';
          }, 1600);
        });
        return wrap;
      }
      case 'list':    el = document.createElement(b.ordered ? 'ol' : 'ul'); break;
      case 'table': {
        const wrap = document.createElement('div');
        wrap.className = 'table-wrap';
        const t = document.createElement('table');
        t.innerHTML = '<thead><tr>' + b.head.map((h) => `<th>${inlineHTML(h)}</th>`).join('') + '</tr></thead>' +
          '<tbody>' + b.rows.map((r) => '<tr>' + r.map((c) => `<td>${inlineHTML(c)}</td>`).join('') + '</tr>').join('') +
          '</tbody>';
        wrap.appendChild(t);
        return wrap;
      }
      default: el = document.createElement('p');
    }
    return el;
  }

  function renderStatic(md, host) {
    host.innerHTML = '';
    parse(md).forEach((b) => {
      const el = blockEl(b);
      if (b.type === 'list') el.innerHTML = b.items.map((x) => `<li>${inlineHTML(x)}</li>`).join('');
      else if (b.type === 'para' || b.type === 'heading' || b.type === 'quote') el.innerHTML = inlineHTML(b.text);
      host.appendChild(el);
    });
  }

  /* ======================= streaming ===================================== */
  const sleep = (ms, signal) => new Promise((res, rej) => {
    const t = setTimeout(res, ms);
    if (signal) signal.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('aborted', 'AbortError')); }, { once: true });
  });

  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches ||
    document.documentElement.dataset.reduceMotion === 'true';

  /* stream one block: text runs word-by-word (100ms fade), atoms as chunks */
  async function streamBlock(b, host, opts) {
    const el = blockEl(b);
    if (b.type === 'table' || b.type === 'code' || b.type === 'hr') {
      const wrap = document.createElement('span');
      wrap.className = 'chunkWrapper';
      el.classList.add('animating');
      wrap.appendChild(el);
      host.appendChild(wrap);
      opts.onGrow && opts.onGrow();
      await sleep(reduced() ? 0 : 260, opts.signal);
      return;
    }
    host.appendChild(el);

    if (b.type === 'list') {
      for (const item of b.items) {
        const li = document.createElement('li');
        el.appendChild(li);
        await streamInline(item, li, opts);
      }
      return;
    }
    await streamInline(b.text, el, opts);
  }

  async function streamInline(src, host, opts) {
    const nodes = inline(src);
    const speed = opts.speed || 16;
    for (const n of nodes) {
      if (n.t === 'html') {
        const s = document.createElement('span');
        s.className = 'chunkWrapper';
        s.innerHTML = `<span class="animating">${n.v}</span>`;
        host.appendChild(s);
        opts.onGrow && opts.onGrow();
        await sleep(reduced() ? 0 : 40, opts.signal);
        continue;
      }
      const words = n.v.split(/(\s+)/).filter((w) => w !== '');
      let batch = 0;
      for (const w of words) {
        const s = document.createElement('span');
        s.className = 'wordAnimating';
        s.textContent = w;
        host.appendChild(s);
        if (/\s/.test(w)) continue;
        batch++;
        if (batch % 3 === 0) opts.onGrow && opts.onGrow();
        await sleep(reduced() ? 0 : speed + Math.round((w.length % 4) * 6), opts.signal);
      }
    }
    opts.onGrow && opts.onGrow();
  }

  /* flatten the animated spans once the turn completes → standard-markdown  */
  function settle(host, md) { renderStatic(md, host); }

  global.MD = { parse, inlineHTML, renderStatic, blockEl };
  global.Stream = { streamBlock, streamInline, settle, sleep, reduced };
})(window);
