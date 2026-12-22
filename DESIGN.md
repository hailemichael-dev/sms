# Design System: School Management System (SMS Portal)
**Project ID:** sms-portal-web

## 1. Direction
**A well-kept registrar's office at morning.** Ink on cream paper, library shelves, brass fittings, and the cobalt-and-gold school emblem. The portal should feel exact, scholarly, and quietly warm — a place where records are kept carefully and numbers can be trusted.

- **Product:** School management portal for Ethiopian college staff — admissions, registrar records, teaching, assessments and finance.
- **Roles in the app:** Administrator, Registrar, Teacher, Accountant. There is no student dashboard role; students use the public portals (registration, monthly payment, assessment and quiz).
- **Moments:** The sign-in 3D student scene, and the role dashboards as editorial data pages led by charts.
- **Signature:** A small gold "tassel tick" (`3px × 14px`, `#E3A008`) before section labels, echoing the graduation cap.

## 2. Color Palette & Roles
- **Warm paper canvas `#F4F1EA`:** Flat page background behind every workspace; the login sits on a slightly deeper `#EBE6DB` backdrop so the white card reads clearly.
- **Surface white `#FFFFFF`:** Cards, forms, sidebar and modals.
- **Recessed paper `#FAF8F3`:** Secondary wells, table headers, inactive tabs, empty-state fills.
- **Hairline `#E6E1D6` / strong hairline `#D6D0C2`:** One-pixel structural borders. Inputs and secondary buttons use the strong hairline.
- **Ink `#1A1C21`:** Headlines, primary copy and large figures.
- **Ink soft `#4C5059`:** Body copy, labels and secondary text.
- **Muted `#7C7F87`:** Hints, captions, axis ticks and metadata.
- **Cobalt `#1B49C8`** (pressed `#163CA6`): The single accent — primary buttons, active navigation, focus rings, lead chart series and links. Derived from the graduation cap in `icon_logo.png`.
- **Gold `#D99A00`** (deep `#C98A00`): Restrained secondary highlight — the tassel tick, comparison lines, pending states and one chart highlight. Never a background wash.
- **Data colours:** Teal `#0E7C72` (positive / completed), Coral `#C8553D` (overdue / failed / destructive), Plum `#6B4EA8` (waived / category), stone `#C9C2B4` (neutral remainder). Cobalt leads; everything else is a quieter supporting hue.
- **Tints:** Status pills use low-chroma tinted surfaces with matching hairline rings — never saturated fills.

## 3. Typography
- **UI — Manrope (400–700, via Google Fonts):** Body copy, labels, buttons, tables, chart ticks.
- **Display — Fraunces (500–600):** Page titles and the login headline only. Optical sizing on; sentence case, tight tracking (`-0.02em`).
- **Figures & IDs — JetBrains Mono (400–600):** Tabular figures, IDs, percentages and axis values in charts.
- **Rules:** Sentence case everywhere — no uppercase tracked micro-labels. Figures use `font-variant-numeric: tabular-nums` (`tabular` class). Page titles `28px → 34px`; card titles `15px` semibold; body `13.5px`; metadata `11–12px`.

## 4. Components
- **Cards:** White surface, `1px` hairline, `20px` radius, a quiet shadow (`0 1px 2px rgba(26,28,33,0.03), 0 10px 28px -24px rgba(26,28,33,0.22)`). `CardHeader` carries an optional 32px icon tile, title, subtitle and a right-aligned action. No hover lift.
- **Buttons:** `10–12px` radius, semibold. Primary = solid cobalt with white text; secondary/outline = white with strong hairline; ghost = ink-soft text on hover tint; danger = flat coral. Heights `36 / 44 / 48px`.
- **Inputs:** `48px` height, `12px` radius, white fill, strong hairline border, cobalt focus border and 2px cobalt focus ring. Password visibility toggle on the right; status icons in teal/coral.
- **Stat cards:** A muted label, a large tabular figure, and one contextual line marked with a small semantic dot. Icons are quiet (`muted`), 16px, stroke 1.5.
- **Badges:** Pill, `11px` semibold, tinted surface + hairline ring (neutral, brand, success, warning, danger).
- **Charts:** All live in `client/src/components/charts/` and share one palette, one tooltip style, `ChartEmpty` / `ChartSkeleton` states and `Legend` / `LegendRows` helpers.
  - Recharts: composed bars + line, grouped bars, stacked bars, radar.
  - Custom SVG: donut, 270° radial gauge, stacked share bar, horizontal bars, bullet bars, radial mini-arc rows, stage bars, semi-circular fan, bubble/scatter, treemap, two-ring sunburst and calendar heatmap.
  - Lead series in cobalt; comparison series in gold, teal or stone. Thin grid lines, no chart junk, sentence-case labels.
- **Motion:** One short rise on page enter, chart draw-in on mount, quiet hover states. Nothing loops or pulses except the loading skeleton. All animation is disabled under `prefers-reduced-motion`, including the 3D scene.

## 5. Layout & Signature Screens
- **Login / auth split (`AuthLayout`):** On desktop, a large white rounded card (`26px`) sits on the `#EBE6DB` backdrop with a soft neutral gradient inside the left showcase panel. The left panel holds the brand row, a React Three Fiber scene of a student in a cobalt gown and graduation cap with a gold tassel (books, pencil, ring and floating primitives; pointer parallax; static under reduced motion), and the editorial caption. The right column holds the form in a `400px` measure with privacy/terms links. On mobile the showcase stacks above the form.
- **Workspace shell:** Fixed white sidebar (`256px`, collapsible to `80px`) with hairline border; sticky top bar; content on warm paper canvas up to `1440px` wide with a `Breadcrumbs` row. Navigation active state is solid cobalt; all other items are ink-soft on paper hover.
- **Dashboard grids:** `12`-column grids with `20px` gutters; hero chart spans 8 columns beside a 4-column summary chart; supporting charts in 4/4/4 or 5/4/3 splits. Every role dashboard carries at least seven chart cards, all derived from live endpoint fields.
  - **Admin:** daily activity combo (bars + average line), staff-by-role donut, account status bar, activity-by-area bars, session presence gauge, device fan, activity heatmap, recent activity list.
  - **Teacher:** class enrollment/assessment combo, assessment-status donut, class-size treemap, enrollment-vs-assessments bubble chart, submission gauge, per-class assessment pipeline (stacked bars), recent attendance mini-arcs, recent sheet status fan.
  - **Registrar:** department performance combo, grade-band sunburst, programme treemap, level bars, qualification donut, offering velocity grouped bars, records-coverage radar (derived ratios only), assessment component mini-arcs, graduation pipeline.
  - **Finance:** 13-month collection combo (bars + cumulative line), collection-rate gauge, charge-status donut, programme settlement arcs, payment-method fan, department bullet bars, largest outstanding balances bars, cycle-status share bar.
- **Spacing:** 4px grid (`gap-4`/`gap-5` between cards, `20–24px` card padding). Aligned columns; no centered text blocks in dashboards.
- **Data honesty:** No invented metrics, splits or benchmark scores. If an endpoint does not provide a figure, the card shows a graceful empty state.
- **Responsive discipline:** Charts and grids collapse cleanly to one or two columns; tables scroll inside cards; examination screens remain locked to desktop/laptop classification.
