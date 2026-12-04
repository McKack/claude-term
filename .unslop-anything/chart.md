# Chart

Stack: Tauri 2 (Rust), UI in vanilla JS, HTML and CSS with no build step (ui/), system WebView (WebView2 on Windows)
Platforms: desktop web app in a native window: Windows first, also macOS and Linux. No phone, no browser site (site/ is the landing page, a separate scope)
Visits: on

## Top tasks
1. Ask Pubbi to build or change a website, app or game, and follow the work in the chat (simple chat view, opened from Home)
2. Connect accounts and services (AI providers, GitHub, Supabase, Stripe...) through controls Pubbi hands over in the chat
3. Read and change the code in the Edit view (files, editor, terminal) for those who like to work that way

## Users and context
Makers at a desk building with AI, from first-timers who never set up a developer account to developers. The app should feel cozy and organic, less technical; fewer clicks, everything automated.

## Master reference
.unslop-anything/master/master.png (light above, dark below) and master/light.html: locked in by the user 2026-12-04. Every UI change is checked against it.

## Brand
- Color: cream #faf2e5 / plum-black #1c1920 surfaces, ink primary buttons (#1a1a1a light, #f3ece2 dark); Pubbi pink #f66994 (accent #c93f74 light) for what needs you (soft card #f7d3e8 / #4a2a3c) and done ticks; your orange #e8894a, your bubble #f6dfcb / #45332a
- Type: Rubik (headings, names) and Nunito Sans (text), self-hosted in ui/fonts (SIL OFL); serif and mono stay user options; the terminal and Edit view use ui-monospace
- Keep: Pubbi the character, round, in the other theme's colours (plum-black with cream eyes on light, cream with plum eyes on dark), floating hands, an uneven wobbling blob while he works; the app icon is the plum-black one; thick rounded "cozy" buttons from Home, being spread to the rest of the app; the terminal look of the Edit view (TUI style); themes, accents, tint, corner and font picks are user settings, not tells
- Style: own (warm paper, thick pill buttons, quiet chrome, one pink bright spot), from the master, 2026-12-04. Component inventory from beautifului.dev (React only, so rebuilt in Pubbi's CSS)

## Accepted
- hamburger: the header panels menu (Tasks, Build, Agents, GitHub, Code, Browser) behind one button on a desktop window, asked for by the user, 2026-12-01

## Off limits
- archive/: frozen old prototypes
- Third-party pages inside the Browser tab: not the app's UI
