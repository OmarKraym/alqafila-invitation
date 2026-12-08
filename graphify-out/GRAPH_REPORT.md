# Graph Report - alqafila-invitation  (2026-12-08)

## Corpus Check
- Corpus is ~9,701 words - fits in a single context window. You may not need a graph.

## Summary
- 151 nodes · 201 edges · 10 communities
- Extraction: 89% EXTRACTED · 11% INFERRED · 0% AMBIGUOUS · INFERRED: 22 edges (avg confidence: 0.83)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Brand Logo Assets
- Content and Test Fixtures
- Page Renderer Components
- Dependencies
- Blender Bearing Render
- Product Concept and Rationale
- Screen Navigation
- Fit Acceptance Test
- Build and Content Pipeline
- npm Scripts

## God Nodes (most connected - your core abstractions)
1. `esc()` - 10 edges
2. `plate()` - 9 edges
3. `scripts` - 7 edges
4. `invitationScreen()` - 7 edges
5. `historyScreen()` - 7 edges
6. `Screen-fit Test (Playwright + headless Chrome)` - 7 edges
7. `Photoreal Chrome Ball Bearing Render (hero visual)` - 7 edges
8. `renderPage()` - 6 edges
9. `checkFit()` - 6 edges
10. `Al-Qafila Full Logo Lockup (emblem + bilingual wordmark)` - 6 edges

## Surprising Connections (you probably didn't know these)
- `main.js Progressive Enhancements (focus, wheel step, snap loosening)` --references--> `checkFit()`  [INFERRED]
  README.md → src/main.js
- `logo()` --references--> `Al-Qafila Full Logo Lockup (emblem + bilingual wordmark)`  [INFERRED]
  src/render/page.js → public/assets/alqafila-logo.webp
- `Build-Time HTML Rendering (vite.config.js + page.js)` --references--> `renderPage()`  [INFERRED]
  README.md → src/render/page.js
- `Screen-fit Test (Playwright + headless Chrome)` --references--> `checkFit()`  [INFERRED]
  TEST-REPORT.md → tests/fit.test.mjs
- `steel_material()` --conceptually_related_to--> `Photoreal Chrome Ball Bearing Render (hero visual)`  [INFERRED]
  tools/bearing/render.py → public/assets/bearing-600.webp

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Content → Build-time Render → Static Page** — readme_content_js, readme_confirmed_flag, readme_build_time_rendering, index_app_placeholder, readme_static_dist [INFERRED 0.80]
- **Engraved Bearing Production** — readme_bearing_render_pipeline, readme_chrome_arabic_shaping_rationale, readme_engraved_bearing, test_report_reduce_bearing_first [INFERRED 0.75]
- **Screen-fit Verification Suite** — test_report_screen_fit_test, test_report_viewport_matrix, test_report_fit_checks, test_report_navigation_checks, test_report_browser_bar_simulation, test_report_text_zoom_160 [EXTRACTED 1.00]
- **Q-diamond emblem reused across logo, standalone asset, inner-ring mask and bearing render** — public_assets_alqafila_logo_emblem, public_assets_alqafila_emblem_mark, tools_bearing_out_engraving_inner_emblem_mask, public_assets_bearing_600_inner_ring_emblem [INFERRED 0.85]
- **Bearing branding pipeline: engraving masks -> steel material render -> exported hero image** — tools_bearing_out_engraving_outer_polar_texture, tools_bearing_out_engraving_inner_emblem_mask, public_assets_bearing_600_hero_render [INFERRED 0.80]
- **Bearing render responsive size set (600/1200/1800)** — public_assets_bearing_600_hero_render, public_assets_bearing_1200_size_variant, public_assets_bearing_1800_size_variant [EXTRACTED 1.00]

## Communities (10 total, 0 thin omitted)

### Community 0 - "Brand Logo Assets"
Cohesion: 0.09
Nodes (17): Isolated Emblem Asset (transparent-background Q diamond), Arabic Wordmark شركة القافلة (bronze, geometric Kufi-style), Brand Palette: Bronze/Tan + Deep Navy, Logo Emblem: Nested Diamond 'Q' Mark (bronze/tan stripes), Latin Wordmark AL-QAFILA CO. (J.S.C) (navy serif, wide tracking), Al-Qafila Full Logo Lockup (emblem + bilingual wordmark), Bearing Render 1200px Variant, Bearing Render 1800px Variant (+9 more)

