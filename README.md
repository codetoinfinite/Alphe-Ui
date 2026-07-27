# Alphe-Ui

A front-end chat UI harness: static HTML, CSS and vanilla JS, no build step, no dependencies.

Built as a test bed for a chat product — the whole interaction surface exists so a real
backend can be attached to it later.

## Run

```bash
python3 -m http.server 8777
# open http://localhost:8777/clone/index.html
```

Any static file server works. There is nothing to install and nothing to compile.

## What is in here

```
clone/
├── index.html          app shell
├── css/
│   ├── tokens.css      four-layer design-token cascade (primitives → aliases → semantic → component)
│   ├── anim.css        keyframe catalog
│   ├── app.css         shell, sidebar, composer, message, tool-pill, web-search styles
│   └── pages.css       full-page destinations and the settings modal
└── js/
    ├── icons.js        inline SVG icon set
    ├── menus.js        popover / submenu / tooltip stack
    ├── stream.js       markdown parser + progressive streaming renderer
    ├── data.js         mock data: chats, models, connectors, canned response scripts
    ├── pages.js        page destinations + 15-pane settings modal
    └── app.js          hash router, composer, response lifecycle
```

## Features

**Shell** — collapsible sidebar (`⌘B`), recents list, hash router, light/dark themes driven
entirely by data attributes on `<html>`, density and reduced-motion switches.

**Composer** — contenteditable input, attach menu with skills / project / connector submenus,
model picker with effort levels, per-chat settings popover, docked and home variants.

**Response lifecycle** — thinking pill with shimmering rotating labels → tool pills → live web
search block → progressive word-by-word markdown streaming → settle to static markdown → action
rail (copy, read aloud, feedback, retry). `Escape` aborts mid-stream.

**Web search block** — per-query rows with result counts, source cards with titles and domains,
an in-flight status row, then collapse into a single expandable pill.

**Markdown** — headings, lists, tables, blockquotes, rules, code blocks with copy buttons, inline
code, bold/italic, links and citation chips.

**Destinations** — chats and tasks (search, filter, multi-select, bulk delete), projects,
artifacts, scheduled tasks, code workspace, design page, and a settings modal with 15 panes.

**Accessibility** — live region for streaming status, screen-reader headings per message,
`aria-current` on nav, keyboard shortcuts, focus handling in menus and modals.

## State

Front end only. There is no server, no persistence and no model — responses come from canned
scripts in `js/data.js`, matched by regex against the prompt. To attach a real backend, replace
the script lookup at the top of `respond()` in `js/app.js` with a streaming transport and feed
`Stream.streamInline` from the token stream instead of a finished string.

## Notes

Fonts are metric-matched open fallbacks, not licensed commercial faces. Icons are hand-authored
substitutes. All sample data uses `example.com` placeholder domains, and no remote asset is ever
fetched at runtime.

## License

No license granted. Private work in progress.
