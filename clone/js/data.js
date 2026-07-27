/* ============================================================================
   data.js — seed content for the harness: recents, skills/connectors lists and
   the canned response scripts the streamer plays back (spec §12 lifecycle).
   Text here is original filler; swap it for your own model output.
   ========================================================================= */
(function (global) {

  /* `when` is the relative stamp the Chats and tasks table right-aligns
     ("7 hours ago" / "4 days ago" / "Jun 25" on the live page). */
  const recents = [
    { id: 'c1', title: 'Container queries vs media queries', when: '2 hours ago', starred: true },
    { id: 'c2', title: 'Rewriting the onboarding email sequence', when: '7 hours ago' },
    { id: 'c3', title: 'Postgres index not being used on a join', when: 'Yesterday' },
    { id: 'c4', title: 'Weeknight dinner rotation for two', when: '2 days ago' },
    { id: 'c5', title: 'Debounce hook that survives strict mode', when: '2 days ago' },
    { id: 'c6', title: 'Daily standup digest', when: '3 days ago', kind: 'task' },
    { id: 'c7', title: 'Reading list: distributed systems', when: '4 days ago' },
    { id: 'c8', title: 'Quarterly planning doc — first pass', when: '5 days ago' },
    { id: 'c9', title: 'Why is my grid row collapsing?', when: 'Jul 14' },
    { id: 'c10', title: 'Weekly repo review', when: 'Jul 9', kind: 'task' },
    { id: 'c11', title: 'Migration plan for the pricing table', when: 'Jul 2' },
    { id: 'c12', title: 'Notes from the retro, cleaned up', when: 'Jun 25' },
  ];

  /* ---- sidebar destinations (spec §19) ----------------------------------- */
  const projects = [
    { id: 'p1', name: 'UI research', when: 'Updated 2 hours ago', chats: 14,
      desc: 'Teardowns, measurements and notes for the interface rebuild.' },
    { id: 'p2', name: 'Weeknight cooking', when: 'Updated 4 days ago', chats: 6,
      desc: 'Recipes that survive a Tuesday.' },
    { id: 'p3', name: 'Pricing rewrite', when: 'Updated Jul 3', chats: 9,
      desc: 'Copy, tiers and the migration email.' },
    { id: 'p4', name: 'Reading notes', when: 'Updated Jun 25', chats: 21,
      desc: 'Papers, chapters and the arguments worth keeping.' },
  ];

  const artifacts = [
    { id: 'a1', kind: 'code', title: 'useDebounced hook', owner: 'yours', private: true,
      desc: 'A debounce hook that keeps its timer in a ref so strict mode double-invocation cannot strand it.',
      edited: 'Edited last week', views: 5 },
    { id: 'a2', kind: 'doc', title: 'Onboarding email — v3', owner: 'yours', private: true,
      desc: 'Three-message sequence with the trial reminder folded into the second send.',
      edited: 'Edited 2 days ago', views: 2 },
    { id: 'a3', kind: 'code', title: 'Grid debugger overlay', owner: 'shared', private: false,
      desc: 'Drop-in script that outlines every grid track and labels the implicit rows.',
      edited: 'Edited Jul 8', views: 41 },
    { id: 'a4', kind: 'doc', title: 'Quarterly plan — first pass', owner: 'yours', private: true,
      desc: 'Objectives, the two bets worth funding and what gets cut if hiring slips.',
      edited: 'Edited Jun 30', views: 8 },
  ];

  /* the live Scheduled page opens on its empty state; these are what "New
     task" produces in the harness */
  const taskPresets = [
    { label: 'Daily brief', schedule: 'Every day at 8:00 AM',
      prompt: 'Summarise what changed in my projects since yesterday.' },
    { label: 'Weekly review', schedule: 'Every Monday at 9:00 AM',
      prompt: 'Pull the week\'s open threads and tell me what is unresolved.' },
  ];

  const settingsSkills = [
    { name: 'morning', updated: '2 days ago', author: 'You' },
    { name: 'skill-creator', updated: 'Jul 11', author: 'Anthropic' },
  ];

  const settingsConnectors = [
    { name: 'Gmail', type: 'Web', status: 'Connect', popular: true, desc: 'Search and draft mail' },
    { name: 'Google Drive', type: 'Web', status: 'Connect', popular: true, desc: 'Search docs and sheets' },
    { name: 'Slack', type: 'Web', status: 'Connect', popular: true, desc: 'Search channels you belong to' },
    { name: 'GitHub Integration', type: 'Web', status: 'Connect' },
    { name: 'Notion', type: 'Web', status: 'Connect' },
    { name: 'Linear', type: 'Desktop', status: 'Connect' },
  ];

  const settingsPlugins = [
    { name: 'commit-helper', source: 'anthropics/plugins', status: 'Installed' },
    { name: 'design-review', source: 'anthropics/plugins', status: 'Install' },
  ];

  /* live defaults, read off the settings modal */
  const settings = {
    fullName: 'Pat Squire',
    callMe: '',
    work: 'Other',
    instructions: '',
    appearance: 'dark',
    chatFont: 'Anthropic Serif',
    motion: 'System',
    voiceLanguage: 'English',
    voiceStyle: 'Buttery',
    voiceSpeed: 'Normal',
    notifResponses: true,
    notifCode: false,
    notifCodePermission: false,
    notifCodeEmail: false,
    notifDispatch: false,
    toolAccess: 'Load tools when needed',
    connectorSearch: false,
    switchModels: true,
    artifacts: true,
    aiArtifacts: false,
    inlineViz: true,
    codeExecution: true,
    fileCreation: true,
    memorySearch: false,
    memoryGenerate: false,
  };

  const connectors = [
    { label: 'Google Drive', icon: 'connector', desc: 'Search and attach docs' },
    { label: 'Gmail', icon: 'unread', desc: 'Search your mail' },
    { label: 'Google Calendar', icon: 'scheduled', desc: 'Read your schedule' },
    { label: 'Notion', icon: 'briefing', desc: 'Search pages and databases' },
    { label: 'GitHub', icon: 'code', desc: 'Repos, issues and PRs' },
    { label: 'Slack', icon: 'chats', desc: 'Search channels you belong to' },
  ];

  /* user skills sit above the Manage/Browse rows, same as the live submenu */
  const skills = [
    { label: 'morning' },
    { label: 'skill-creator' },
  ];

  /* labels and descriptions as captured from the live model picker */
  const models = [
    { id: 'fable-5', name: 'Fable 5', desc: 'For your toughest challenges' },
    { id: 'opus-5', name: 'Opus 5', desc: 'For complex tasks' },
    { id: 'sonnet-5', name: 'Sonnet 5', desc: 'Most efficient for everyday tasks' },
    { id: 'haiku-4-5', name: 'Haiku 4.5', desc: 'Fastest for quick answers' },
  ];

  const moreModels = [
    { id: 'opus-4-5', name: 'Opus 4.5' },
    { id: 'sonnet-4-5', name: 'Sonnet 4.5' },
    { id: 'opus-4-1', name: 'Opus 4.1' },
    { id: 'haiku-3-5', name: 'Haiku 3.5' },
  ];

  /* ---- response scripts -------------------------------------------------- */
  /* tools[]  → pill sequence played before the prose (spec §11.4)
     musing[] → rotating shimmer labels shown during the pre-token phase
     md       → the answer, parsed and streamed block by block            */
  const responses = [

    { /* web-search shaped answer: two queries, a table and citations */
      match: /search|web|latest|news|price|weather|202\d|who is|what is happening/i,
      musing: ['Musing', 'Untangling', 'Planning the search'],
      thought: 'Investigated the primary sources and cross-checked the numbers',
      tools: [
        {
          done: 'Searched the web',
          searches: [
            {
              query: 'current status primary sources',
              results: [
                { title: 'Official status page', domain: 'status.example.com', icon: 'globe' },
                { title: 'Release notes — v4.2', domain: 'docs.example.com' },
                { title: 'Community thread with benchmarks', domain: 'forum.example.dev' },
                { title: 'Independent write-up on the rollout', domain: 'blog.example.net' },
                { title: 'Changelog archive, 2024 → today', domain: 'changelog.example.com' },
                { title: 'Vendor FAQ — limits and quotas', domain: 'help.example.com' },
                { title: 'Migration notes from the community wiki', domain: 'wiki.example.org' },
                { title: 'Third-party latency dashboard', domain: 'metrics.example.io' },
                { title: 'Discussion: does the 18% hold on cold start?', domain: 'news.example.social' },
                { title: 'Post-mortem of the previous rollout', domain: 'eng.example.net' },
              ],
            },
            {
              query: 'default limit change existing accounts',
              status: 'Searching the web',
              results: [
                { title: 'Vendor FAQ — limits and quotas', domain: 'help.example.com' },
                { title: 'Release notes — v4.2', domain: 'docs.example.com' },
                { title: 'Does the new default apply retroactively?', domain: 'forum.example.dev', icon: 'globe' },
                { title: 'Account tiers explained', domain: 'docs.example.com' },
                { title: 'Support thread: limit did not move', domain: 'community.example.com' },
                { title: 'Pricing page', domain: 'example.com' },
                { title: 'Rollback path — nothing documented', domain: 'wiki.example.org' },
                { title: 'Enterprise addendum, section 4', domain: 'legal.example.com' },
                { title: 'Status incident #4821', domain: 'status.example.com', icon: 'globe' },
                { title: 'Weekly digest, week 30', domain: 'blog.example.net' },
              ],
            },
          ],
        },
      ],
      md: [
        'Short version: the three sources agree on the shape of the change and disagree on one number. Here is what holds up.',
        '',
        '| Claim | Source | Confidence |',
        '| --- | --- | --- |',
        '| Rollout began this week | [[status.example.com|https://status.example.com]] | High |',
        '| Default limit moved to 4× | [[docs.example.com|https://docs.example.com]] | High |',
        '| Latency dropped ~18% | [[forum.example.dev|https://forum.example.dev]] | Medium |',
        '',
        '**What to trust.** The first two come straight from the vendor and match the changelog [[docs.example.com|https://docs.example.com]]. The latency figure is one person\'s benchmark on one machine [[forum.example.dev|https://forum.example.dev]], so treat it as directional, not a spec.',
        '',
        '**What I would check next**',
        '- Whether the new default applies to existing accounts or only new ones',
        '- Whether the 18% holds on cold start, which the thread does not test',
        '- The rollback path, which nobody documents',
      ].join('\n'),
    },

    { /* code-shaped answer */
      match: /code|hook|function|typescript|javascript|python|debounce|bug|error/i,
      musing: ['Musing', 'Working through the edge cases'],
      tools: [],
      md: [
        'The usual failure is holding the timer in a plain variable, so a re-render resets it. Keep it in a ref and clear on unmount:',
        '',
        '```ts',
        'import { useEffect, useRef, useState } from "react";',
        '',
        'export function useDebounced<T>(value: T, delay = 300): T {',
        '  const [settled, setSettled] = useState(value);',
        '  const timer = useRef<ReturnType<typeof setTimeout>>();',
        '',
        '  useEffect(() => {',
        '    clearTimeout(timer.current);',
        '    timer.current = setTimeout(() => setSettled(value), delay);',
        '    return () => clearTimeout(timer.current);',
        '  }, [value, delay]);',
        '',
        '  return settled;',
        '}',
        '```',
        '',
        'Three things this gets right:',
        '',
        '1. The cleanup runs on every dependency change, not only on unmount, so rapid input never stacks timers.',
        '2. `delay` is a dependency — changing it restarts the window instead of being ignored forever.',
        '3. Strict mode double-invokes the effect, and because cleanup clears the pending timer that is harmless.',
        '',
        'If you need the *leading* edge as well, keep a second ref holding the last emit time and compare before scheduling.',
      ].join('\n'),
    },

    { /* long-form / explanatory */
      match: /explain|why|how does|difference|compare/i,
      musing: ['Musing', 'Thinking it through'],
      tools: [],
      md: [
        '## The short answer',
        '',
        'A media query asks about the viewport. A container query asks about the box the element actually lives in. That difference is the whole story — everything else follows from it.',
        '',
        '## Why it matters',
        '',
        'A card in a 300px sidebar and the same card in a 900px main column are the same component, and with media queries they have no way to tell those situations apart. You end up passing a `variant` prop down the tree purely so CSS can find out where it is.',
        '',
        '> Container queries let the component answer that question itself, which is why they delete a whole category of props.',
        '',
        '## The cost',
        '',
        '- The parent must opt in with `container-type`, which creates a containment context',
        '- `container-type: inline-size` makes the element a layout boundary for its children',
        '- Sizes are per-container, so two contexts on the same page can disagree — that is the point, but it surprises people',
        '',
        'In practice you set `container-type` once on the wrapper each component gets mounted into and forget about it.',
      ].join('\n'),
    },

    { /* default */
      match: /.*/,
      musing: ['Musing'],
      tools: [],
      md: [
        'Here is how I would approach it.',
        '',
        '1. **Pin down the outcome.** One sentence, written as if it already happened. Vague goals produce vague plans.',
        '2. **List what has to be true.** Usually three or four things. Anything that is not on that list is optional work.',
        '3. **Find the one that is most likely to be wrong.** Test that first — it is the cheapest place to be surprised.',
        '',
        'If you tell me which of those three is hardest in your case, I can go deeper on it. I can also draft the first version outright if you would rather react to something concrete than start from an empty page.',
      ].join('\n'),
    },
  ];

  const pick = (text) => responses.find((r) => r.match.test(text)) || responses[responses.length - 1];

  global.Data = {
    recents, connectors, skills, models, moreModels, responses, pick,
    projects, artifacts, taskPresets, settingsSkills, settingsConnectors, settingsPlugins, settings,
  };
})(window);
