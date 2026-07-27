/* ============================================================================
   app.js — controller: routing (home ↔ chat), composer, menus, search dialog,
   keyboard map (spec §14) and the response lifecycle orchestration (spec §12).
   ========================================================================= */
(function () {
  'use strict';

  const $  = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const ic = (n, o) => window.Icons.icon(n, o);

  const STOP_SVG = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">' +
                   '<rect x="7" y="7" width="10" height="10" rx="2"/></svg>';

  const state = {
    view: 'home',
    surface: 'chat',
    model: window.Data.models.find((m) => m.id === 'opus-5'),
    effort: 'High',
    chats: window.Data.recents.slice(),
    activeId: null,
    messages: [],          // {role, text, node}
    streaming: false,
    abort: null,
    pinned: true,
    webSearch: true,
    extendedThinking: true,
    artifacts: true,
    skill: null,
    responses: 0,
    usageDismissed: false,
  };

  /* refs filled at boot */
  let composer, editor, editorWrap, sendSlot, btnVoice, btnSend, btnStop, paneScroll, feed;

  /* ========================================================================
     BOOT
     ===================================================================== */
  function boot() {
    mountComposer();
    window.Icons.hydrate(document);
    $('#wordmark').innerHTML = ic('wordmark');
    $('#greeting-mark').innerHTML = ic('starburst');
    $('#voice-icon').innerHTML = ic('equalizer');
    $('#greeting-text').textContent = greeting();

    paneScroll = $('#pane-scroll');
    feed = $('#feed');

    renderRecents();
    wireSidebar();
    wireHeader();
    wireHome();
    wireComposer();
    wireScroll();
    wireKeys();

    $$('.seg').forEach(wireSeg);
    window.Menus.attachTooltips(document);

    /* pages own every sidebar destination; the router is the only dispatcher */
    window.Pages.init({
      state, toast, go, openChat, newChat, escapeHTML, ic, setMode, renderRecents,
      activeChat, onSettingsClose: () => { if (location.hash !== lastAppHash) go(lastAppHash); },
    });
    addEventListener('hashchange', route);
    setView('home');
    route();
  }

  function greeting() {
    const h = new Date().getHours();
    const name = 'Pat';
    if (h < 5)  return 'Hello, night owl';
    if (h < 12) return `Good morning, ${name}`;
    if (h < 18) return `Good afternoon, ${name}`;
    return `Good evening, ${name}`;
  }

  /* ========================================================================
     COMPOSER — one instance, re-parented between home and dock (spec §9)
     ===================================================================== */
  function mountComposer() {
    const frag = $('#tpl-composer').content.cloneNode(true);
    $('#home-composer-slot').appendChild(frag);
    composer   = $('#composer');
    editor     = $('#editor');
    editorWrap = $('#editor-wrap');
    sendSlot   = $('#send-slot');
    btnVoice   = $('#btn-voice');

    btnSend = document.createElement('button');
    btnSend.className = 'btn icon-only brand';
    btnSend.id = 'btn-send';
    btnSend.type = 'button';
    btnSend.hidden = true;
    btnSend.setAttribute('aria-label', 'Send message');
    btnSend.innerHTML = `<span class="fill"></span><span class="label">${ic('arrow-up')}</span>`;

    btnStop = document.createElement('button');
    btnStop.className = 'btn icon-only brand';
    btnStop.id = 'btn-stop';
    btnStop.type = 'button';
    btnStop.hidden = true;
    btnStop.setAttribute('aria-label', 'Stop response');
    btnStop.innerHTML = `<span class="fill"></span><span class="label">${STOP_SVG}</span>`;

    sendSlot.append(btnSend, btnStop);
  }

  function editorText() {
    return editor.innerText.replace(/ /g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  }

  function placeholder() {
    /* home keeps the greeting prompt on both surfaces; a chat says "Write a
       message…" (screenshots 01/02) */
    return state.view === 'home' ? 'How can I help you today?' : 'Write a message…';
  }

  function syncEmpty() {
    const empty = editorText() === '';
    if (empty) {
      const first = editor.firstElementChild;
      if (editor.children.length !== 1 || !first || first.tagName !== 'P') {
        const focused = document.activeElement === editor;
        editor.innerHTML = '<p><br></p>';
        if (focused) focusEnd();
      }
      editor.firstElementChild.classList.add('is-empty');
      editor.firstElementChild.dataset.placeholder = placeholder();
    } else {
      $$('p', editor).forEach((p) => p.classList.remove('is-empty'));
    }
    /* Cowork has no voice-mode button, only the mic (screenshot 08) */
    btnVoice.hidden = !empty || state.streaming || state.surface === 'cowork';
    btnSend.hidden  = empty || state.streaming;
    btnStop.hidden  = !state.streaming;
  }

  function clearEditor() { editor.innerHTML = '<p><br></p>'; syncEmpty(); }

  function setEditorText(t) {
    editor.innerHTML = '';
    t.split('\n').forEach((line) => {
      const p = document.createElement('p');
      if (line) p.textContent = line; else p.innerHTML = '<br>';
      editor.appendChild(p);
    });
    syncEmpty();
    focusEnd();
  }

  function focusEnd() {
    editor.focus();
    const r = document.createRange();
    r.selectNodeContents(editor); r.collapse(false);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }

  function wireComposer() {
    editor.addEventListener('input', syncEmpty);
    editor.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        if (!state.streaming) submit();
      }
    });
    editor.addEventListener('paste', (e) => {
      e.preventDefault();
      const t = (e.clipboardData || window.clipboardData).getData('text/plain');
      document.execCommand('insertText', false, t);
    });
    composer.addEventListener('mousedown', (e) => {
      if (e.target === composer || e.target.classList.contains('composer-inner')) {
        e.preventDefault(); focusEnd();
      }
    });

    btnSend.addEventListener('click', submit);
    btnStop.addEventListener('click', () => state.abort && state.abort.abort());
    $('#btn-attach').addEventListener('click', (e) => openAttach(e.currentTarget));
    $('#btn-model').addEventListener('click', (e) => openModel(e.currentTarget));
    $('#btn-composer-settings').addEventListener('click', (e) => openComposerSettings(e.currentTarget));
    $('#btn-mic').addEventListener('click', () => toast('Recording is not wired up in the harness'));
    btnVoice.addEventListener('click', () => toast('Voice mode is not wired up in the harness'));
    $('#file-upload').addEventListener('change', (e) => {
      [...e.target.files].forEach((f) => addChip(f.name, 'paperclip'));
      e.target.value = '';
    });
  }

  function addChip(label, icon) {
    const slot = $('#chip-slot');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.style.cssText = 'height:26px;font-size:12px;border-radius:999px';
    b.innerHTML = `<span class="fill" style="background:var(--cds-alpha-2)"></span>` +
                  `<span class="label">${ic(icon, { size: 14 })}${label}${ic('close', { size: 14 })}</span>`;
    b.addEventListener('click', () => b.remove());
    slot.appendChild(b);
  }

  /* ========================================================================
     ROUTING
     ===================================================================== */
  function setView(v) {
    state.view = v;
    const home = v === 'home';
    const page = v === 'page';
    $('#view-home').hidden = !home;
    $('#view-chat').hidden = home || page;
    $('#view-page').hidden = !page;
    $('#dock').hidden = home || page;
    $('#header-title').hidden = home || page;
    $('#btn-share').hidden = home || page;
    if (page) return;                    /* pages own the pane; composer stays put */

    editorWrap.dataset.variant = home ? 'home' : 'chat';
    /* the Chat/Cowork segment only exists on home — the docked composer shows
       just "+" on the left (screenshots 01/02) */
    $('#seg-surface').hidden = !home;
    if (!home && state.surface === 'cowork') $('.seg-item[data-value="chat"]').click();

    const slot = home ? $('#home-composer-slot') : $('#dock-composer-slot');
    if (composer.parentElement !== slot) slot.appendChild(composer);
    syncEmpty();
    /* the New row is the current route until a chat is opened */
    if (state.activeId) $('#nav-new').removeAttribute('aria-current');
    else $('#nav-new').setAttribute('aria-current', 'page');
    document.title = home ? 'New chat' : (activeChat() ? activeChat().title : 'Claude');
    if (!home) scrollBottom(true);
  }

  /* ---- hash router (spec §19.1) ----------------------------------------
     Every sidebar destination is a hash route so back/forward work and a
     deep link opens the right page. `go()` is the only dispatcher; the seg
     controls and rows all call it rather than rendering directly.          */
  const PAGE_ROUTES = ['chats', 'projects', 'artifacts', 'scheduled', 'design', 'code'];
  let suppressRoute = false;   /* set while we are the ones writing location.hash */
  let lastAppHash = '#/new';   /* what to restore when the settings modal closes */

  function go(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  function silentHash(hash) {
    suppressRoute = true;
    location.hash = hash;
    /* hashchange is async — clear the guard after it has fired */
    setTimeout(() => { suppressRoute = false; }, 0);
  }

  function route() {
    if (suppressRoute) return;
    const h = location.hash || '#/new';

    /* the settings modal layers over whatever page is behind it */
    if (h.startsWith('#settings')) {
      window.Pages.openSettings(h.split('/')[1] || 'general');
      return;
    }
    if (window.Pages.settingsOpen()) window.Pages.closeSettings(true);
    lastAppHash = h;

    const name = h.replace(/^#\//, '').split('/')[0];
    const isCode = name === 'code';
    window.Pages.setWorkspace(isCode ? 'code' : 'home');
    segSelect('#seg-workspace', isCode ? 'code' : 'home');

    if (h.startsWith('#/chat/')) {
      const id = h.slice('#/chat/'.length);
      if (state.chats.some((c) => c.id === id)) { markNav(null); openChat(id); return; }
      go('#/new');
      return;
    }
    if (PAGE_ROUTES.includes(name)) {
      markNav(name);
      window.Pages.render(name, $('#view-page'));
      setView('page');
      $('#pane-scroll').scrollTop = 0;
      document.title = window.Pages.title(name);
      return;
    }
    markNav(null);
    newChat();
  }

  /* aria-current on the sidebar row that owns the current route */
  const NAV_FOR = { chats: 'recents', projects: 'projects', artifacts: 'artifacts',
                    scheduled: 'scheduled' };
  function markNav(name) {
    $$('.row[data-nav]').forEach((r) => r.removeAttribute('aria-current'));
    $('#row-labs').removeAttribute('aria-current');
    if (name === 'design') { $('#row-labs').setAttribute('aria-current', 'page'); return; }
    const key = NAV_FOR[name];
    if (!key) return;
    const row = document.querySelector(`nav:not([hidden]) .row[data-nav="${key}"]`);
    if (row) row.setAttribute('aria-current', 'page');
    $('#nav-new').removeAttribute('aria-current');
  }

  function segSelect(sel, value) {
    const seg = $(sel);
    if (seg && seg.__select) seg.__select(value, true);
  }

  const activeChat = () => state.chats.find((c) => c.id === state.activeId);

  function newChat() {
    if (state.streaming) state.abort && state.abort.abort();
    state.activeId = null;
    state.messages = [];
    feed.innerHTML = '<p class="sr-only">Use the up and down arrow keys to move between messages.</p>';
    $('#title-text').textContent = 'New chat';
    clearEditor();
    setView('home');
    $$('.recent-row').forEach((r) => r.removeAttribute('aria-current'));
    focusEnd();
  }

  function openChat(id) {
    const c = state.chats.find((x) => x.id === id);
    if (!c) return;
    state.activeId = id;
    state.messages = [];
    feed.innerHTML = '<p class="sr-only">Use the up and down arrow keys to move between messages.</p>';
    $('#title-text').textContent = c.title;
    setView('chat');
    renderRecents();
    // stored transcripts are out of scope for the harness — start the thread empty
    const hint = document.createElement('div');
    hint.className = 'dialog-empty';
    hint.textContent = 'This thread has no stored transcript in the harness. Send a message to continue it.';
    feed.appendChild(hint);
  }

  /* ========================================================================
     SIDEBAR
     ===================================================================== */
  function renderRecents() {
    const host = $('#recents');
    host.innerHTML = '';
    state.chats.forEach((c) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'row recent-row';
      if (c.id === state.activeId) row.setAttribute('aria-current', 'page');
      row.innerHTML = `<span class="row-icon">${ic(c.starred ? 'pin' : 'chats')}</span>` +
        `<span class="row-label">${escapeHTML(c.title)}</span>`;
      const more = document.createElement('span');
      more.className = 'btn icon-only more';
      more.setAttribute('role', 'button');
      more.tabIndex = 0;
      more.setAttribute('aria-label', 'Chat options');
      more.setAttribute('aria-haspopup', 'menu');
      more.setAttribute('aria-expanded', 'false');
      more.innerHTML = `<span class="fill"></span><span class="label">${ic('dots-v', { size: 14 })}</span>`;
      more.addEventListener('click', (e) => { e.stopPropagation(); openChatMenu(more, c); });
      row.appendChild(more);
      row.addEventListener('click', () => go('#/chat/' + c.id));
      host.appendChild(row);
    });
  }

  function wireSidebar() {
    const toggle = () => {
      const collapsed = document.body.dataset.sidebar === 'collapsed';
      document.body.dataset.sidebar = collapsed ? 'expanded' : 'collapsed';
    };
    $('#btn-sidebar-toggle').addEventListener('click', toggle);
    $('#btn-sidebar-open').addEventListener('click', toggle);
    $('#btn-search').addEventListener('click', openSearch);
    $('#nav-new').addEventListener('click', () => go('#/new'));
    $('#btn-profile').addEventListener('click', (e) => openProfile(e.currentTarget));

    const NAV_HASH = {
      new: '#/new', recents: '#/chats', projects: '#/projects', artifacts: '#/artifacts',
      scheduled: '#/scheduled', customize: '#settings/general',
    };
    $$('.row[data-nav]').forEach((r) => r.addEventListener('click', () => {
      const key = r.dataset.nav;
      if (key === 'more') { openCodeMore(r); return; }
      go(NAV_HASH[key] || '#/new');
    }));
    $('#row-labs').addEventListener('click', () => go('#/design'));
    $('#slack-install').addEventListener('click', (e) => {
      e.stopPropagation();
      toast('Slack install is not part of this harness');
    });

    $$('.recents-head .head-btn').forEach((b) =>
      b.addEventListener('click', () => window.Menus.open({
        anchor: b, trigger: b, side: 'bottom', align: 'end', width: 220,
        items: [
          { type: 'header', label: 'Show' },
          { icon: 'chats', label: 'All', checked: true, onSelect: () => go('#/chats') },
          { icon: 'pin', label: 'Starred', onSelect: () => go('#/chats') },
          { icon: 'scheduled', label: 'Tasks', onSelect: () => go('#/chats') },
          { type: 'separator' },
          { icon: 'open-new', label: 'See all chats and tasks', onSelect: () => go('#/chats') },
        ],
      })));
  }

  /* the Code workspace's "More" row */
  function openCodeMore(anchor) {
    window.Menus.open({
      anchor, trigger: anchor, side: 'bottom', align: 'start', width: 230,
      items: [
        { icon: 'chats', label: 'Chats and tasks', onSelect: () => go('#/chats') },
        { icon: 'projects', label: 'Projects', onSelect: () => go('#/projects') },
        { icon: 'scheduled', label: 'Scheduled', onSelect: () => go('#/scheduled') },
        { type: 'separator' },
        { icon: 'settings', label: 'Settings', onSelect: () => go('#settings/code') },
      ],
    });
  }

  function wireHeader() {
    $('#btn-title').addEventListener('click', renameActive);
    $('#btn-title-menu').addEventListener('click', (e) => openChatMenu(e.currentTarget, activeChat()));
    $('#btn-share').addEventListener('click', () => toast('Share link copied (harness stub)'));
  }

  function renameActive() {
    const c = activeChat(); if (!c) return;
    const btn = $('#btn-title'), label = $('#title-text');
    const input = document.createElement('input');
    input.value = c.title;
    input.style.cssText = 'background:none;border:0;outline:none;font:inherit;font-weight:600;' +
                          'color:inherit;width:24ch;max-width:40vw';
    label.replaceWith(input);
    input.focus(); input.select();
    const done = (commit) => {
      const t = commit && input.value.trim() ? input.value.trim() : c.title;
      c.title = t;
      const span = document.createElement('span');
      span.className = 't'; span.id = 'title-text'; span.textContent = t;
      input.replaceWith(span);
      renderRecents();
      document.title = t;
      btn.blur();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); done(true); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
    });
    input.addEventListener('blur', () => done(true));
  }

  /* ========================================================================
     HOME EXTRAS
     ===================================================================== */
  function wireHome() {
    $$('#quick-pills .pill-quick, .idea-row').forEach((b) =>
      b.addEventListener('click', () => { setEditorText(b.dataset.prompt); }));
  }

  function wireSeg(seg) {
    const items = $$('.seg-item', seg);
    const sync = () => {
      const a = items.find((i) => i.getAttribute('aria-checked') === 'true') || items[0];
      const thumb = $('.seg-thumb', seg);
      thumb.style.width = a.offsetWidth + 'px';
      thumb.style.transform = `translateX(${a.offsetLeft}px)`;
    };
    /* `silent` marks the thumb without firing the route — used by the router
       itself when a hash change is what selected the segment */
    seg.__select = (value, silent) => {
      const item = items.find((i) => i.dataset.value === value);
      if (!item) return;
      items.forEach((i) => { i.setAttribute('aria-checked', 'false'); i.tabIndex = -1; });
      item.setAttribute('aria-checked', 'true'); item.tabIndex = 0;
      sync();
      if (silent) return;
      if (seg.id === 'seg-surface') setSurface(value);
      if (seg.id === 'seg-workspace') go(value === 'code' ? '#/code' : '#/new');
    };
    items.forEach((item) => {
      item.addEventListener('click', () => seg.__select(item.dataset.value));
      item.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const i = items.indexOf(item);
          items[(i + (e.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length].click();
          items[(i + (e.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length].focus();
        }
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); item.click(); }
      });
    });
    requestAnimationFrame(sync);
    addEventListener('resize', sync);
  }

  function setSurface(v) {
    state.surface = v;
    const cowork = v === 'cowork';
    $('#cowork-row').hidden = !cowork;
    $('#cowork-ideas').hidden = !cowork;
    $('#quick-pills').hidden = cowork;
    $('#beta-chip').hidden = !cowork;
    syncEmpty();
  }

  /* ========================================================================
     SCROLL
     ===================================================================== */
  function wireScroll() {
    const btn = $('#scroll-btn');
    paneScroll.addEventListener('scroll', () => {
      const gap = paneScroll.scrollHeight - paneScroll.scrollTop - paneScroll.clientHeight;
      state.pinned = gap < 80;
      btn.dataset.show = String(!state.pinned && state.view === 'chat');
      btn.dataset.streaming = String(state.streaming);
    });
    btn.addEventListener('click', () => { state.pinned = true; scrollBottom(); });
  }

  function scrollBottom(instant) {
    paneScroll.scrollTo({ top: paneScroll.scrollHeight, behavior: instant ? 'auto' : 'smooth' });
  }
  const grow = () => { if (state.pinned) paneScroll.scrollTop = paneScroll.scrollHeight; };

  /* ========================================================================
     MESSAGES
     ===================================================================== */
  const escapeHTML = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function submit() {
    const text = editorText();
    if (!text || state.streaming) return;
    clearEditor();

    if (!state.activeId) {
      const c = { id: 'n' + Date.now(), title: 'New chat', when: 'Now' };
      state.chats.unshift(c);
      state.activeId = c.id;
      renderRecents();
      silentHash('#/chat/' + c.id);   /* URL follows, but no re-route */
    }
    setView('chat');
    appendUser(text);
    respond(text);
  }

  function appendUser(text) {
    const wrap = document.createElement('div');
    wrap.className = 'msg-user anim-um-enter';
    wrap.setAttribute('role', 'article');
    wrap.setAttribute('aria-label', 'Your message');

    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    bubble.setAttribute('data-testid', 'user-message');
    text.split('\n\n').forEach((para) => {
      const p = document.createElement('p');
      p.textContent = para;
      bubble.appendChild(p);
    });
    wrap.appendChild(bubble);

    const rail = document.createElement('div');
    rail.className = 'action-rail';
    rail.style.justifyContent = 'flex-end';
    rail.append(
      railBtn('copy', 'Copy', () => copyText(text)),
      railBtn('edit', 'Edit message', () => { setEditorText(text); })
    );
    wrap.appendChild(rail);
    window.Menus.attachTooltips(rail);

    feed.appendChild(wrap);
    state.messages.push({ role: 'user', text, node: wrap });
    state.pinned = true;
    grow();
  }

  function railBtn(icon, label, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn icon-only' + (icon === 'copy' ? ' copy' : '');
    b.setAttribute('aria-label', label);
    b.dataset.tip = label;
    b.innerHTML = icon === 'copy'
      ? `<span class="fill"></span><span class="label"><span class="ic-copy">${ic('copy')}</span>` +
        `<span class="ic-check">${ic('check')}</span></span>`
      : `<span class="fill"></span><span class="label">${ic(icon)}</span>`;
    b.addEventListener('click', (e) => onClick(b, e));
    return b;
  }

  function copyText(text, btn) {
    navigator.clipboard.writeText(text).catch(() => {});
    if (btn) { btn.classList.add('copied'); setTimeout(() => btn.classList.remove('copied'), 1600); }
  }

  /* ---- response lifecycle (spec §12) ------------------------------------ */
  async function respond(prompt, replaceNode) {
    const script = window.Data.pick(prompt);
    state.streaming = true;
    state.abort = new AbortController();
    const signal = state.abort.signal;
    syncEmpty();
    $('#live-status').textContent = 'Claude is responding';

    const wrap = document.createElement('div');
    wrap.className = 'msg-assistant';
    wrap.dataset.streaming = 'true';
    wrap.setAttribute('role', 'article');
    wrap.setAttribute('aria-label', 'Claude response');
    wrap.innerHTML =
      `<div class="starburst"><span class="mark">${ic('starburst')}</span></div>` +
      `<div class="response"><div class="tools"></div>` +
      `<div class="markdown progressive-markdown" data-testid="assistant-message"></div></div>`;

    if (replaceNode) replaceNode.replaceWith(wrap); else feed.appendChild(wrap);
    const tools = $('.tools', wrap);
    const body  = $('.markdown', wrap);
    grow();

    try {
      /* 1 — musing: shimmer label, rotated while "thinking" */
      const musing = pillBlock('', true, 'starburst');
      tools.appendChild(musing.el);
      for (const label of script.musing) {
        musing.setLabel(label);
        grow();
        await window.Stream.sleep(650, signal);
      }

      /* 2 — tool pills */
      for (const t of script.tools) {
        if (t.searches) { await runSearch(t, tools, signal); continue; }
        const pill = pillBlock(t.running, true);
        tools.appendChild(pill.el);
        grow();
        await window.Stream.sleep(900, signal);
        if (t.query) pill.addDetail(`Query: ${t.query}`);
        (t.results || []).forEach((r) =>
          pill.addSource(r.title, r.domain));
        pill.settle(t.done);
        grow();
        await window.Stream.sleep(350, signal);
      }

      /* the thinking pill settles into a one-line summary rather than vanishing */
      if (script.thought) musing.settle(script.thought); else musing.el.remove();

      /* 3 — progressive markdown */
      const blocks = window.MD.parse(script.md);
      for (const b of blocks) {
        await window.Stream.streamBlock(b, body, { signal, onGrow: grow });
      }

      /* 4 — completion swap: progressive-markdown → standard-markdown */
      window.Stream.settle(body, script.md);
      body.classList.remove('progressive-markdown');
      body.classList.add('standard-markdown');
      finish(wrap, prompt, script.md);
    } catch (err) {
      if (err && err.name !== 'AbortError') throw err;
      finish(wrap, prompt, body.innerText, true);
    }
  }

  /* a search tool: queries land one by one, then the run collapses into a pill */
  async function runSearch(t, tools, signal) {
    const ws = webSearchBlock();
    tools.appendChild(ws.el);
    grow();
    for (const s of t.searches) {
      ws.setStatus(s.status || 'Searching the web');
      await window.Stream.sleep(950, signal);
      ws.addQuery(s.query, s.results);
      grow();
    }
    ws.setStatus('Reading sources');
    await window.Stream.sleep(700, signal);
    ws.done();
    const pill = pillBlock(t.done, false, 'globe');
    ws.el.replaceWith(pill.el);
    pill.mount(ws.el);
    grow();
    await window.Stream.sleep(350, signal);
  }

  function finish(wrap, prompt, md, stopped) {
    state.streaming = false;
    state.abort = null;
    wrap.dataset.streaming = 'false';
    syncEmpty();
    $('#live-status').textContent = stopped ? 'Response stopped' : 'Response complete';
    $('#scroll-btn').dataset.streaming = 'false';

    const rail = document.createElement('div');
    rail.className = 'action-rail';
    rail.append(
      railBtn('copy', 'Copy', (b) => copyText(md, b)),
      railBtn('read-aloud', 'Read aloud', () => toast('Read aloud is not wired up')),
      railBtn('thumb-up', 'Good response', (b) => vote(b, rail)),
      railBtn('thumb-down', 'Bad response', (b) => vote(b, rail)),
      railBtn('retry', 'Retry', () => respond(prompt, wrap))
    );
    wrap.appendChild(rail);
    window.Menus.attachTooltips(rail);

    /* title lands after the first turn, as in the real app */
    const c = activeChat();
    if (c && c.title === 'New chat') {
      c.title = titleFrom(prompt);
      $('#title-text').textContent = c.title;
      document.title = c.title;
      renderRecents();
    }

    state.responses++;
    if (state.responses >= 2 && !state.usageDismissed) showUsage();
    grow();
  }

  function titleFrom(prompt) {
    const t = prompt.replace(/\s+/g, ' ').trim();
    if (t.length <= 46) return t;
    return t.slice(0, 46).replace(/\s\S*$/, '') + '…';
  }

  function vote(btn, rail) {
    const on = btn.getAttribute('aria-pressed') === 'true';
    $$('.btn', rail).forEach((b) => b.removeAttribute('aria-pressed'));
    if (!on) btn.setAttribute('aria-pressed', 'true');
  }

  /* collapsible tool / thinking pill */
  function pillBlock(label, running, icon) {
    const el = document.createElement('div');
    el.className = 'pill-block';
    el.dataset.open = 'false';
    el.innerHTML =
      `<div class="pill-head"><button class="pill-btn" type="button" aria-expanded="false">` +
      (icon ? `<span class="pill-icon" data-icon="${icon}">${ic(icon, { size: 16 })}</span>` : '') +
      `<span class="pill-label"></span><span class="pill-caret">${ic('chevron-down', { size: 14 })}</span>` +
      `</button></div><div class="pill-body"><div><div class="pill-detail"></div></div></div>`;
    const btn = $('.pill-btn', el);
    const lab = $('.pill-label', el);
    const detail = $('.pill-detail', el);
    let hasBody = false;

    const setLabel = (text, shimmer) => {
      lab.className = 'pill-label' + (shimmer === false ? '' : (running ? ' shimmer-text' : ''));
      lab.textContent = text;
    };
    setLabel(label);

    btn.addEventListener('click', () => {
      if (!hasBody) return;
      const open = el.dataset.open === 'true';
      el.dataset.open = String(!open);
      btn.setAttribute('aria-expanded', String(!open));
    });

    return {
      el, setLabel,
      addDetail(text) {
        hasBody = true;
        const d = document.createElement('div');
        d.textContent = text;
        detail.appendChild(d);
      },
      addSource(title, domain) {
        hasBody = true;
        const d = document.createElement('div');
        d.className = 'src';
        d.innerHTML = `${ic('globe', { size: 14 })}<span>${escapeHTML(title)}</span>` +
                      (domain ? `<span style="color:hsl(var(--text-500))">${escapeHTML(domain)}</span>` : '');
        detail.appendChild(d);
      },
      /* park an arbitrary node (a web-search block) in the collapsible body */
      mount(node) {
        hasBody = true;
        el.dataset.hasBody = 'true';
        detail.parentNode.insertBefore(node, detail);
      },
      settle(done) {
        running = false;
        setLabel(done, false);
        if (hasBody) el.dataset.hasBody = 'true';
      },
    };
  }

  /* ---- web search block (spec §20) --------------------------------------
     Each completed query is a header row (globe + query + "N results") with a
     result card hung off the gutter rule; the trailing row is the search still
     running. When the tool settles the whole block collapses under one pill. */
  function webSearchBlock() {
    const el = document.createElement('div');
    el.className = 'websearch';
    const status = document.createElement('div');
    status.className = 'ws-q ws-status';
    status.innerHTML = `<span class="ws-icon">${ic('globe', { size: 16 })}</span>` +
                       `<span class="ws-text shimmer-text">Searching the web</span>`;
    el.appendChild(status);

    return {
      el,
      setStatus(text) { $('.ws-text', status).textContent = text; },
      addQuery(query, results) {
        const q = document.createElement('div');
        q.className = 'ws-q';
        q.innerHTML = `<span class="ws-icon">${ic('globe', { size: 16 })}</span>` +
                      `<span class="ws-text">${escapeHTML(query)}</span>` +
                      `<span class="ws-count">${results.length} results</span>`;
        const body = document.createElement('div');
        body.className = 'ws-body';
        const card = document.createElement('div');
        card.className = 'ws-card';
        results.forEach((r, i) => {
          const a = document.createElement('a');
          a.className = 'ws-row anim-reveal-in';
          a.style.animationDelay = i * 40 + 'ms';
          if (r.domain) { a.href = 'https://' + r.domain; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
          a.innerHTML = favicon(r) +
            `<span class="ws-title">${escapeHTML(r.title)}</span>` +
            `<span class="ws-domain">${escapeHTML(r.domain || '')}</span>`;
          card.appendChild(a);
        });
        body.appendChild(card);
        el.insertBefore(q, status);
        el.insertBefore(body, status);
      },
      done() { status.remove(); },
    };
  }

  /* no favicon is ever fetched: a hue derived from the domain stands in */
  function favicon(r) {
    if (!r.domain || r.icon === 'globe') {
      return `<span class="ws-fav globe">${ic('globe', { size: 16 })}</span>`;
    }
    const host = r.domain.replace(/^www\./, '');
    let h = 0;
    for (let i = 0; i < host.length; i++) h = (h * 31 + host.charCodeAt(i)) % 360;
    return `<span class="ws-fav${h % 2 ? ' round' : ''}" style="background:hsl(${h} 58% 45%)">` +
           `${escapeHTML(host[0].toUpperCase())}</span>`;
  }

  function showUsage() {
    const band = $('#usage-band');
    band.hidden = false;
    $('#usage-dismiss').onclick = () => { band.hidden = true; state.usageDismissed = true; };
  }

  /* ========================================================================
     MENUS (spec §10)
     ===================================================================== */
  const reopen = (fn, anchor) => { window.Menus.closeAll(); fn(anchor); return true; };

  function openAttach(anchor) {
    window.Menus.open({
      anchor, trigger: anchor, side: 'top', align: 'start', width: 276,
      items: [
        { icon: 'paperclip', label: 'Add files or photos', shortcut: '⌘U',
          onSelect: () => $('#file-upload').click() },
        { icon: 'camera', label: 'Take a screenshot',
          onSelect: () => toast('Screenshot capture is not wired up') },
        { icon: 'project-tag', label: 'Add to project', submenu: projectItems, submenuWidth: 220 },
        { type: 'separator' },
        { icon: 'skills', label: 'Skills', submenu: skillItems, submenuWidth: 220 },
        { icon: 'connector', label: 'Add connector', submenu: connectorItems, submenuWidth: 260 },
        { icon: 'plugin', label: 'Add plugins…',
          onSelect: () => toast('Plugin directory is a stub') },
        { type: 'separator' },
        { icon: 'research', label: 'Research',
          onSelect: () => toast('Research mode is not wired up') },
        { icon: 'globe', label: 'Web search', checked: state.webSearch,
          onSelect: () => { state.webSearch = !state.webSearch; return reopen(openAttach, anchor); } },
      ],
    });
  }

  const connectorItems = () => window.Data.connectors.map((c) => ({
    icon: c.icon, label: c.label, desc: c.desc,
    onSelect: () => toast(`${c.label} connector is a stub in this harness`),
  })).concat([
    { type: 'separator' },
    { icon: 'open-new', label: 'Browse connectors', onSelect: () => go('#settings/connectors') },
  ]);

  const skillItems = () => window.Data.skills.map((s) => ({
    icon: 'skills', label: s.label, checked: state.skill === s.label,
    onSelect: () => {
      state.skill = state.skill === s.label ? null : s.label;
      if (state.skill) addChip(s.label, 'skills');
    },
  })).concat([
    { type: 'separator' },
    { icon: 'project-tag', label: 'Manage skills', onSelect: () => go('#settings/skills') },
    { icon: 'plus', label: 'Browse skills', onSelect: () => go('#settings/skills') },
  ]);

  const projectItems = () => [
    { icon: 'projects', label: 'UI research', onSelect: () => addChip('UI research', 'project-tag') },
    { icon: 'projects', label: 'Weeknight cooking', onSelect: () => addChip('Weeknight cooking', 'project-tag') },
    { type: 'separator' },
    { icon: 'plus', label: 'New project', onSelect: () => go('#/projects') },
  ];

  function openModel(anchor) {
    const items = window.Data.models.map((m) => ({
      label: m.name, desc: m.desc, checked: m.id === state.model.id,
      onSelect: () => { state.model = m; syncModel(); },
    }));
    window.Menus.open({
      anchor, trigger: anchor, side: 'top', align: 'end', width: 328,
      items: [
        ...items,
        { type: 'separator' },
        { label: 'Effort', right: state.effort, submenu: effortItems, submenuWidth: 220 },
        { type: 'separator' },
        { label: 'More models', submenu: moreModelItems, submenuWidth: 240 },
      ],
    });
  }

  const effortItems = () => ['High', 'Medium', 'Low'].map((e) => ({
    label: e, checked: state.effort === e,
    desc: e === 'High' ? 'Thinks longer, best quality'
        : e === 'Medium' ? 'Balanced' : 'Fastest, shortest thinking',
    onSelect: () => { state.effort = e; syncModel(); },
  }));

  const moreModelItems = () => window.Data.moreModels.map((m) => ({
    label: m.name, checked: state.model.id === m.id,
    onSelect: () => { state.model = m; syncModel(); },
  }));

  function syncModel() {
    $('#model-name').textContent = state.model.name;
    $('#model-effort').textContent = state.effort;
    $('#btn-model').setAttribute('aria-label', `Model: ${state.model.name} ${state.effort}`);
  }

  function openComposerSettings(anchor) {
    const toggle = (key, label, icon, desc) => ({
      icon, label, desc, checked: state[key],
      onSelect: () => { state[key] = !state[key]; return reopen(openComposerSettings, anchor); },
    });
    window.Menus.open({
      anchor, trigger: anchor, side: 'top', align: 'end', width: 280,
      items: [
        { type: 'header', label: 'Chat settings' },
        toggle('webSearch', 'Web search', 'globe', 'Let Claude look things up'),
        toggle('extendedThinking', 'Extended thinking', 'sparkle', 'Show the reasoning pill'),
        toggle('artifacts', 'Artifacts', 'artifacts', 'Render code and docs in a panel'),
        { type: 'separator' },
        { icon: 'connector', label: 'Manage connectors', onSelect: () => go('#settings/connectors') },
        { icon: 'settings', label: 'All settings', shortcut: '⇧ ⌘ ,', onSelect: () => go('#settings/general') },
      ],
    });
  }

  function openChatMenu(anchor, chat) {
    if (!chat) return;
    window.Menus.open({
      anchor, trigger: anchor, side: 'bottom', align: 'end', width: 220,
      items: [
        { icon: 'rename', label: 'Rename', onSelect: () => { if (chat.id === state.activeId) renameActive(); } },
        { icon: 'pin', label: chat.starred ? 'Unstar' : 'Star',
          onSelect: () => { chat.starred = !chat.starred; renderRecents(); } },
        { icon: 'share', label: 'Share', onSelect: () => toast('Share link copied (harness stub)') },
        { icon: 'download', label: 'Export', submenu: [
          { label: 'Markdown', onSelect: () => toast('Export is a stub') },
          { label: 'JSON', onSelect: () => toast('Export is a stub') },
          { label: 'PDF', onSelect: () => toast('Export is a stub') },
        ], submenuWidth: 180 },
        { type: 'separator' },
        { icon: 'trash', label: 'Delete', danger: true, onSelect: () => {
          state.chats = state.chats.filter((c) => c.id !== chat.id);
          if (state.activeId === chat.id) newChat(); else renderRecents();
        } },
      ],
    });
  }

  function openProfile(anchor) {
    window.Menus.open({
      anchor, trigger: anchor, side: 'top', align: 'start', width: 264,
      items: [
        { type: 'header', label: 'tools@patsquire.com' },
        { icon: 'settings', label: 'Settings', shortcut: '⇧⌘ ,', onSelect: () => go('#settings/general') },
        { icon: 'globe', label: 'Language', submenu: [
          { label: 'English', checked: true }, { label: 'Español' }, { label: 'Français' },
        ], submenuWidth: 180 },
        { icon: 'help', label: 'Get help', onSelect: () => toast('Help centre is a stub') },
        { type: 'separator' },
        { icon: 'upgrade', label: 'Upgrade plan', onSelect: () => toast('Billing is out of scope') },
        { icon: 'download', label: 'Get apps and extensions', onSelect: () => toast('Downloads are out of scope') },
        { icon: 'gift', label: 'Gift Claude', onSelect: () => toast('Gifting is a stub') },
        { icon: 'info', label: 'Learn more', submenu: [
          { label: 'Release notes' }, { label: 'Usage limits' }, { label: 'Privacy' },
        ], submenuWidth: 200 },
        { type: 'separator' },
        /* harness-only: the live menu puts appearance inside Settings */
        { icon: 'customize', label: 'Appearance', submenu: appearanceItems, submenuWidth: 200 },
        { icon: 'logout', label: 'Log out', onSelect: () => toast('Auth is out of scope') },
      ],
    });
  }

  const appearanceItems = () => ['dark', 'light', 'system'].map((m) => ({
    label: m[0].toUpperCase() + m.slice(1),
    checked: (localStorage.getItem('mode') || 'dark') === m,
    onSelect: () => setMode(m),
  }));

  function setMode(m) {
    localStorage.setItem('mode', m);
    const resolved = m === 'system'
      ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : m;
    document.documentElement.dataset.mode = resolved;
  }

  /* ========================================================================
     SEARCH DIALOG (⌘K)
     ===================================================================== */
  function openSearch() {
    window.Menus.closeAll();
    const back = document.createElement('div');
    back.className = 'dialog-backdrop';
    back.innerHTML =
      `<div class="dialog" role="dialog" aria-modal="true" aria-label="Search chats">` +
      `<div class="dialog-search">${ic('search', { size: 20 })}` +
      `<input type="text" placeholder="Search chats, projects and commands" aria-label="Search">` +
      `<kbd>esc</kbd></div><div class="dialog-list"></div></div>`;
    document.body.appendChild(back);

    const input = $('input', back);
    const list  = $('.dialog-list', back);
    const commands = [
      { icon: 'new-chat', label: 'Start a new chat', run: newChat },
      { icon: 'sidebar',  label: 'Toggle the sidebar', run: () => $('#btn-sidebar-toggle').click() },
      { icon: 'customize', label: 'Switch appearance', run: () => setMode(document.documentElement.dataset.mode === 'dark' ? 'light' : 'dark') },
    ];
    let idx = 0, rows = [];

    const render = () => {
      const q = input.value.trim().toLowerCase();
      const chats = state.chats.filter((c) => c.title.toLowerCase().includes(q))
        .map((c) => ({ icon: 'chats', label: c.title, meta: c.when, run: () => go('#/chat/' + c.id) }));
      const cmds = commands.filter((c) => c.label.toLowerCase().includes(q));
      const all = q ? [...cmds, ...chats] : [...commands, ...chats];
      list.innerHTML = '';
      rows = all.map((item, i) => {
        const r = document.createElement('div');
        r.className = 'dialog-row';
        r.setAttribute('role', 'option');
        r.innerHTML = `${ic(item.icon)}<span class="grow">${escapeHTML(item.label)}</span>` +
                      (item.meta ? `<span class="meta">${escapeHTML(item.meta)}</span>` : '');
        r.addEventListener('click', () => { close(); item.run(); });
        r.addEventListener('mousemove', () => highlight(i));
        list.appendChild(r);
        return { el: r, item };
      });
      if (!rows.length) list.innerHTML = '<div class="dialog-empty">No matches</div>';
      idx = 0; highlight(0);
    };
    const highlight = (i) => {
      rows.forEach((r) => r.el.removeAttribute('data-highlighted'));
      if (rows[i]) { rows[i].el.dataset.highlighted = 'true'; rows[i].el.scrollIntoView({ block: 'nearest' }); idx = i; }
    };
    const close = () => { back.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); highlight((idx + 1) % rows.length); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); highlight((idx - 1 + rows.length) % rows.length); }
      else if (e.key === 'Enter' && rows[idx]) { e.preventDefault(); const it = rows[idx].item; close(); it.run(); }
    };

    input.addEventListener('input', render);
    document.addEventListener('keydown', onKey, true);
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
    render();
    input.focus();
  }

  /* ========================================================================
     KEYBOARD MAP (spec §14)
     ===================================================================== */
  function wireKeys() {
    document.addEventListener('keydown', (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'b' && !e.shiftKey && !isEditing(e.target)) {
        e.preventDefault(); $('#btn-sidebar-toggle').click();
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault(); go('#/new');
      } else if (mod && e.shiftKey && e.key === ',') {
        e.preventDefault(); go('#settings/general');
      } else if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault(); openSearch();
      } else if (mod && e.key.toLowerCase() === 'u') {
        e.preventDefault(); $('#file-upload').click();
      } else if (e.key === 'Escape' && state.streaming && !window.Menus.depth) {
        e.preventDefault(); state.abort && state.abort.abort();
      } else if (!mod && !e.altKey && e.key.length === 1 && !isEditing(e.target) && state.view !== 'home') {
        focusEnd();
      }
    });
  }
  const isEditing = (t) => t && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA');

  /* ========================================================================
     TOAST
     ===================================================================== */
  let toastEl = null, toastTimer = null;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.dataset.show = 'true';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.dataset.show = 'false'; }, 2400);
  }

  setMode(localStorage.getItem('mode') || 'dark');
  boot();
  syncModel();
})();
