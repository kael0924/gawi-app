# Gawi UX review and screen plan (Direction A)

Mode B (new product). Direction decided 2026-12-25: clean, shadcn/Resend-like, with a subtle game layer. Proposal site: `docs/design/gawi-proposal/`. Product rules: `docs/PLAN.md` sections 7 and 8.

## Screen pages for the proposal

Every page shows desktop and phone, light and dark. Views listed are the View tabs each mockup must show.

| Page | Sections and views |
|---|---|
| `today.html` | Today screen: Afternoon · New day · Goal reached (confetti, +XP) · Household workspace · Loading |
| `progress.html` | Progress: Overview (level ring, stats, GitHub-style full-year activity grid) · Level up · New user · Loading. Year goals & badges: Overview · Badge detail · New user |
| `goals.html` | Year goals: 2026 goals · Goal detail · New goal · Empty · Household · Loading. Goals in the year: Timeline · Paused & dropped |
| `review.html` | Year in review: 2026 so far · Finished 2025 · Monthly (Dec) · Not enough data · Loading. Compare periods: Year vs year · Month vs month · Custom. Share as image dialog |
| `trackers.html` | Trackers: All · Weight detail (then vs now, chart, entries) · New tracker · Empty · Household. Skills: List · Rate a skill · Coding detail · Empty |
| `food.html` | Food log: Today · Empty · Over goal · Household · Loading. Add food: Search · Portion · Custom food · AI estimate · No results. Week |
| `money.html` | Overview: Overview · Add account · Empty · Household. Transactions: All · Filtered empty · Add transaction · Loading. Bills, loans & debts: Bills · Loan detail · Debts · Empty. Budgets & savings: This month · Over budget · New budget |
| `tasks.html` | Task list: Today · Upcoming · Board · Completed · Empty · Household. Detail: Task detail · New task (quick add) · Recurring edit |
| `calendar.html` | Calendar: Month · Week · Agenda · Empty day. Events & Google: New event · Not connected · Connected · Sync error |
| `notes.html` | Notes: Note open · Search · Empty · Household · Loading. Organise: Tag manager · New from template |
| `diary.html` | Today's entry: Writing · Past entry · Empty day · Household (personal only). Timeline & mood: December · Search · Lock settings |
| `settings.html` | Profile · Appearance · Game & celebrations · Notifications · Workspaces & members · Connected accounts · Security · Data |
| `foundations.html` | Colour · Type · Spacing/radius · Components gallery · Game atoms · Rules |

## A. App-wide decisions
- One shell (`cshell.js`): shadcn Sidebar on desktop (workspace switcher, grouped nav, user menu), top bar (breadcrumb, streak + level chip, ⌘K search, Quick log, reminders), bottom tab bar on phone with a centred Quick log.
- Every overlay is a shadcn `Dialog` on desktop and a `Drawer` (bottom sheet) on phone.
- Every comparison ("vs yesterday", "then vs now") shows the change in units and percent, judged good or bad against the goal direction, with an icon and words, never colour alone.
- Health, food and diary are personal only. In a shared workspace these screens show a clear "Personal only" state.
- The game layer is limited to: XP badges, a streak badge, the level chip, the Progress page, and confetti on real milestones. It can be switched off in Settings. Money is never gamified beyond XP for logging.

## B. Added on 2026-12-25 from user feedback
- **Then vs now**: every tracker detail compares a baseline (first entry, start of year or a picked date) to now. Example: weight 110 → 90 kg.
- **Skills**: self-rated 1–10 skills (example: Coding 3 → 7, target 10) with notes and history.
- **Year in review**: yearly and monthly review pages plus a period comparison table. See PLAN.md §7 "Year in review".

## C. Components (shadcn/ui unless stated)
Sidebar, Card, Button, Badge, Progress, Checkbox, Switch, ToggleGroup, Tabs, Select (Radix), Command (cmdk) for the institution combobox and ⌘K, Popover + react-day-picker for dates, Dialog, Drawer (vaul), DropdownMenu, Table, Skeleton, Alert, Sonner toasts, react-colorful for the accent picker, canvas-confetti for celebrations. Charts: Recharts via shadcn Chart.

## D. Fix order
Shell and foundations → Today → Trackers and skills → Money → Food → Tasks and Calendar → Notes and Diary → Progress and Review → Settings.

## E. Needs a backend or product decision
- PH food dataset licensing (FNRI PhilFCT), see PLAN.md §7.
- Year in review snapshot job (`period_reviews`) and when it runs.
- Decided 2026-12-25: no quests or challenges; XP only from the user's own goals. Year goals are checklists with size-based XP (Small +100, Medium +300, Big +750, +20 per step).
- Decided 2026-12-25 (see PLAN.md): XP amounts, rest-day rules, diary backfill without XP, loan payment as one expense, money shown in review but hidden in the share image.