### Community 1 - "Content and Test Fixtures"
Cohesion: 0.13
Nodes (11): renderTitle(), c, c, drawPart(), fonts, here, job, measure() (+3 more)

### Community 2 - "Page Renderer Components"
Cohesion: 0.26
Nodes (19): bi(), biInline(), datesHtml(), draftAttr(), esc(), formatDates(), historyScreen(), ICONS (+11 more)

### Community 3 - "Dependencies"
Cohesion: 0.14
Nodes (16): dependencies, @fontsource-variable/alexandria@^5.3.1, @fontsource-variable/archivo@^5.3.1, description, devDependencies, playwright-core@^1.63.0, vite@^8.4.2, name (+8 more)

### Community 4 - "Blender Bearing Render"
Cohesion: 0.17
Nodes (4): lathe(), principled(), simple_material(), steel_material()

### Community 5 - "Product Concept and Rationale"
Cohesion: 0.17
Nodes (15): Al-Qafila Exhibition Invitation, Bearing Render Pipeline (engraving → emblem mask → render → export), Rationale: Chrome Shapes Arabic so Letters Stay Joined, Logo Clean-up Tool (tools/clean_logo.py), Screen 2: Company History (1994 anchor), Engraved Photo-real Bearing (Blender Cycles), Screen 1: Invitation Details, 1 Milestone = Editorial 1994; 2+ = Timeline (+7 more)

### Community 6 - "Screen Navigation"
Cohesion: 0.15
Nodes (12): Native CSS Scroll Snapping, Labeled Screen Navigation Control, main.js Progressive Enhancements (focus, wheel step, snap loosening), reduceMotion, ro, screens, Browser-bar Simulation (+80/+50 px), Fit Checks (2x height, no overflow/overlap/clipping, min 12px) (+4 more)

### Community 7 - "Fit Acceptance Test"
Cohesion: 0.19
Nodes (9): bad, checkFit(), fail(), inspectPage(), inspectScreen(), pass(), results, SIZES (+1 more)

### Community 8 - "Build and Content Pipeline"
Cohesion: 0.17
Nodes (12): <!--app--> / <!--title--> Build Placeholders, index.html Template Shell, Arabic-first RTL Document (lang=ar dir=rtl), Build-Time HTML Rendering (vite.config.js + page.js), confirmed Flag Gating Unofficial Fields, src/content.js Single Editable Content File, Dev Preview vs Public Build, View Map Link Rule (official + confirmed mapUrl) (+4 more)

### Community 9 - "npm Scripts"
Cohesion: 0.29
Nodes (7): scripts, build, build:test, build:test-timeline, dev, preview, test:fit

## Ambiguous Edges - Review These
- `Rationale: Chrome Shapes Arabic so Letters Stay Joined` → `Screen-fit Test (Playwright + headless Chrome)`  [AMBIGUOUS]
  README.md · relation: semantically_similar_to

## Knowledge Gaps
- **12 isolated node(s):** `Store Value Once; {ar, en} Only When It Differs`, `View Map Link Rule (official + confirmed mapUrl)`, `Rationale: Text Shows Without JavaScript`, `Self-hosted Fonts: Alexandria (AR) + Archivo (EN)` (+7 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 58 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vite` connect `Dependencies` to `Content and Test Fixtures`, `Fit Acceptance Test`?**
  _High betweenness centrality (0.098) - this node is a cross-community bridge._
- **What connects `Store Value Once; {ar, en} Only When It Differs`, `View Map Link Rule (official + confirmed mapUrl)` to the rest of the system?**
  _12 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Brand Logo Assets` be split into smaller, more focused modules?**
  _Cohesion score 0.07971014492753623 - nodes in this community are weakly interconnected._
- **Why does `playwright-core` connect `Dependencies` to `Content and Test Fixtures`, `Fit Acceptance Test`?**
  _High betweenness centrality (0.051) - this node is a cross-community bridge._
- **Should `Content and Test Fixtures` be split into smaller, more focused modules?**
  _Cohesion score 0.13071895424836602 - nodes in this community are weakly interconnected._
- **Why does `scripts` connect `npm Scripts` to `Dependencies`?**
  _High betweenness centrality (0.038) - this node is a cross-community bridge._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `Rationale: Chrome Shapes Arabic so Letters Stay Joined` and `Screen-fit Test (Playwright + headless Chrome)`?**
  _Edge tagged AMBIGUOUS (relation: semantically_similar_to) - confidence is low._