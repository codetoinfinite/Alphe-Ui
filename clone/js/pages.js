/* ============================================================================
   pages.js — the sidebar destinations (spec §19).

   Every route the sidebar can reach is built here and mounted into #view-page
   by app.js's hash router:

     #/chats      Chats and tasks     table + search + filter + select mode
     #/projects   Projects            card grid + New project dialog
     #/artifacts  Artifacts           tabs + filter + preview cards
     #/scheduled  Scheduled           empty state → task table
     #/code       Code workspace      onboarding pane (sidebar swaps too)
     #/design     Design Labs         approximated — live navigates off-site
     #settings/<pane>                 the Customize modal, 15 panes

   The api object comes from app.js so the pages can reuse its state, its
   toast, and its navigation without a second copy of either.
   ========================================================================= */
(function (global) {
  'use strict';

  const $  = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const ic = (n, o) => window.Icons.icon(n, o);
  const esc = (s) => String(s).replace(/[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  let A = null;                                    /* api handed in by app.js */
  const D = () => window.Data;

  /* page-local UI state — filters, tab selection, select mode */
  const pg = {
    chatQuery: null,          /* null = search closed, '' = open and empty */
    chatFilter: 'All',
    selectMode: false,
    selected: new Set(),
    projSort: 'Last updated',
    artTab: 'all',
    artFilter: 'All',
    taskSort: 'Next run',
    tasks: [],
  };

  /* ========================================================================
     SMALL BUILDERS
     ===================================================================== */
  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  /* header control button — h32 / r8 / px12, matching the live pages */
  function ctl(label, o) {
    o = o || {};
    const b = el('button', 'btn ctl' + (o.cls ? ' ' + o.cls : ''));
    b.type = 'button';
    const body =
      (o.icon ? ic(o.icon, { size: 16 }) : '') +
      (label ? `<span>${esc(label)}</span>` : '') +
      (o.caret ? `<span class="caret">${ic('chevron-down', { size: 14 })}</span>` : '');
    b.innerHTML = `<span class="fill"></span><span class="label">${body}</span>`;
    if (!label) { b.classList.add('icon-only'); b.setAttribute('aria-label', o.aria || ''); }
    if (o.tip) b.dataset.tip = o.tip;
    if (o.onClick) b.addEventListener('click', (e) => o.onClick(e, b));
    return b;
  }

  /* a "Filter by X ▾" / "Sort by X ▾" control backed by the popup stack */
  function pickerBtn(prefix, current, options, onPick, o) {
    o = o || {};
    const b = ctl(prefix ? `${prefix} ${current}` : current, { caret: true, cls: o.cls });
    b.setAttribute('aria-haspopup', 'menu');
    b.setAttribute('aria-expanded', 'false');
    b.addEventListener('click', () => {
      window.Menus.open({
        anchor: b, trigger: b, side: 'bottom', align: o.align || 'start', width: o.width || 200,
        items: options.map((opt) => {
          const label = typeof opt === 'string' ? opt : opt.label;
          return {
            label, desc: opt.desc, icon: opt.icon, checked: label === current,
            onSelect: () => onPick(label),
          };
        }),
      });
    });
    return b;
  }

  /* page scaffold: title row + optional subtitle + body */
  function shell(o) {
    const root = el('div', 'page');
    const col  = el('div', 'page-col');
    const head = el('div', 'page-head');
    head.appendChild(el('h1', 'page-title', esc(o.title)));
    const actions = el('div', 'page-actions');
    head.appendChild(actions);
    col.appendChild(head);
    if (o.sub) col.appendChild(el('p', 'page-sub', esc(o.sub)));
    const body = el('div', 'page-body');
    col.appendChild(body);
    root.appendChild(col);
    return { root, head, actions, body };
  }

  function toggleSwitch(checked, onChange, label) {
    const b = el('button', 'switch', '<span class="knob"></span>');
    b.type = 'button';
    b.setAttribute('role', 'switch');
    b.setAttribute('aria-checked', String(!!checked));
    if (label) b.setAttribute('aria-label', label);
    b.addEventListener('click', () => {
      const next = b.getAttribute('aria-checked') !== 'true';
      b.setAttribute('aria-checked', String(next));
      onChange(next);
    });
    return b;
  }

  function checkbox(checked) {
    const b = el('button', 'check', ic('check', { size: 12 }));
    b.type = 'button';
    b.setAttribute('role', 'checkbox');
    b.setAttribute('aria-checked', String(!!checked));
    return b;
  }

  function emptyState(o) {
    const e = el('div', 'empty');
    e.innerHTML = `<div class="art">${ic(o.icon, { size: 28 })}</div>` +
                  `<h2>${esc(o.title)}</h2>` + (o.body ? `<p>${esc(o.body)}</p>` : '');
    if (o.chips && o.chips.length) {
      const row = el('div', 'chips');
      o.chips.forEach((c) => {
        const b = el('button', 'chip-btn', (c.icon ? ic(c.icon, { size: 14 }) : '') + esc(c.label));
        b.type = 'button';
        b.addEventListener('click', () => c.onClick());
        row.appendChild(b);
      });
      e.appendChild(row);
    }
    return e;
  }

  function approxNote(text) { return el('p', 'approx', esc(text)); }

  /* modal helper — returns {back, close}; `center` vertically centres it */
  function modal(o) {
    window.Menus.closeAll();
    const back = el('div', 'dialog-backdrop' + (o.center ? ' center' : ''));
    const box  = el('div', (o.cls || 'dialog'));
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', o.label || 'Dialog');
    back.appendChild(box);
    document.body.appendChild(back);

    const close = () => {
      back.remove();
      document.removeEventListener('keydown', onKey, true);
      if (o.onClose) o.onClose();
    };
    const onKey = (e) => {
      if (e.key === 'Escape' && !window.Menus.depth) {
        e.preventDefault(); e.stopPropagation(); close();
      }
    };
    document.addEventListener('keydown', onKey, true);
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
    return { back, box, close };
  }

  /* ========================================================================
     CHATS AND TASKS  (#/chats)
     ===================================================================== */
  function renderChats(host) {
    const s = shell({ title: 'Chats and tasks' });

    const rebuild = () => { host.innerHTML = ''; renderChats(host); };

    if (pg.selectMode) {
      /* the select bar replaces the whole control row */
      const bar = el('div', 'select-bar');
      bar.appendChild(el('span', 'count',
        pg.selected.size ? `${pg.selected.size} selected` : 'Select chats'));
      bar.appendChild(ctl('Delete', {
        cls: 'outline',
        onClick: () => {
          if (!pg.selected.size) return;
          A.state.chats = A.state.chats.filter((c) => !pg.selected.has(c.id));
          if (pg.selected.has(A.state.activeId)) A.state.activeId = null;
          pg.selected.clear();
          A.renderRecents();
          rebuild();
        },
      }));
      bar.appendChild(ctl('Cancel', {
        onClick: () => { pg.selectMode = false; pg.selected.clear(); rebuild(); },
      }));
      s.actions.appendChild(bar);
    } else if (pg.chatQuery !== null) {
      const box = el('div', 'page-search',
        `${ic('search', { size: 16 })}<input type="text" placeholder="Search chats and tasks" aria-label="Search chats and tasks">`);
      const input = $('input', box);
      input.value = pg.chatQuery;
      input.addEventListener('input', () => { pg.chatQuery = input.value; paint(); });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); pg.chatQuery = null; rebuild(); }
      });
      s.actions.appendChild(box);
      s.actions.appendChild(ctl('', {
        icon: 'close', aria: 'Close search',
        onClick: () => { pg.chatQuery = null; rebuild(); },
      }));
      setTimeout(() => input.focus(), 0);
    } else {
      s.actions.appendChild(ctl('', {
        icon: 'search', aria: 'Search chats and tasks', tip: 'Search',
        onClick: () => { pg.chatQuery = ''; rebuild(); },
      }));
      s.actions.appendChild(pickerBtn('Filter by', pg.chatFilter,
        ['All', 'Chats', 'Tasks', 'Starred'],
        (v) => { pg.chatFilter = v; rebuild(); }));
      s.actions.appendChild(ctl('Select', {
        onClick: () => { pg.selectMode = true; rebuild(); },
      }));
      s.actions.appendChild(ctl('New', { cls: 'solid', onClick: () => A.go('#/new') }));
    }

    const list = el('div');
    s.body.appendChild(list);

    function rowsFor() {
      const q = (pg.chatQuery || '').trim().toLowerCase();
      return A.state.chats.filter((c) => {
        if (q && !c.title.toLowerCase().includes(q)) return false;
        if (pg.chatFilter === 'Chats')   return c.kind !== 'task';
        if (pg.chatFilter === 'Tasks')   return c.kind === 'task';
        if (pg.chatFilter === 'Starred') return !!c.starred;
        return true;
      });
    }

    function paint() {
      const data = rowsFor();
      list.innerHTML = '';
      if (!data.length) {
        list.appendChild(emptyState({
          icon: 'chats',
          title: pg.chatQuery ? 'No matching chats' : 'No chats yet',
          body: pg.chatQuery ? 'Try a different search or clear the filter.'
                             : 'Start a chat and it will show up here.',
          chips: pg.chatQuery ? null : [{ label: 'New chat', icon: 'plus', onClick: () => A.go('#/new') }],
        }));
        return;
      }
      const table = el('table', 'data-table');
      const tbody = el('tbody');
      data.forEach((c) => {
        const tr = el('tr', 'data-row');
        if (pg.selectMode) {
          const td = el('td', 'c-pick');
          const box = checkbox(pg.selected.has(c.id));
          box.addEventListener('click', (e) => {
            e.stopPropagation();
            if (pg.selected.has(c.id)) pg.selected.delete(c.id); else pg.selected.add(c.id);
            box.setAttribute('aria-checked', String(pg.selected.has(c.id)));
            const n = pg.selected.size;
            $('.select-bar .count').textContent = n ? `${n} selected` : 'Select chats';
          });
          td.appendChild(box);
          tr.appendChild(td);
        }

        const main = el('td');
        main.innerHTML =
          `<div class="c-main">${ic(c.kind === 'task' ? 'scheduled' : (c.starred ? 'pin' : 'chats'), { size: 16 })}` +
          `<span class="t">${esc(c.title)}</span>` +
          (c.kind === 'task' ? '<span class="badge">Task</span>' : '') + '</div>';
        tr.appendChild(main);

        tr.appendChild(el('td', 'c-when', esc(c.when || '')));

        const end = el('td', 'c-end');
        const more = el('button', 'btn icon-only row-more',
          `<span class="fill"></span><span class="label">${ic('dots-v', { size: 14 })}</span>`);
        more.type = 'button';
        more.setAttribute('aria-label', 'Chat options');
        more.setAttribute('aria-haspopup', 'menu');
        more.addEventListener('click', (e) => {
          e.stopPropagation();
          window.Menus.open({
            anchor: more, trigger: more, side: 'bottom', align: 'end', width: 200,
            items: [
              { icon: 'pin', label: c.starred ? 'Unstar' : 'Star',
                onSelect: () => { c.starred = !c.starred; A.renderRecents(); paint(); } },
              { icon: 'share', label: 'Share', onSelect: () => A.toast('Share link copied (harness stub)') },
              { icon: 'download', label: 'Export', onSelect: () => A.toast('Export is a stub') },
              { type: 'separator' },
              { icon: 'trash', label: 'Delete', danger: true, onSelect: () => {
                A.state.chats = A.state.chats.filter((x) => x.id !== c.id);
                if (A.state.activeId === c.id) A.state.activeId = null;
                A.renderRecents(); paint();
              } },
            ],
          });
        });
        end.appendChild(more);
        tr.appendChild(end);

        tr.addEventListener('click', () => {
          if (pg.selectMode) { $('.check', tr).click(); return; }
          A.go('#/chat/' + c.id);
        });
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      list.appendChild(table);
    }

    paint();
    host.appendChild(s.root);
    window.Menus.attachTooltips(s.root);
  }

  /* ========================================================================
     PROJECTS  (#/projects)
     ===================================================================== */
  function renderProjects(host) {
    const s = shell({ title: 'Projects' });
    const rebuild = () => { host.innerHTML = ''; renderProjects(host); };

    s.actions.appendChild(ctl('', {
      icon: 'search', aria: 'Search projects', tip: 'Search',
      onClick: () => A.toast('Project search is not wired up'),
    }));
    s.actions.appendChild(pickerBtn('Sort by', pg.projSort,
      ['Last updated', 'Name', 'Date created'],
      (v) => { pg.projSort = v; rebuild(); }));
    s.actions.appendChild(ctl('New project', { cls: 'solid', onClick: newProjectDialog }));

    const items = D().projects.slice();
    if (pg.projSort === 'Name') items.sort((a, b) => a.name.localeCompare(b.name));

    const grid = el('ul', 'card-grid');
    items.forEach((p) => {
      const li = el('li');
      const card = el('div', 'card');
      card.setAttribute('role', 'link');
      card.tabIndex = 0;
      card.innerHTML =
        `<span class="c-name">${esc(p.name)}</span>` +
        `<span class="c-desc">${esc(p.desc)}</span>` +
        `<span class="c-meta"><time>${esc(p.when)}</time><span class="dot">·</span>` +
        `<span>${p.chats} chats</span></span>`;
      card.addEventListener('click', () =>
        A.toast(`"${p.name}" project view is not part of this harness`));
      li.appendChild(card);
      grid.appendChild(li);
    });
    s.body.appendChild(grid);

    function newProjectDialog() {
      const m = modal({ label: 'New project', center: true, cls: 'dialog form-dialog' });
      m.box.innerHTML =
        '<h2>Create a project</h2>' +
        '<label>Name<input class="s-input" id="np-name" placeholder="What are you working on?"></label>' +
        '<label>Description<textarea class="s-area" id="np-desc" placeholder="What should Claude know about this project?"></textarea></label>' +
        '<div class="actions"></div>';
      const acts = $('.actions', m.box);
      acts.appendChild(ctl('Cancel', { onClick: m.close }));
      acts.appendChild(ctl('Create project', { cls: 'solid', onClick: () => {
        const name = $('#np-name', m.box).value.trim();
        if (!name) { $('#np-name', m.box).focus(); return; }
        D().projects.unshift({
          id: 'p' + D().projects.length + 1, name,
          when: 'Updated just now', chats: 0,
          desc: $('#np-desc', m.box).value.trim() || 'No description yet.',
        });
        m.close();
        rebuild();
        A.toast(`Project "${name}" created`);
      } }));
      setTimeout(() => $('#np-name', m.box).focus(), 0);
    }

    host.appendChild(s.root);
    window.Menus.attachTooltips(s.root);
  }

  /* ========================================================================
     ARTIFACTS  (#/artifacts)
     ===================================================================== */
  function renderArtifacts(host) {
    const s = shell({ title: 'Artifacts' });
    const rebuild = () => { host.innerHTML = ''; renderArtifacts(host); };

    s.actions.appendChild(pickerBtn('Filter by', pg.artFilter,
      ['All', 'Code', 'Documents'],
      (v) => { pg.artFilter = v; rebuild(); }));
    s.actions.appendChild(ctl('New artifact', { cls: 'solid',
      onClick: () => A.toast('Artifact authoring is not part of this harness') }));

    const tabs = el('div', 'tabs');
    [['all', 'All'], ['yours', 'Yours'], ['shared', 'Shared with you']].forEach(([id, label]) => {
      const t = el('button', 'tab', esc(label));
      t.type = 'button';
      t.setAttribute('role', 'tab');
      t.setAttribute('aria-selected', String(pg.artTab === id));
      t.addEventListener('click', () => { pg.artTab = id; rebuild(); });
      tabs.appendChild(t);
    });
    s.body.appendChild(tabs);

    const items = D().artifacts.filter((a) => {
      if (pg.artTab === 'yours'  && a.owner !== 'yours')  return false;
      if (pg.artTab === 'shared' && a.owner !== 'shared') return false;
      if (pg.artFilter === 'Code')      return a.kind === 'code';
      if (pg.artFilter === 'Documents') return a.kind === 'doc';
      return true;
    });

    if (!items.length) {
      s.body.appendChild(emptyState({
        icon: 'artifacts', title: 'No artifacts here',
        body: 'Artifacts Claude builds for you land on this page.',
      }));
    } else {
      const grid = el('ul', 'card-grid');
      items.forEach((a) => {
        const li = el('li');
        const card = el('div', 'card art-card');
        card.setAttribute('role', 'link');
        card.tabIndex = 0;
        card.innerHTML =
          `<div class="art-preview">${a.kind === 'code' ? '&lt;/&gt;' : ic('doc', { size: 26 })}</div>` +
          `<div class="art-text"><span class="c-name">${esc(a.title)}</span>` +
          `<span class="c-desc">${esc(a.desc)}</span>` +
          `<span class="c-meta">${a.private ? ic('lock', { size: 14 }) : ic('globe', { size: 14 })}` +
          `<span class="dot">·</span><span>${esc(a.edited)}</span>` +
          `<span class="dot">·</span>${ic('eye', { size: 14 })}<span>${a.views}</span></span></div>`;
        card.addEventListener('click', () =>
          A.toast(`"${a.title}" opens in the artifact panel on the live site`));
        li.appendChild(card);
        grid.appendChild(li);
      });
      s.body.appendChild(grid);
    }

    host.appendChild(s.root);
    window.Menus.attachTooltips(s.root);
  }

  /* ========================================================================
     SCHEDULED  (#/scheduled)
     ===================================================================== */
  function renderScheduled(host) {
    const s = shell({
      title: 'Scheduled',
      sub: 'Run tasks on a schedule or whenever you need them.',
    });
    const rebuild = () => { host.innerHTML = ''; renderScheduled(host); };

    const addTask = (preset) => {
      pg.tasks.unshift({
        id: 't' + (pg.tasks.length + 1),
        label: preset.label, schedule: preset.schedule, prompt: preset.prompt,
        next: preset.label === 'Weekly review' ? 'Monday, 9:00 AM' : 'Tomorrow, 8:00 AM',
        on: true,
      });
      rebuild();
      A.toast(`"${preset.label}" scheduled`);
    };

    s.actions.appendChild(pickerBtn('Sort by', pg.taskSort,
      ['Next run', 'Recently created', 'Name'],
      (v) => { pg.taskSort = v; rebuild(); }));

    const newBtn = ctl('New task', { cls: 'solid', caret: true });
    newBtn.setAttribute('aria-haspopup', 'menu');
    newBtn.addEventListener('click', () => {
      window.Menus.open({
        anchor: newBtn, trigger: newBtn, side: 'bottom', align: 'end', width: 260,
        items: D().taskPresets.map((p) => ({
          icon: 'scheduled', label: p.label, desc: p.schedule, onSelect: () => addTask(p),
        })).concat([
          { type: 'separator' },
          { icon: 'plus', label: 'Blank task', onSelect: () => addTask({
            label: 'Untitled task', schedule: 'Not scheduled yet', prompt: '' }) },
        ]),
      });
    });
    s.actions.appendChild(newBtn);

    if (!pg.tasks.length) {
      s.body.appendChild(emptyState({
        icon: 'stopwatch',
        title: 'Create your first scheduled task',
        body: 'Tasks run on their own and drop the result into your chats.',
        chips: D().taskPresets.map((p) => ({ label: p.label, icon: 'scheduled', onClick: () => addTask(p) })),
      }));
    } else {
      const rows = pg.tasks.slice();
      if (pg.taskSort === 'Name') rows.sort((a, b) => a.label.localeCompare(b.label));
      const table = el('table', 'data-table');
      table.innerHTML = '<thead><tr><th>Task</th><th style="width:200px">Schedule</th>' +
                        '<th class="c-when">Next run</th><th class="c-end"></th></tr></thead>';
      const tbody = el('tbody');
      rows.forEach((t) => {
        const tr = el('tr', 'data-row');
        tr.appendChild(el('td', null,
          `<div class="c-main">${ic('scheduled', { size: 16 })}<span class="t">${esc(t.label)}</span>` +
          (t.on ? '' : '<span class="badge">Paused</span>') + '</div>'));
        tr.appendChild(el('td', null, esc(t.schedule)));
        tr.appendChild(el('td', 'c-when', t.on ? esc(t.next) : '—'));

        const end = el('td', 'c-end');
        const more = el('button', 'btn icon-only row-more',
          `<span class="fill"></span><span class="label">${ic('dots-v', { size: 14 })}</span>`);
        more.type = 'button';
        more.setAttribute('aria-label', 'Task options');
        more.addEventListener('click', (e) => {
          e.stopPropagation();
          window.Menus.open({
            anchor: more, trigger: more, side: 'bottom', align: 'end', width: 200,
            items: [
              { icon: 'bolt', label: 'Run now', onSelect: () => A.toast(`Running "${t.label}"…`) },
              { icon: t.on ? 'square' : 'scheduled', label: t.on ? 'Pause' : 'Resume',
                onSelect: () => { t.on = !t.on; rebuild(); } },
              { icon: 'rename', label: 'Rename', onSelect: () => A.toast('Task rename is a stub') },
              { type: 'separator' },
              { icon: 'trash', label: 'Delete', danger: true, onSelect: () => {
                pg.tasks = pg.tasks.filter((x) => x.id !== t.id); rebuild();
              } },
            ],
          });
        });
        end.appendChild(more);
        tr.appendChild(end);

        tr.addEventListener('click', () => A.toast(`"${t.label}" detail view is a stub`));
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      s.body.appendChild(table);
    }

    host.appendChild(s.root);
    window.Menus.attachTooltips(s.root);
  }

  /* ========================================================================
     DESIGN LABS  (#/design)
     The live row is an external link — this page stands in for it and says so.
     ===================================================================== */
  function renderDesign(host) {
    const s = shell({
      title: 'Design Labs',
      sub: 'Experiments the design team is trying out.',
    });
    const grid = el('ul', 'card-grid');
    [
      { name: 'Ambient response rail', desc: 'Tool pills that collapse into the left gutter while streaming.' },
      { name: 'Density: compact', desc: 'A 28px control height and tighter feed rhythm.' },
      { name: 'Palette explorer', desc: 'Swap the accent ramp and watch every token follow.' },
      { name: 'Motion study', desc: 'Slower snap easing on the segmented control thumb.' },
    ].forEach((x) => {
      const li = el('li');
      const card = el('div', 'card');
      card.innerHTML = `<span class="c-name">${esc(x.name)}</span>` +
                       `<span class="c-desc">${esc(x.desc)}</span>` +
                       `<span class="c-meta">${ic('labs', { size: 14 })}<span>Experiment</span></span>`;
      card.addEventListener('click', () => A.toast(`"${x.name}" is a placeholder experiment`));
      li.appendChild(card);
      grid.appendChild(li);
    });
    s.body.appendChild(grid);
    s.body.appendChild(approxNote(
      'Approximated. On the live site the Design row is an external link that leaves the app, ' +
      'so there is no in-app page to mirror — this stands in for it.'));
    host.appendChild(s.root);
  }

  /* ========================================================================
     CODE WORKSPACE  (#/code)
     ===================================================================== */
  function renderCode(host) {
    const root = el('div', 'page');
    const col  = el('div', 'page-col code-onboard');
    col.innerHTML =
      '<h1>Set up and start coding</h1>' +
      '<p class="lede">Install the desktop app, or pick where you want to start.</p>';

    const card = el('div', 'install-card');
    card.innerHTML =
      '<div class="txt"><h2>Claude Code app</h2>' +
      '<p>Write code, review diffs, and merge PRs, all in one place.</p></div>' +
      '<div class="install-shot">' +
      '<div>src/hooks/useDebounced.ts</div>' +
      '<div class="del">- const [v, setV] = useState(value)</div>' +
      '<div class="add">+ const timer = useRef&lt;number&gt;()</div>' +
      '<div class="add">+ useEffect(() =&gt; clearTimeout(timer.current), [])</div>' +
      '<div>&nbsp;</div><div>2 files changed · 14 ++ · 3 --</div></div>';
    const dl = ctl('Download for macOS', { cls: 'solid', icon: 'download',
      onClick: () => A.toast('Downloads are out of scope for the harness') });
    $('.txt', card).appendChild(dl);
    col.appendChild(card);

    const chips = el('div', 'surface-chips');
    [['Terminal', 'terminal'], ['VS Code', 'code'], ['JetBrains', 'puzzle'],
     ['Mobile', 'phone'], ['Slack', 'slack']].forEach(([label, icon]) => {
      const b = el('button', 'chip-btn', ic(icon, { size: 16 }) + esc(label));
      b.type = 'button';
      b.addEventListener('click', () => A.toast(`${label} setup is a stub in this harness`));
      chips.appendChild(b);
    });
    col.appendChild(chips);

    const foot = el('div', 'code-foot',
      'Want to set up apps later? <span class="link">Continue on web →</span>');
    $('.link', foot).addEventListener('click', () => A.go('#/new'));
    col.appendChild(foot);

    root.appendChild(col);
    host.appendChild(root);
  }

  /* the Code workspace also swaps the sidebar (spec §19.7) */
  function setWorkspace(mode) {
    const code = mode === 'code';
    document.body.dataset.workspace = code ? 'code' : 'home';
    $('#nav-home').hidden = code;
    $('#nav-code').hidden = !code;
    $('.recents-head').hidden = code;
    $('#recents').hidden = code;
    $('#code-sessions').hidden = !code;
    $('#slack-banner').hidden = !code;
  }

  /* ========================================================================
     SETTINGS MODAL  (#settings/<pane>)
     ===================================================================== */
  const PANES = [
    { group: 'Settings' },
    { id: 'general',      label: 'General',          icon: 'settings' },
    { id: 'account',      label: 'Account',          icon: 'user' },
    { id: 'privacy',      label: 'Privacy',          icon: 'shield' },
    { id: 'billing',      label: 'Billing',          icon: 'card' },
    { id: 'usage',        label: 'Usage',            icon: 'gauge' },
    { id: 'capabilities', label: 'Capabilities',     icon: 'bolt' },
    { id: 'reflect',      label: 'Reflect',          icon: 'sparkle' },
    { id: 'focus',        label: 'Time and focus',   icon: 'stopwatch' },
    { id: 'code',         label: 'Claude Code',      icon: 'terminal' },
    { id: 'cowork',       label: 'Cowork',           icon: 'briefing' },
    { id: 'chrome',       label: 'Claude in Chrome', icon: 'chrome' },
    { group: 'Customize' },
    { id: 'skills',     label: 'Skills',     icon: 'skills' },
    { id: 'connectors', label: 'Connectors', icon: 'connector' },
    { id: 'plugins',    label: 'Plugins',    icon: 'plugin' },
    { id: 'memory',     label: 'Memory',     icon: 'memory' },
  ];

  let settingsModal = null;
  let suppressSettingsClose = false;

  function openSettings(pane) {
    pane = PANES.some((p) => p.id === pane) ? pane : 'general';
    if (settingsModal) { settingsModal.show(pane); return; }

    const m = modal({
      label: 'Settings', center: true, cls: 'settings-dialog',
      onClose: () => { settingsModal = null; if (A.onSettingsClose && !suppressSettingsClose) A.onSettingsClose(); },
    });

    const rail = el('aside', 'settings-rail');
    rail.innerHTML =
      `<div class="rail-search">${ic('search', { size: 14 })}` +
      '<input type="text" placeholder="Search settings" aria-label="Search settings"></div>';
    const scroll = el('div', 'rail-scroll');
    rail.appendChild(scroll);

    const main = el('div', 'settings-main');
    const head = el('div', 'settings-head', '<h2></h2>');
    const headActions = el('div', 'page-actions');
    head.appendChild(headActions);
    head.appendChild(ctl('', { icon: 'close', aria: 'Close settings', onClick: () => m.close() }));
    const body = el('div', 'settings-scroll');
    main.append(head, body);
    m.box.append(rail, main);

    const railRows = [];
    const paintRail = (q) => {
      scroll.innerHTML = '';
      railRows.length = 0;
      let pending = null;
      PANES.forEach((p) => {
        if (p.group) { pending = p.group; return; }
        if (q && !p.label.toLowerCase().includes(q)) return;
        if (pending) { scroll.appendChild(el('div', 'rail-group', esc(pending))); pending = null; }
        const r = el('button', 'row rail-row',
          `<span class="row-icon">${ic(p.icon, { size: 16 })}</span>` +
          `<span class="row-label">${esc(p.label)}</span>`);
        r.type = 'button';
        r.dataset.pane = p.id;
        r.addEventListener('click', () => A.go('#settings/' + p.id));
        scroll.appendChild(r);
        railRows.push(r);
      });
      if (!railRows.length) scroll.appendChild(el('div', 'settings-empty', 'No matching settings'));
    };
    $('input', rail).addEventListener('input', (e) => paintRail(e.target.value.trim().toLowerCase()));
    paintRail('');

    const show = (id) => {
      const p = PANES.find((x) => x.id === id) || PANES[1];
      railRows.forEach((r) =>
        r.toggleAttribute('aria-current', r.dataset.pane === p.id) ||
        (r.dataset.pane === p.id ? r.setAttribute('aria-current', 'page') : r.removeAttribute('aria-current')));
      $('h2', head).textContent = p.label;
      headActions.innerHTML = '';
      body.innerHTML = '';
      body.scrollTop = 0;
      (PANE_BUILDERS[p.id] || paneStub(p.label))(body, headActions);
      window.Menus.attachTooltips(body);
    };

    settingsModal = { close: m.close, show };
    show(pane);
  }

  /* silent = the router closed us on its way to another route, so don't send it back */
  function closeSettings(silent) {
    if (!settingsModal) return;
    suppressSettingsClose = !!silent;
    settingsModal.close();
    suppressSettingsClose = false;
  }

  /* ---- settings building blocks ----------------------------------------- */
  function sect(host, title) {
    const s = el('section', 's-sect');
    if (title) s.appendChild(el('h3', null, esc(title)));
    host.appendChild(s);
    return s;
  }

  function row(host, label, desc) {
    const r = el('div', 's-row');
    r.innerHTML = `<div class="s-label"><span class="t">${esc(label)}</span>` +
                  (desc ? `<span class="d">${esc(desc)}</span>` : '') + '</div>';
    const ctlBox = el('div', 's-ctl');
    r.appendChild(ctlBox);
    host.appendChild(r);
    return ctlBox;
  }

  function stack(host, label, desc) {
    const r = el('div', 's-stack');
    r.innerHTML = `<div class="s-label"><span class="t">${esc(label)}</span>` +
                  (desc ? `<span class="d">${esc(desc)}</span>` : '') + '</div>';
    host.appendChild(r);
    return r;
  }

  function switchRow(host, label, desc, key, onChange) {
    const c = row(host, label, desc);
    c.appendChild(toggleSwitch(D().settings[key], (v) => {
      D().settings[key] = v;
      if (onChange) onChange(v);
    }, label));
  }

  function pickRow(host, label, desc, key, options, onChange) {
    const c = row(host, label, desc);
    const mount = () => {
      c.innerHTML = '';
      c.appendChild(pickerBtn('', D().settings[key], options, (v) => {
        D().settings[key] = v;
        if (onChange) onChange(v);
        mount();
      }, { align: 'end', width: 240, cls: 'outline' }));
    };
    mount();
  }

  function textRow(host, label, key, placeholder) {
    const c = row(host, label);
    const i = el('input', 's-input');
    i.type = 'text';
    i.value = D().settings[key] || '';
    i.placeholder = placeholder || '';
    i.setAttribute('aria-label', label);
    i.addEventListener('input', () => { D().settings[key] = i.value; });
    c.appendChild(i);
  }

  function paneStub(label) {
    return function (host) {
      host.appendChild(el('div', 'settings-empty',
        esc(`The ${label} pane is present in the clone's navigation but its controls are not mirrored.`)));
      host.appendChild(approxNote(
        'Approximated. This pane was not opened on the live site (the account is near its weekly ' +
        'limit), so the controls here are a plausible stand-in rather than a measured copy.'));
    };
  }

  const PANE_BUILDERS = {
    /* ---- General: measured against the live modal ----------------------- */
    general(host) {
      const profile = sect(host, 'Profile');

      const av = row(profile, 'Avatar');
      av.innerHTML = '<span class="avatar" style="width:36px;height:36px;font-size:14px">P</span>';
      av.appendChild(ctl('Change', { cls: 'outline', onClick: () => A.toast('Avatar upload is a stub') }));

      textRow(profile, 'Full name', 'fullName', 'Your name');
      textRow(profile, 'What should Claude call you?', 'callMe', 'Nickname');
      pickRow(profile, 'What best describes your work?', null, 'work',
        ['Engineering', 'Design', 'Product', 'Research', 'Education', 'Other']);

      const ins = stack(profile, 'Instructions for Claude');
      ins.appendChild(el('p', 's-note',
        'Claude will keep these in mind across chats and Cowork within Anthropic\'s guidelines. ' +
        '<span class="link">Learn more</span>'));
      const ta = el('textarea', 's-area');
      ta.placeholder = 'Tell Claude how to respond, what to assume, and what to avoid.';
      ta.value = D().settings.instructions;
      ta.setAttribute('aria-label', 'Instructions for Claude');
      ta.addEventListener('input', () => { D().settings.instructions = ta.value; });
      ins.appendChild(ta);

      const prefs = sect(host, 'Preferences');

      const appear = row(prefs, 'Appearance');
      const seg = el('div', 'icon-seg');
      [['system', 'monitor', 'System'], ['light', 'sun', 'Light'], ['dark', 'moon', 'Dark']]
        .forEach(([v, icon, label]) => {
          const b = el('button', null, ic(icon, { size: 16 }));
          b.type = 'button';
          b.setAttribute('role', 'radio');
          b.setAttribute('aria-label', label);
          b.dataset.tip = label;
          b.setAttribute('aria-checked', String(D().settings.appearance === v));
          b.addEventListener('click', () => {
            D().settings.appearance = v;
            $$('button', seg).forEach((x) => x.setAttribute('aria-checked', String(x === b)));
            A.setMode(v);
          });
          seg.appendChild(b);
        });
      appear.appendChild(seg);

      pickRow(prefs, 'Chat font', null, 'chatFont',
        ['Anthropic Serif', 'Anthropic Sans', 'System', 'Monospace'],
        (v) => {
          const map = {
            'Anthropic Serif': 'var(--font-ui-serif)',
            'Anthropic Sans': 'var(--font-ui)',
            'System': 'system-ui, sans-serif',
            'Monospace': 'var(--font-mono)',
          };
          document.documentElement.style.setProperty('--font-claude-response', map[v]);
        });

      const motion = row(prefs, 'Motion',
        'Reduce animation in streaming responses and other interface elements.');
      const mseg = el('div', 'icon-seg');
      ['System', 'Reduced'].forEach((v) => {
        const b = el('button', null, `<span style="font-size:12px">${v}</span>`);
        b.type = 'button';
        b.style.width = 'auto';
        b.style.padding = '0 10px';
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(D().settings.motion === v));
        b.addEventListener('click', () => {
          D().settings.motion = v;
          $$('button', mseg).forEach((x) => x.setAttribute('aria-checked', String(x === b)));
          if (v === 'Reduced') document.documentElement.dataset.reduceMotion = 'true';
          else delete document.documentElement.dataset.reduceMotion;
        });
        mseg.appendChild(b);
      });
      motion.appendChild(mseg);

      const voice = sect(host, 'Voice');
      pickRow(voice, 'Language', null, 'voiceLanguage', ['English', 'Español', 'Français', 'Deutsch']);
      pickRow(voice, 'Style', null, 'voiceStyle', ['Buttery', 'Bright', 'Calm', 'Crisp']);
      pickRow(voice, 'Speed', null, 'voiceSpeed', ['Slow', 'Normal', 'Fast']);

      const notif = sect(host, 'Notifications');
      switchRow(notif, 'Response completions', 'Get notified when a long response finishes.', 'notifResponses');
      switchRow(notif, 'Code notifications', 'Session updates from Claude Code.', 'notifCode');
      switchRow(notif, 'Code permission requests', 'Ask before a session touches your files.', 'notifCodePermission');
      switchRow(notif, 'Emails from Claude Code on the web', null, 'notifCodeEmail');
      switchRow(notif, 'Dispatch messages', null, 'notifDispatch');
    },

    /* ---- Capabilities: measured ---------------------------------------- */
    capabilities(host) {
      const gen = sect(host, 'General');
      pickRow(gen, 'Tool access mode',
        'Controls when Claude loads connectors and skills into a chat.', 'toolAccess',
        ['Load tools when needed', 'Load all tools', 'Ask each time']);
      switchRow(gen, 'Connector search', 'Let Claude search across connected apps.', 'connectorSearch');
      switchRow(gen, 'Switch models when a message is flagged', null, 'switchModels');

      const vis = sect(host, 'Visuals');
      switchRow(vis, 'Artifacts', 'Render code and documents in a side panel.', 'artifacts');
      switchRow(vis, 'AI-powered artifacts', 'Let artifacts call the model while you use them.', 'aiArtifacts');
      switchRow(vis, 'Inline visualizations', 'Charts and diagrams inside the response.', 'inlineViz');

      const exec = sect(host, 'Code execution and file creation');
      switchRow(exec, 'Code execution', 'Run code in a sandbox to answer a question.', 'codeExecution');
      switchRow(exec, 'File creation', 'Produce downloadable files.', 'fileCreation');
    },

    /* ---- Memory: measured ---------------------------------------------- */
    memory(host) {
      const s = sect(host);
      switchRow(s, 'Search and reference chats',
        'Let Claude look through your past chats when it helps.', 'memorySearch');
      switchRow(s, 'Generate memory from chats',
        'Build a running summary of what matters to you.', 'memoryGenerate');
      const acts = sect(host);
      const c = row(acts, 'Stored memory', 'Nothing has been stored in this harness.');
      c.appendChild(ctl('View memory', { cls: 'outline', onClick: () => A.toast('Memory viewer is a stub') }));
    },

    /* ---- Skills: measured ---------------------------------------------- */
    skills(host, actions) {
      actions.appendChild(ctl('', { icon: 'search', aria: 'Search skills',
        onClick: () => A.toast('Skill search is not wired up') }));
      actions.appendChild(ctl('Browse', { cls: 'outline',
        onClick: () => A.toast('Skill directory is a stub') }));
      const add = ctl('Add', { cls: 'solid', caret: true });
      add.addEventListener('click', () => {
        window.Menus.open({
          anchor: add, trigger: add, side: 'bottom', align: 'end', width: 220,
          items: [
            { icon: 'plus', label: 'Create skill', onSelect: () => A.toast('Skill authoring is a stub') },
            { icon: 'paperclip', label: 'Upload skill', onSelect: () => A.toast('Skill upload is a stub') },
          ],
        });
      });
      actions.appendChild(add);

      const table = el('table', 'data-table');
      table.innerHTML = '<thead><tr><th>Skill</th><th style="width:150px">Last updated</th>' +
                        '<th style="width:120px">Author</th><th class="c-end"></th></tr></thead>';
      const tb = el('tbody');
      D().settingsSkills.forEach((s) => {
        const tr = el('tr', 'data-row');
        tr.appendChild(el('td', null,
          `<div class="c-main">${ic('skills', { size: 16 })}<span class="t">${esc(s.name)}</span></div>`));
        tr.appendChild(el('td', null, esc(s.updated)));
        tr.appendChild(el('td', null, esc(s.author)));
        const end = el('td', 'c-end');
        const more = el('button', 'btn icon-only row-more',
          `<span class="fill"></span><span class="label">${ic('dots-v', { size: 14 })}</span>`);
        more.type = 'button';
        more.setAttribute('aria-label', 'Skill options');
        more.addEventListener('click', () => A.toast('Skill options are a stub'));
        end.appendChild(more);
        tr.appendChild(end);
        tb.appendChild(tr);
      });
      table.appendChild(tb);
      host.appendChild(table);
    },

    /* ---- Connectors: measured ------------------------------------------ */
    connectors(host, actions) {
      const add = ctl('Add', { cls: 'solid', caret: true });
      add.addEventListener('click', () => {
        window.Menus.open({
          anchor: add, trigger: add, side: 'bottom', align: 'end', width: 240,
          items: [
            { icon: 'connector', label: 'Browse connectors', onSelect: () => A.toast('Connector directory is a stub') },
            { icon: 'plus', label: 'Add custom connector', onSelect: () => A.toast('Custom connectors are a stub') },
          ],
        });
      });
      actions.appendChild(add);

      let tab = 'All';
      const tabs = el('div', 'tabs');
      const list = el('div');

      const paint = () => {
        $$('.tab', tabs).forEach((t) => t.setAttribute('aria-selected', String(t.textContent === tab)));
        list.innerHTML = '';
        const all = D().settingsConnectors.filter((c) =>
          tab === 'All' ? true : tab === 'Connected' ? c.status === 'Connected' : c.status !== 'Connected');

        const popular = all.filter((c) => c.popular);
        if (popular.length) {
          list.appendChild(el('div', 'rail-group', 'POPULAR'));
          const grid = el('ul', 'card-grid');
          popular.forEach((c) => {
            const li = el('li');
            const card = el('div', 'card');
            card.innerHTML = `<span class="c-name">${esc(c.name)}</span>` +
                             `<span class="c-desc">${esc(c.desc || '')}</span>`;
            card.appendChild(ctl(c.status, {
              cls: c.status === 'Connected' ? 'outline' : 'solid',
              onClick: (e) => {
                e.stopPropagation();
                c.status = c.status === 'Connected' ? 'Connect' : 'Connected';
                paint();
              },
            }));
            li.appendChild(card);
            grid.appendChild(li);
          });
          list.appendChild(grid);
        }

        const table = el('table', 'data-table');
        table.style.marginTop = '16px';
        table.innerHTML = '<thead><tr><th>Connector</th><th style="width:120px">Type</th>' +
                          '<th style="width:140px">Status</th></tr></thead>';
        const tb = el('tbody');
        all.forEach((c) => {
          const tr = el('tr', 'data-row');
          tr.appendChild(el('td', null,
            `<div class="c-main">${ic('connector', { size: 16 })}<span class="t">${esc(c.name)}</span></div>`));
          tr.appendChild(el('td', null, esc(c.type)));
          const st = el('td');
          st.appendChild(ctl(c.status, {
            cls: c.status === 'Connected' ? 'outline' : 'solid',
            onClick: () => { c.status = c.status === 'Connected' ? 'Connect' : 'Connected'; paint(); },
          }));
          tr.appendChild(st);
          tb.appendChild(tr);
        });
        table.appendChild(tb);
        list.appendChild(table);
      };

      ['All', 'Connected', 'Not connected'].forEach((t) => {
        const b = el('button', 'tab', t);
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.addEventListener('click', () => { tab = t; paint(); });
        tabs.appendChild(b);
      });
      host.append(tabs, list);
      paint();
    },

    /* ---- Plugins -------------------------------------------------------- */
    plugins(host, actions) {
      actions.appendChild(ctl('Add plugin', { cls: 'solid',
        onClick: () => A.toast('Plugin directory is a stub') }));
      const table = el('table', 'data-table');
      table.innerHTML = '<thead><tr><th>Plugin</th><th style="width:200px">Source</th>' +
                        '<th style="width:140px">Status</th></tr></thead>';
      const tb = el('tbody');
      D().settingsPlugins.forEach((p) => {
        const tr = el('tr', 'data-row');
        tr.appendChild(el('td', null,
          `<div class="c-main">${ic('plugin', { size: 16 })}<span class="t">${esc(p.name)}</span></div>`));
        tr.appendChild(el('td', null, esc(p.source)));
        const st = el('td');
        st.appendChild(ctl(p.status, {
          cls: p.status === 'Installed' ? 'outline' : 'solid',
          onClick: (e, b) => {
            p.status = p.status === 'Installed' ? 'Install' : 'Installed';
            b.replaceWith(ctl(p.status, { cls: p.status === 'Installed' ? 'outline' : 'solid' }));
            A.toast(`${p.name} ${p.status === 'Installed' ? 'installed' : 'removed'}`);
          },
        }));
        tr.appendChild(st);
        tb.appendChild(tr);
      });
      table.appendChild(tb);
      host.appendChild(table);
      host.appendChild(approxNote(
        'Approximated. The live Plugins pane was not opened during capture; the row shape follows ' +
        'the Skills and Connectors tables.'));
    },

    /* ---- panes present in the rail but not measured --------------------- */
    account(host) {
      const s = sect(host, 'Account');
      const c = row(s, 'Email', 'tools@patsquire.com');
      c.appendChild(ctl('Change', { cls: 'outline', onClick: () => A.toast('Auth is out of scope') }));
      const p = row(s, 'Plan', 'Max · renews monthly');
      p.appendChild(ctl('Manage', { cls: 'outline', onClick: () => A.toast('Billing is out of scope') }));
      const d = sect(host, 'Danger zone');
      const dz = row(d, 'Delete account', 'This cannot be undone.');
      const btn = ctl('Delete account', { cls: 'outline' });
      btn.style.color = 'hsl(var(--danger-100))';
      btn.addEventListener('click', () => A.toast('Account deletion is not wired up in the harness'));
      dz.appendChild(btn);
      host.appendChild(approxNote('Approximated — this pane was not opened on the live site.'));
    },

    privacy(host) {
      const s = sect(host, 'Privacy');
      const c = row(s, 'Help improve Claude', 'Allow your chats to be used for model training.');
      c.appendChild(toggleSwitch(false, () => {}, 'Help improve Claude'));
      const e = row(s, 'Export your data', 'We will email you an archive.');
      e.appendChild(ctl('Request export', { cls: 'outline', onClick: () => A.toast('Export is a stub') }));
      host.appendChild(approxNote('Approximated — this pane was not opened on the live site.'));
    },

    billing(host) {
      const s = sect(host, 'Plan');
      const c = row(s, 'Max', '$100 / month · next invoice Aug 12');
      c.appendChild(ctl('Change plan', { cls: 'outline', onClick: () => A.toast('Billing is out of scope') }));
      const pm = row(s, 'Payment method', 'Visa ending 6411');
      pm.appendChild(ctl('Update', { cls: 'outline', onClick: () => A.toast('Billing is out of scope') }));
      host.appendChild(approxNote('Approximated — this pane was not opened on the live site.'));
    },

    usage(host) {
      const s = sect(host, 'This week');
      const bar = el('div');
      bar.innerHTML =
        '<div style="font-size:14px;margin-bottom:8px">75% of your weekly limit used</div>' +
        '<div style="height:8px;border-radius:999px;background:var(--cds-alpha-2);overflow:hidden">' +
        '<div style="height:100%;width:75%;background:hsl(var(--accent-brand))"></div></div>' +
        '<div style="font-size:12px;color:hsl(var(--text-500));margin-top:8px">Resets Monday at 9:00 AM</div>';
      s.appendChild(bar);
      host.appendChild(approxNote(
        'Approximated. The 75% figure mirrors the usage band the live account was showing during capture.'));
    },

    reflect(host) {
      const s = sect(host, 'Reflect');
      const c = row(s, 'Weekly reflection', 'A summary of what you worked on, every Friday.');
      c.appendChild(toggleSwitch(false, () => {}, 'Weekly reflection'));
      host.appendChild(approxNote('Approximated — this pane was not opened on the live site.'));
    },

    focus(host) {
      const s = sect(host, 'Time and focus');
      const c = row(s, 'Focus mode', 'Mute notifications while a response is streaming.');
      c.appendChild(toggleSwitch(true, () => {}, 'Focus mode'));
      const q = row(s, 'Quiet hours', 'No notifications between 10 PM and 8 AM.');
      q.appendChild(toggleSwitch(false, () => {}, 'Quiet hours'));
      host.appendChild(approxNote('Approximated — this pane was not opened on the live site.'));
    },

    code(host) {
      const s = sect(host, 'Claude Code');
      const c = row(s, 'Desktop app', 'Not installed in this harness.');
      c.appendChild(ctl('Download', { cls: 'outline', onClick: () => A.toast('Downloads are out of scope') }));
      switchRow(s, 'Code notifications', 'Session updates from Claude Code.', 'notifCode');
      host.appendChild(approxNote('Approximated — this pane was not opened on the live site.'));
    },

    cowork(host) {
      const s = sect(host, 'Cowork');
      const c = row(s, 'Default surface', 'Open new chats in Cowork instead of Chat.');
      c.appendChild(toggleSwitch(false, () => {}, 'Default surface'));
      host.appendChild(approxNote('Approximated — this pane was not opened on the live site.'));
    },

    chrome(host) {
      const s = sect(host, 'Claude in Chrome');
      const c = row(s, 'Extension', 'Connected');
      c.appendChild(ctl('Manage', { cls: 'outline', onClick: () => A.toast('Extension settings are a stub') }));
      const p = row(s, 'Site permissions', 'Ask before Claude reads a new site.');
      p.appendChild(toggleSwitch(true, () => {}, 'Site permissions'));
      host.appendChild(approxNote('Approximated — this pane was not opened on the live site.'));
    },
  };

  /* ========================================================================
     PUBLIC
     ===================================================================== */
  const RENDERERS = {
    chats: renderChats,
    projects: renderProjects,
    artifacts: renderArtifacts,
    scheduled: renderScheduled,
    design: renderDesign,
    code: renderCode,
  };

  global.Pages = {
    init(api) { A = api; },
    has(name) { return !!RENDERERS[name]; },
    render(name, host) {
      host.innerHTML = '';
      (RENDERERS[name] || renderChats)(host);
    },
    title(name) {
      return ({
        chats: 'Chats and tasks', projects: 'Projects', artifacts: 'Artifacts',
        scheduled: 'Scheduled', design: 'Design Labs', code: 'Code',
      })[name] || 'Claude';
    },
    setWorkspace,
    openSettings,
    closeSettings,
    settingsOpen() { return !!settingsModal; },
  };
})(window);
