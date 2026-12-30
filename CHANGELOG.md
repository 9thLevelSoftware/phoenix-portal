## [Unreleased]

### Added

- Workout review on session detail (Flame): each exercise of a routine workout beside the previous time, with a suggested weight that can be written into the routine and reaches the phone on its next sync.
- Training Patterns on the Analytics overview: push/pull/legs balance, training-mode split, best time of day, and exercises that dropped out of the routine.
- Light theme alongside the default dark one: `ThemeProvider` (dark / light / system), a theme toggle in the desktop sidebar and the mobile More drawer, and `public/theme-boot.js` to apply the stored theme before first paint.
- Design tokens: typography scale, spacing scale, soft-state backgrounds, `text-on-*` foregrounds, chart colours 1–8, podium colours, and per-theme elevation and scrollbar colours.
- Card variants (default/elevated/inset/stat) with padding presets.
- Centralized motion recipes (`fadeUp`, `fadeUpVariants`, `staggerContainer`, `hover`, `tap`).
- Empty states with next-step CTAs on list pages, and an error fallback that shows and copies an error id (Sentry's event id when Sentry is on).
- Form error summaries in the routine and cycle builders, with the invalid field marked `aria-invalid`.
- Accessibility coverage: axe in both themes on 15 pages, keyboard (Tab order, focus-visible, Ctrl/Cmd+B), reduced motion, and 44×44px mobile touch targets.

### Changed

- Two plans instead of three: force curves, biomechanics, muscle recovery, training recommendations and unlimited goals are now part of Flame, and Inferno is no longer sold.
- Colours come from theme tokens instead of inline hex and Tailwind palette classes. Brand marks, mobile-synced profile colours, fixed danger buttons and print styles are the documented exceptions.
- Desktop sidebar groups Train (collapsible) / Explore / Account, shows name, tier and streak, and marks exactly one link `aria-current`. The mobile bar is Dashboard, Workouts, Routines, Analytics and More; the drawer holds every other page.
- Profile opens the tab named in `?tab=` (the sidebar's Settings link).
- Skeleton loading states unified across pages; PageShell uses the `page-stack` rhythm.
- One app-wide toaster, so sign-in, sign-up and password-reset messages show.
- Leaderboard shows "Rankings unavailable" with a retry when rankings fail to load, instead of an empty board.

### Fixed

- Saving a routine in the builder erased the warm-up sets and per-set Echo levels set on the phone.
- A page opened cold could stay blank: the lazy page suspended mid-entrance and left the content at opacity 0.
- Challenges: the current month's challenges are created automatically, ended ones are no longer offered, and reached or expired ones move to Past. A streak challenge keeps the longest run.
- Recovery readiness uses the phone app's calculation (28-day baseline, workload ratio only), so both show the same score for the same training.
- Session detail showed Ember users a full upgrade card in place of the hidden print button.
- "Get the mobile app" and the FAQ support link pointed at the wrong GitHub projects, and Recovery offered a wearable connection that is not available yet.
- An unexpected rankings response shows the retry message instead of crashing Leaderboard and Analytics.
- Production bundle failed at boot because of a `vendor-ui` ↔ `vendor-react` circular chunk; the build now fails on any circular chunk.
- Collapsing the desktop sidebar (button or Ctrl/Cmd+B) crashed the app, and below 1280px the sidebar could not be expanded (both pre-existing).
- React root errors were dropped until reload when cookie consent was given mid-session, and swallowed entirely without consent.
- Mobile sync pull: a page exactly filled by one entity type ended the sync and skipped later entity types.
- Tier/pricing styles referenced non-existent CSS variables and rendered without colour.

### Developer experience

- `.gitignore` patterns block sync-conflict duplicate artifacts (`* 2.tsx` etc.).
- `guidelines/Guidelines.md` documents the design system, including the colour exceptions and theming rules.
