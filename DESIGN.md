# DESIGN.md: Nara Coffe Attendance

> Reading this as: Mobile-first PWA employee attendance app for 3 baristas/staff and 1 owner at Nara Coffe, in a warm native-mobile HRIS style (deep forest green header, floating white attendance card, warm cream canvas, coffee-brown accents), dial ENERGY 2 / RHYTHM 3 / MOTION 2.

## Brand Identity
- **Name:** Nara Coffe
- **Logo:** `public/logo.png` (circular white emblem with deep forest green ring and bright leaf-green coffee bean mark).
- **Audience:** 3 shop employees (daily fast clock-in/clock-out on personal phones), 1 shop owner (daily mobile presence check, monthly hours recap, kasbon/leave approval, shift & GPS radius settings), and 1 superadmin (full-width desktop admin console for deeper analytics, account & session security, notification integrations, backups, storage retention, and audit logs).
- **Tone:** Warm, calm, direct, practical. No corporate jargon, no buzzwords, no decorative emoji.

## Dials
- **Dial:** `ENERGY 2 / RHYTHM 3 / MOTION 2`
- **ENERGY 2 (Balanced Native App):** Deep Nara Forest Green branded curved header (`#0E6B21` to `#094A16`) with an overlapping floating attendance card so it immediately feels like a real Android/iOS attendance app, not a plain web form.
- **RHYTHM 3 (Varied Compositions):** Distinct visual zones on each screen: rich branded hero banner, elevated floating clock-in card with tactile circular/prominent action button, 7-day weekly attendance calendar strip, 4-tile quick action grid, and ledger-style daily log.
- **MOTION 2 (Functional transitions):** Native-feeling sheet slide-up, tactile button press feedback (`scale(0.97)`), and smooth status transitions; all disabled under `prefers-reduced-motion: reduce`.

## Color Palette (3 Core + 1 Accent, WCAG AA Verified)
- **Canvas (Warm Cream):** `#F7F3EC` (soft warm paper tone, reduces glare on mobile screens).
- **Surface (Pure White):** `#FFFFFF` (matches the white core of the Nara Coffe emblem; lifts actionable cards cleanly from the cream canvas).
- **Ink Primary (Dark Espresso):** `#231A14` (15.44:1 on cream; warm alternative to cold black).
- **Ink Secondary (Dark Roast):** `#5C4D42` (7.32:1 on cream, 8.09:1 on white).
- **Primary Brand (Nara Forest Green):** `#0E6B21` (6.68:1 with white text; pulled directly from the logo ring and lettering; reserved for primary CTA and active navigation state).
- **Primary Brand Hover/Pressed:** `#0A5319`
- **Coffee Accent (Roasted Caramel):** `#7A4B2A` (7.32:1 on white; used sparingly for shift time badges, owner summary highlights, and receipt-style dividers).
- **Control Border:** `#8A7B6E` (non-text contrast >= 3:1 on white).
- **Subtle Surface / Divider:** `#EFE9DF` / `#DDD4C7`.
- **Semantic Error (Outside Radius / Alert):** `#B42318` on `#FEF3F2` (6.05:1).
- **Semantic Success (Inside Radius / Present):** `#0E6B21` on `#ECFDF3`.

## Typography
- **Display / Brand Voice:** `Fraunces` (optical serif) used strictly for the Nara Coffe header greeting and large live clock/status title to give warm coffee-house character.
- **UI / Body / Tabular Numerals:** `Plus Jakarta Sans` with `font-variant-numeric: tabular-nums` for clock times, GPS distances, and attendance logs so numbers never jitter and stay crisp on small screens.

## Identity Motif & Layout Rules
- **Identity Motif:** Warm cream canvas with crisp white cards, a subtle coffee-ticket dashed divider inside shift summaries, and the circular Nara Coffe emblem anchored in the top bar.
- **Radius Scale:** `16px` for primary cards and bottom sheets, `12px` for primary action buttons and inputs, `8px` for compact status tags (no blanket pill-shaping).
- **Elevation:** Flat by default with `1px solid #DDD4C7`; shadow used only on the fixed bottom navigation bar and active bottom sheet to mark real z-axis elevation.
- **Mobile Native Shell:**
  - Full `100dvh` viewport with `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`.
  - Fixed bottom navigation bar (3 destinations per role) with reserved bottom scroll padding so content is never covered.
  - On desktop/tablet viewports, centers cleanly inside a responsive mobile-app container (with an optional clear role switcher in the top bar for testing Owner vs. Employee).
  - Minimum `44x44px` touch targets with clear spacing between adjacent controls.
- **Desktop Superadmin Console:**
  - Full-width layout (`min-h-[100dvh]`) using the same warm cream canvas (`#F7F3EC`), crisp white panels (`#FFFFFF`), and deep espresso sidebar (`#231A14`) with Nara Forest Green (`#0E6B21`) active state.
  - Collapses cleanly into a slide-over drawer with a labeled `Menu` button on tablet/mobile viewports.
- **Honest Data (R-17, R-23, R-38):**
  - Default profiles use honest editable labels (`Karyawan 1`, `Karyawan 2`, `Karyawan 3`, `Owner`), never invented realistic names.
  - Attendance logs start empty with a clear empty state explaining how to record the first clock-in, and persist locally in `localStorage`.
