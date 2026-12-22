# Design System: School Management System (SMS Portal)
**Project ID:** sms-portal-web

## 1. Direction
**A bright, colourful modern SaaS dashboard.** A cool lavender-blue canvas, crisp white rounded cards with soft blue shadows, a vivid blue gradient for primary actions and active navigation, multicolour line icons in pastel circular tiles, pastel wave flourishes and multicolour charts. The portal should feel optimistic, clear and energetic — a workspace staff are glad to open every morning.

- **Product:** School management portal for Ethiopian college staff — admissions, registrar records, teaching, assessments and finance.
- **Roles in the app:** Administrator, Registrar, Teacher, Accountant. There is no student dashboard role; students use the public portals (registration, monthly payment, assessment and quiz).
- **Moments:** The sign-in 3D student scene, and the role dashboards as bright data pages led by colourful charts.
- **Signature:** A small orange gradient "tassel tick" (`4px × 14px`, `#fbb43d → #f97316`) before section labels, the blue gradient active navigation pill, and pastel SVG waves tucked into cards and the sidebar footer.

## 2. Color Palette & Roles
- **Canvas `#F3F6FD` (`paper`):** Cool lavender-blue page background with soft radial glows (blue top-right, violet bottom-left, warm peach bottom-centre). Secondary wells use `#F8FAFF` (`paper-2`).
- **Surface white `#FFFFFF`:** Cards, sidebar, modals and form panels. `glass-header` is a translucent white top bar (`rgba(255,255,255,0.88)` + blur).
- **Hairline `#E6ECF8` (`line`) / strong `#D5DEF0` (`line-strong`):** One-pixel structural borders.
- **Ink `#0F172A`:** Headlines, primary copy and large figures.
- **Ink soft `#475569`:** Body copy, labels and secondary text.
- **Muted `#7C8AA5`:** Hints, captions, axis ticks and metadata.
- **Brand blue ramp (`brand-50 … brand-900`):** `#EEF4FF`, `#DBE7FF`, `#BDD3FF`, `#93B4FF`, `#6090FF`, **`#3B76FF` (500)**, **`#2563EB` (600)**, `#1D4ED8` (700), `#1E40AF`, `#1E3A8A`. The signature gradient (`brand-gradient`) is `135deg, #3b82f6 → #2563eb 55% → #1d4ed8`; gradient headline accent (`text-brand-gradient`) is `92deg, #2f7bff → #5b5bf6`.
- **Accents:** Emerald `#16A35D` (positive), amber `#F59E0B` (pending / warning), coral `#F04438` (danger / overdue), violet `#8B5CF6` (waived / category), sky `#0EA5E9`, cyan `#06B6D4`, pink `#EC4899`, orange `#F97316`, indigo `#6366F1`, teal `#14B8A6`.
- **Tone system (`client/src/lib/tones.js`):** Eight named tones — `brand`, `green`, `violet`, `amber`, `sky`, `rose`, `teal`, `slate` — each with a pastel icon `tile`, `soft` surface, `dot`, solid `hex` and two `wave` colours. `toneFor(seed)` hashes a label to a cycling tone, `TONE_ALIAS` maps legacy names (`indigo → brand`, `emerald → green`), and `NAV_HUES` supplies the per-row sidebar icon colours.
- **Legacy palette remap:** `client/src/index.css` remaps the Tailwind `slate / gray / zinc / indigo / blue / sky / cyan / emerald / green / teal / amber / yellow / orange / rose / red / violet / purple / fuchsia / pink` scales onto this vivid system, so older screens recolour consistently without per-class rewrites.
- **Tints:** Status pills use low-chroma tinted surfaces with matching rings (`#e7fbf0 / #12824c`, `#fff5e6 / #b45f08`, `#fff0f1 / #d92d38`, `#f3efff / #6d28d9`, `#e9f7ff / #0369a1`), never saturated fills for status.

## 3. Typography
- **UI & Display — Plus Jakarta Sans (400–800, via Google Fonts):** Everything from body copy to page titles; headings are extra-bold with tight tracking (`-0.03em`). Sentence case, with the final word of page titles rendered in the blue-violet gradient.
- **Figures, IDs & codes — JetBrains Mono (400–600):** Tabular figures, IDs, percentages, receipt numbers and chart axis values.
- **Rules:** Sentence case everywhere — no uppercase tracked micro-labels. Figures use `font-variant-numeric: tabular-nums` (`tabular` class). Page titles `29px → 36px`; card titles `15px` bold; body `13.5px`; metadata `11–12px`.

