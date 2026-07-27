/* ============================================================================
   menus.js — CDS/Base-UI popup engine (spec §10).
   Anchored positioning with data-side, nested submenus opened by ArrowRight or
   hover-with-delay, an Esc stack that closes one layer at a time, and the
   [aria-haspopup][aria-expanded=true] trigger lighting from spec §8.
   ========================================================================= */
(function (global) {
  const icon = () => global.Icons.icon;
  const layer = () => document.getElementById('portal-layer');

  const stack = [];              // open popups, innermost last
  const HOVER_DELAY = 120;

  function closeTop() {
    const top = stack.pop();
    if (!top) return false;
    if (top.trigger) {
      top.trigger.setAttribute('aria-expanded', 'false');
      /* a submenu trigger keeps the hover fill while its child is open */
      if (top.trigger.classList.contains('menu-item')) delete top.trigger.dataset.highlighted;
    }
    top.el.remove();
    if (top.backdrop) top.backdrop.remove();
    if (top.onClose) top.onClose();
    return true;
  }
  function closeAll() { while (stack.length) closeTop(); }
  function closeFrom(depth) { while (stack.length > depth) closeTop(); }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && stack.length) { e.preventDefault(); e.stopPropagation(); closeTop(); }
  }, true);

  /* ---- item rendering ---------------------------------------------------- */
  function renderItem(item, depth) {
    if (item.type === 'separator') {
      const d = document.createElement('div');
      d.className = 'menu-sep'; d.setAttribute('role', 'separator');
      return d;
    }
    if (item.type === 'header') {
      const d = document.createElement('div');
      d.className = 'menu-header'; d.setAttribute('role', 'presentation');
      d.textContent = item.label;
      return d;
    }
    if (item.type === 'note') {
      const d = document.createElement('div');
      d.className = 'menu-note'; d.textContent = item.label;
      return d;
    }

    const el = document.createElement(item.href ? 'a' : 'div');
    el.className = 'menu-item' + (item.danger ? ' danger' : '');
    el.setAttribute('role', item.submenu ? 'menuitem' : 'menuitem');
    el.tabIndex = -1;
    if (item.href) el.href = item.href;
    if (item.disabled) el.dataset.disabled = 'true';

    if (item.icon !== undefined) {
      const s = document.createElement('span');
      s.className = 'mi-icon';
      s.innerHTML = item.icon ? global.Icons.icon(item.icon) : '';
      el.appendChild(s);
    }

    const lab = document.createElement('span');
    lab.className = 'mi-label';
    lab.textContent = item.label;
    if (item.desc) {
      lab.style.whiteSpace = 'normal';
      const d = document.createElement('span');
      d.className = 'mi-desc'; d.textContent = item.desc;
      lab.appendChild(d);
    }
    el.appendChild(lab);

    if (item.right || item.shortcut || item.checked) {
      const r = document.createElement('span');
      r.className = 'mi-right';
      if (item.right) r.appendChild(document.createTextNode(item.right));
      if (item.shortcut) {
        item.shortcut.split(' ').forEach((k) => {
          const kb = document.createElement('kbd'); kb.textContent = k; r.appendChild(kb);
        });
      }
      if (item.checked) {
        const c = document.createElement('span');
        c.className = 'mi-check'; c.innerHTML = global.Icons.icon('check');
        r.appendChild(c);
      }
      el.appendChild(r);
    }

    if (item.submenu) {
      const s = document.createElement('span');
      s.className = 'mi-sub'; s.innerHTML = global.Icons.icon('chevron-right');
      el.appendChild(s);
      el.setAttribute('aria-haspopup', 'menu');
      el.setAttribute('aria-expanded', 'false');

      let timer = null;
      el.addEventListener('mouseenter', () => {
        timer = setTimeout(() => openSub(el, item, depth), HOVER_DELAY);
      });
      el.addEventListener('mouseleave', () => clearTimeout(timer));
      el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openSub(el, item, depth); });
    } else {
      el.addEventListener('click', (e) => {
        if (item.disabled) return;
        if (!item.href) e.preventDefault();
        const keep = item.onSelect && item.onSelect(item, e);
        if (!keep) closeAll();
      });
    }
    return el;
  }

  function openSub(triggerEl, item, depth) {
    closeFrom(depth + 1);
    if (triggerEl.getAttribute('aria-expanded') === 'true') return;
    triggerEl.setAttribute('aria-expanded', 'true');
    triggerEl.dataset.highlighted = 'true';
    open({
      anchor: triggerEl, items: typeof item.submenu === 'function' ? item.submenu() : item.submenu,
      side: 'right', trigger: triggerEl, depth: depth + 1, width: item.submenuWidth,
    });
  }

  /* ---- positioning ------------------------------------------------------- */
  function place(el, anchor, side, align) {
    const a = anchor.getBoundingClientRect();
    const m = 6, pad = 8;
    el.style.visibility = 'hidden';
    el.style.left = '0px'; el.style.top = '0px';
    const r = el.getBoundingClientRect();
    let left, top, resolved = side;

    if (side === 'right') {
      left = a.right + m; top = a.top - 4;
      if (left + r.width > innerWidth - pad) { left = a.left - r.width - m; resolved = 'left'; }
    } else if (side === 'top') {
      left = align === 'end' ? a.right - r.width : a.left;
      top = a.top - r.height - m;
      if (top < pad) { top = a.bottom + m; resolved = 'bottom'; }
    } else {
      left = align === 'end' ? a.right - r.width : a.left;
      top = a.bottom + m;
      if (top + r.height > innerHeight - pad) { top = a.top - r.height - m; resolved = 'top'; }
    }
    left = Math.min(Math.max(pad, left), innerWidth - r.width - pad);
    top = Math.min(Math.max(pad, top), innerHeight - r.height - pad);
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    el.dataset.side = resolved;
    el.style.visibility = '';
  }

  /* ---- open -------------------------------------------------------------- */
  function open(opts) {
    const depth = opts.depth || 0;
    closeFrom(depth);

    const el = document.createElement('div');
    el.className = 'popup';
    el.setAttribute('role', 'menu');
    el.tabIndex = -1;
    if (opts.width) el.style.minWidth = opts.width + 'px';
    if (opts.maxWidth) el.style.maxWidth = opts.maxWidth + 'px';

    const scroll = document.createElement('div');
    scroll.className = 'popup-scroll';
    el.appendChild(scroll);
    opts.items.forEach((it) => scroll.appendChild(renderItem(it, depth)));

    let backdrop = null;
    if (depth === 0) {
      backdrop = document.createElement('div');
      backdrop.className = 'popup-backdrop';
      backdrop.addEventListener('mousedown', () => closeAll());
      layer().appendChild(backdrop);
    }
    layer().appendChild(el);
    place(el, opts.anchor, opts.side || 'bottom', opts.align);

    if (opts.trigger) opts.trigger.setAttribute('aria-expanded', 'true');
    stack.push({ el, backdrop, trigger: opts.trigger, onClose: opts.onClose });

    /* keyboard: ↑/↓ move, → opens submenu, ← closes one layer, ⏎ activates */
    const rows = () => [...scroll.querySelectorAll('.menu-item:not([data-disabled])')];
    let idx = -1;
    const highlight = (i) => {
      const r = rows();
      r.forEach((x) => x.removeAttribute('data-highlighted'));
      if (i >= 0 && r[i]) { r[i].dataset.highlighted = 'true'; r[i].scrollIntoView({ block: 'nearest' }); }
      idx = i;
    };
    el.addEventListener('keydown', (e) => {
      const r = rows();
      if (e.key === 'ArrowDown') { e.preventDefault(); highlight((idx + 1) % r.length); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); highlight((idx - 1 + r.length) % r.length); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); if (r[idx] && r[idx].getAttribute('aria-haspopup')) r[idx].click(); }
      else if (e.key === 'ArrowLeft') { if (depth > 0) { e.preventDefault(); closeTop(); } }
      else if (e.key === 'Enter' || e.key === ' ') { if (r[idx]) { e.preventDefault(); r[idx].click(); } }
      else if (opts.typeahead) {
        const hit = r.findIndex((x) => (x.dataset.key || '').toLowerCase() === e.key.toLowerCase());
        if (hit > -1) { e.preventDefault(); r[hit].click(); }
      }
    });
    el.focus();
    return el;
  }

  /* ---- tooltip ----------------------------------------------------------- */
  let tipEl = null, tipTimer = null;
  function attachTooltips(root) {
    (root || document).querySelectorAll('[data-tip]').forEach((el) => {
      if (el.dataset.tipBound) return;
      el.dataset.tipBound = '1';
      el.addEventListener('mouseenter', () => {
        tipTimer = setTimeout(() => {
          tipEl = document.createElement('div');
          tipEl.className = 'tooltip';
          tipEl.textContent = el.dataset.tip;
          layer().appendChild(tipEl);
          const a = el.getBoundingClientRect(), r = tipEl.getBoundingClientRect();
          let top = a.bottom + 6;
          if (top + r.height > innerHeight - 8) top = a.top - r.height - 6;
          tipEl.style.top = top + 'px';
          tipEl.style.left = Math.min(Math.max(8, a.left + a.width / 2 - r.width / 2), innerWidth - r.width - 8) + 'px';
        }, 400);
      });
      const hide = () => { clearTimeout(tipTimer); if (tipEl) { tipEl.remove(); tipEl = null; } };
      el.addEventListener('mouseleave', hide);
      el.addEventListener('mousedown', hide);
    });
  }

  addEventListener('resize', closeAll);

  global.Menus = { open, closeAll, closeTop, attachTooltips, get depth() { return stack.length } };
})(window);
