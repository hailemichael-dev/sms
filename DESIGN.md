# Design System: School Management System (SMS Portal)
**Project ID:** sms-portal-web

## 1. Visual Theme & Atmosphere
An institutional, disciplined, and uncluttered academic workspace engineered for clarity across five roles: Administrator, Teacher, Registrar, Accountant, and Student. The atmosphere is **airy, authoritative, and utilitarian**—anchored in crisp light surfaces, disciplined one-pixel structural borders, and flat solid color accents drawn directly from the official collegiate emblem (`icon_logo.png`). Zero decorative gradients, zero glowing blur orbs, and zero glassmorphism washouts are used anywhere in the application. Every pixel earns its space by separating hierarchy, status, and primary action cleanly.

## 2. Color Palette & Roles
* **Collegiate Cobalt Blue (#0A46C2):** Primary action color used for solid submit buttons, active navigation indicators, progress bars, focused input rings, and primary links. Hover state deepens to **Pressed Cobalt (#08369A)** and active press settles on **Deep Royal Blue (#072C7D)**.
* **Academic Midnight Navy (#0B1F4B):** Authoritative structural dark surface used for the sign-in showcase panel, high-contrast portal headers, and crisp primary wordmarks where dark anchoring is needed.
* **Emblem Gold (#F5B301):** Restrained institutional accent lifted from the graduation tassel in `icon_logo.png`. Reserved sparingly for thin divider rules, active emblem highlights, and top-rank indicators. Never used as a broad background wash.
* **Soft Slate Canvas (#F4F6FA):** Flat, cool-neutral page canvas beneath all dashboards, tables, and public portals, giving pure white cards clean separation without heavy shadows.
* **Pure Crisp White (#FFFFFF):** Primary container surface for cards, tables, modals, form panels, sidebars, and examination sheets.
* **Whisper Gray Well (#F8FAFC):** Subtle recessed surface for secondary table headers, drag-and-drop source banks, read-only automatic mark cells, and empty-state wells.
* **Hairline Steel Border (#DDE3EE):** Crisp one-pixel structural divider framing cards, inputs, modals, and data tables.
* **Deep Ink Slate (#0F172A):** Primary headline and high-emphasis body copy for maximum legibility.
* **Muted Steel Text (#475569):** Secondary labels, descriptions, table subtitles, and metadata.
* **Quiet Ash Text (#64748B):** Helper hints, timestamps, placeholders, and footer links.
* **Academic Emerald (#047857) / Mint Surface (#ECFDF5):** Positive outcomes, live exam badges, passed results, verified emails, and active sessions.
* **Warning Amber (#B45309) / Cream Surface (#FFFBEB):** Scheduled states, security advisories, partial marks, and pending verifications.
* **Alert Crimson (#BE123C) / Blush Surface (#FFF1F2):** Failed checks, destructive confirmations, security locks, and device-limit warnings.

## 3. Typography Rules
* **Primary Typeface:** Clean humanist sans-serif stack (`"Segoe UI"`, system UI, Roboto, Helvetica, Arial) tuned for crisp tabular rendering across Windows desktops, laptops, and exam terminals.
* **Monospace Typeface:** `"Cascadia Mono"`, Consolas, monospace exclusively for Student IDs, course codes, quiz URL slugs, 6-digit verification codes, and countdown timers.
* **Weight Hierarchy:** Page titles use bold (700) with tight negative letter-spacing (`-0.025em`); section headings use semibold (600); body copy stays regular (400) at comfortable line height (`1.5`); micro-labels and table headers use uppercase bold (700) with generous tracking (`0.06em`–`0.12em`).
* **Numerical Discipline:** Scores, percentages, credit hours, financial balances, and exam timers apply `tabular-nums` so columns remain rock-steady during live updates.

## 4. Component Stylings
* **Buttons:** Gently rounded corners (8px for compact actions, 10px–12px for standard and full-width actions). Primary buttons are **flat solid Collegiate Cobalt Blue (#0A46C2)** with crisp white text and zero gradients; Secondary buttons use Pure Crisp White (#FFFFFF) with a one-pixel Hairline Steel Border (#DDE3EE); Danger buttons use flat solid Alert Crimson (#BE123C). Subtle hover darkening replaces glowing shadows or brightness filters.
* **Cards/Containers:** Generously rounded outer panels (16px–20px) on pure white (#FFFFFF) framed by a sharp one-pixel border (#DDE3EE) and whisper-soft ambient elevation (`0 1px 2px rgba(15, 23, 42, 0.04)`). Zero backdrop blur, zero translucent milky fills, zero gradient banners.
* **Inputs/Forms:** Generously tall touch-and-mouse-friendly controls (44px–48px) with one-pixel Hairline Steel Borders (#CBD5E1), crisp white interiors (#FFFFFF), subtle slate hover states, and a clean 2px Collegiate Cobalt Blue (#0A46C2) focus outline.
* **Status Badges:** Compact pill-shaped indicators pairing muted semantic tints with high-contrast text and a single solid 6px status dot.
* **Modals & Security Overlays:** Fullscreen dim slate backdrop (`rgba(11, 31, 75, 0.65)`) centering a sharp pure white card with a flat semantic top bar or crisp icon badge. Device-limit warnings display clean informational copy only—never exposing session termination controls for other active devices.
* **Drag-and-Drop Matching Controls:** Dual-column layout with crisp dashed drop slots in Column A (#F8FAFC) and solid tactile draggable cards in Column B (#FFFFFF). Assigned cards move cleanly into Column A slots and can be dragged right back into Column B (or moved to another slot) to change answers. No `<select>` dropdowns appear.

## 5. Layout Principles
* **Brand Mark Integration:** The official collegiate emblem (`/icon_logo.png`) appears crisply inside sidebars, top bars, auth panels, student portals, and browser favicons without gradient wrappers.
* **Authentication Split Layout:** Desktop sign-in, email verification, and password reset screens use an asymmetric two-column split: a solid **Academic Midnight Navy (#0B1F4B)** brand panel on the left displaying the emblem, institutional identity, thin Emblem Gold (#F5B301) divider, and calm capability notes; and a generous **Pure Crisp White (#FFFFFF)** form column on the right with clear progression links between Sign In, Forgot Password, Reset Password, and Email Verification. On narrow screens, the showcase condenses into a clean top bar above the form.
* **Workspace Shells:** Fixed white sidebars framed by a hairline right border (#DDE3EE) sit over the flat Soft Slate Canvas (#F4F6FA). Generous internal padding (24px–32px) and disciplined grid alignment keep high-density tables (gradebooks, ledgers, rankings, audit logs) breathable and scannable.
* **Responsive Discipline:** Tables scroll gracefully within bordered cards; examination screens stay strictly locked to desktop/laptop device classification without shrinking or distorting at 75%, 100%, or 125% zoom.