## 4. Components
- **Cards (`glass`):** White surface, `1px` `line` border, `22px` radius, soft blue shadow (`0 1px 2px rgba(15,23,42,0.03), 0 18px 40px -26px rgba(37,99,235,0.38)`). `CardHeader` carries a `36px` circular tinted icon tile (auto-toned by title when no tone is given), title, subtitle and a right-aligned action. `StatCard` adds a coloured left accent bar, a bold figure, a dotted hint and a pastel two-layer SVG wave in the lower-right corner.
- **Page headers (`PageHeader`):** Orange tassel tick + eyebrow, a `48px` rounded-square tinted icon tile, two-tone title (last word in `text-brand-gradient`), subtitle and right-aligned actions. `TeacherPageHeader` and `RegistrarPageHeader` delegate to it.
- **Buttons:** Rounded (`10–14px`). Primary = `brand-gradient` with white text and a blue glow shadow; secondary/outline = white with hairline; ghost = ink-soft text on tinted hover; danger = flat coral. Heights `36 / 44 / 48px`.
- **Inputs:** `48px` height, rounded, white fill, hairline border, blue focus border and 2px blue focus ring. Password visibility toggle on the right; status icons in green/coral.
- **Badges:** Pill, `11px` semibold, tinted surface + hairline ring. `RoleBadge` maps Admin → brand, Registrar → success, Teacher → violet, Accountant → warning.
- **Navigation rows:** Every sidebar icon carries its own colour (`NAV_HUES`); the active item is a white-on-`brand-gradient` pill with a blue glow shadow, others are ink-soft on soft blue hover. Collapsed mode keeps the coloured icons and a compact avatar/sign-out rail.
- **Charts (`client/src/components/charts/`):** One palette (`palette.js`), one tooltip style, `ChartEmpty` / `ChartSkeleton` states and `Legend` / `LegendRows` helpers. `ChartCard` wraps charts in the same white card with a circular tinted icon tile.
  - **Series order (`SERIES`):** cobalt `#2563EB`, cyan `#06B6D4`, teal `#10B981`, plum `#8B5CF6`, gold `#F59E0B`, coral `#F43F5E`, pink `#EC4899`, indigo `#6366F1`.
  - Recharts: composed bars + line, grouped bars, stacked bars, radar. Custom SVG: donut, 270° radial gauge, stacked share bar, horizontal bars, bullet bars, radial mini-arc rows, stage bars, semi-circular fan, bubble/scatter, treemap, two-ring sunburst and calendar heatmap. Grid lines are faint (`#EEF2FB`), axes muted, sentence-case labels.
- **Motion:** One short rise on page enter, chart draw-in on mount, quiet hover lift/brightness states. Nothing loops or pulses except the loading skeleton. All animation is disabled under `prefers-reduced-motion`, including the 3D scene.

## 5. Layout & Signature Screens
- **Login / auth split (`AuthLayout`):** On desktop, a large white rounded card (`26px`) sits on the lavender canvas. The left showcase panel is a soft blue-lavender gradient with pastel blobs, SVG waves and the brand row, holding a React Three Fiber scene of a student in a cobalt gown and graduation cap with a gold tassel (books, pencil, ring and floating primitives; pointer parallax; static under reduced motion), the two-tone headline and four colour-dotted role chips. The right column holds the form in a `400px` measure with privacy/terms links. On mobile the showcase stacks above the form. Forgot-password, verify-email and reset flows share the same layout and gradient primary buttons.
- **Workspace shell (`AppShell`):** Fixed white sidebar (`256px`, collapsible to `80px`) with hairline border, brand row, coloured nav rows, and a pastel-wave footer holding a white user card (avatar, name, email, role badge) and a gradient Sign out button. Sticky translucent `glass-header` top bar with Back, global search (`Ctrl K`), Jump-to, notification bell and avatar menu. Content sits on the lavender canvas up to `1440px` with breadcrumbs.
- **Dashboard grids:** `12`-column grids with `20px` gutters; hero chart spans 8 columns beside a 4-column summary chart; supporting charts in 4/4/4 or 5/4/3 splits. Every role dashboard carries at least seven chart cards, all derived from live endpoint fields.
  - **Admin:** daily activity combo (bars + average line), staff-by-role donut, account status bar, activity-by-area bars, session presence gauge, device fan, activity heatmap, recent activity list.
  - **Teacher:** class enrollment/assessment combo, assessment-status donut, class-size treemap, enrollment-vs-assessments bubble chart, submission gauge, per-class assessment pipeline (stacked bars), recent attendance mini-arcs, recent sheet status fan.
  - **Registrar:** department performance combo, grade-band sunburst, programme treemap, level bars, qualification donut, offering velocity grouped bars, records-coverage radar (derived ratios only), assessment component mini-arcs, graduation pipeline.
  - **Finance:** 13-month collection combo (bars + cumulative line), collection-rate gauge, charge-status donut, programme settlement arcs, payment-method fan, department bullet bars, largest outstanding balances bars, cycle-status share bar.
- **Analytics pages:** Admin analytics (white hero card with two-tone headline, sign-in health gauge, pastel stat tiles, rhythm chart, staff donut, activity field heatmap, signals list), Registrar analytics (filter bar, stat row, grade distribution chart beside a blue gradient leading-students card, department/programme/batch ledgers, term bars) and Finance analytics (KPI row, range switcher, ten chart cards with PNG export) all follow the same white-card-on-lavender language.
- **Public portals & quiz pages:** Registration portal, monthly payment portal + receipt, application tracking, public assessment desk, public quiz portal, public verification and maintenance share the lavender canvas, gradient headers/buttons, white glass cards and pastel icon tiles. Assessment and quiz pages keep their device/exam-lock states, but overlays and security modals are light glass panels with tinted icon tiles rather than dark screens.
- **Spacing:** 4px grid (`gap-4`/`gap-5` between cards, `20–24px` card padding). Aligned columns; no centered text blocks in dashboards.
- **Data honesty:** No invented metrics, splits or benchmark scores. If an endpoint does not provide a figure, the card shows a graceful empty state.
- **Responsive discipline:** Charts and grids collapse cleanly to one or two columns; tables scroll inside cards; examination screens remain locked to desktop/laptop classification.
