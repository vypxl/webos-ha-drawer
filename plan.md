Project Specification: webOS Home Assistant Overlay Drawer

1. Goal
   A minimal, fast, standalone LG webOS app that opens as a transparent right-side drawer over whatever is currently on screen (Live TV, HDMI, streaming apps, or a launcher) to control Home Assistant lights, switches, scenes, climate, covers, and sensors.

Instead of maintaining a separate TV configuration format, the app reads a Home Assistant Lovelace dashboard directly over Home Assistant's WebSocket API, so all layout, ordering, naming, and entity choices are edited visually inside Home Assistant.

2. Architecture & Compatibility
   Package shape: A standard webOS web app ("type": "web") bundled in the same .ipk with a tiny webOS JS service (runs on webOS's built-in Node.js runtime; zero NDK or native cross-compilation required).
   The web app handles UI, remote/pointer input, and the live HA WebSocket connection.
   The JS service exists solely for the short-lived LAN QR pairing server, OAuth2 token exchange/refresh (avoiding browser CORS issues on /auth/token), and 0600 token persistence.
   Target & compatibility floor:
   Primary target: LG webOS 26 (rooted TV, triggered from a remote key via LG Input Hook or luna://com.webos.service.applicationManager/launch).
   Backward compatibility floor: Support older webOS releases only where there is zero performance or complexity tax — target webOS 6+ (Chromium 79) via Vite/esbuild build target (chrome79) and plain CommonJS in the JS service. Do not add polyfills or legacy layout workarounds for webOS 4–5 (Chromium 53–68).
   Window behavior (appinfo.json):
   "defaultWindowType": "overlay", "transparent": true, "noSplashOnLaunch": true.
   Close the overlay cleanly (window.close()) when pressing Back at root level and after a configurable idle timeout (required on webOS 26 / 11+, where the compositor allows only one mapped overlay at a time).
   Performance budget: Fast cold open (<300 ms), low RAM footprint (must not evict background streaming apps), and zero continuous animation or polling timers (strictly event-driven via WebSocket pushes and user input).
3. Onboarding, Auth & Settings
   Initial Setup (Phone QR + HA OAuth2)
   When unconfigured (or when re-pairing from Settings), the drawer displays a QR code pointing to a short-lived local HTTP server started by the bundled JS service on the TV's private LAN IPv4 address (http://<tv-ip>:<ephemeral-port>/pair?n=<random-nonce>).
   Scanning on a phone opens a minimal setup page asking for the Home Assistant URL (validating http:///https:// and rejecting credentials-in-URL).
   Submitting redirects the phone to HA's OAuth2 Authorization Code + PKCE (S256) flow (<ha-url>/auth/authorize with client_id = http://<tv-ip>:<port>/ and redirect_uri = http://<tv-ip>:<port>/auth/callback, verified with constant-time state matching).
   On callback, the JS service exchanges the authorization code for access_token + refresh_token (POST <ha-url>/auth/token), persists credentials with 0600 permissions outside plain UI prefs, and fetches available dashboards via lovelace/dashboards/list (including the default Overview at url_path: null).
   The phone displays the dashboard list; selecting one saves the chosen url_path, shuts down the ephemeral pairing server, and the TV drawer immediately loads the dashboard.
   The pairing server auto-expires after a short idle timeout (e.g., 5 minutes), rejects non-LAN peers, and never logs tokens.
   Ongoing Auth & On-TV Settings
   Access tokens are refreshed automatically via the JS service using refresh_token before expiry.
   An inconspicuous gear icon at the bottom of the drawer opens a compact on-TV Settings view inside the drawer allowing:
   Switch dashboard (live list from lovelace/dashboards/list).
   Idle auto-close timeout (e.g., Off / 30 s / 60 s / 120 s).
   Reconnect / Disconnect (revokes refresh token on disconnect and returns to QR setup).
4. Home Assistant Data & Card Support
   Fetch the selected dashboard via lovelace/config (url_path, or null for default).
   Extract every referenced entity_id and subscribe only to those entities via subscribe_entities.
   Execute actions (toggle, call-service / perform-action, brightness, volume, cover position, fan %, climate target temp, select options) via HA WebSocket call_service.
   First-Class: Bubble Card (custom:bubble-card)
   card_type: button:
   button_type: switch (default): toggle on OK; active state tinted (light RGB color unless use_accent_color: true).
   button_type: slider: inline fill bar for light brightness, volume, cover position, fan %, climate temp, or number/input_number.
   button_type: state: read-only tile honoring state_content (plus legacy show_state/show_attribute).
   button_type: name: label or action tile without a required entity.
   card_type: separator: section heading / divider.
   card_type: climate, cover, select: domain-appropriate controls (temp step, open/stop/close, option cycling).
   sub_button (flat lists and Bubble v3 main/bottom groups): rendered as compact focusable chips on the card.
   card_type: pop-up (inside vertical-stack with hash) & horizontal-buttons-stack: open nested sub-views inside the drawer (Back steps out one level).
   Standard metadata: name, icon (bundled SVG lookup for common mdi:* icons), show_name, show_icon, tap_action, hold_action.
   Standard HA Containers & Cards
   Containers: views, sections, grid, vertical-stack, horizontal-stack.
   Cards: tile, light, button, entities, glance, thermostat.
   Unknown custom cards: degrade gracefully to a basic tile if they specify an entity; otherwise skip silently.
   Out of Scope
   Executing HA's frontend SPA, third-party HACS JS runtimes, Bubble Modules, or JS-templated styles: CSS blocks.
   Launcher / home-screen replacement features.
5. UX & Navigation (Right-Side Drawer)
   Layout: Floating right-side drawer (~30–35% of 1920×1080 logical width, full height with overscan padding) over a fully transparent viewport.
   Visuals: Semi-opaque dark frosted glass (rgba(...) + subtle backdrop-filter: blur(...)) legible from 10 feet even when hardware/DRM video planes do not participate in CSS backdrop blur.
   Multi-view dashboards: When the selected dashboard has multiple views, render a glassy tab selector at the top of the drawer; switching tabs switches the active view smoothly.
   Bottom footer: Minimal, inconspicuous gear icon to open on-TV Settings (reachable by D-pad and pointer without visual clutter).
   Controls:
   D-pad (Up/Down/Left/Right): Deterministic focus navigation across the glassy tab selector, cards, sub-buttons, and the bottom gear icon (explicit edge clamping, no erratic spatial jumps).
   OK (Enter): Primary tap_action / toggle / run scene; hold OK runs hold_action.
   Sliders & steppers: CH+/CH- (and Left/Right when a slider is focused/engaged) steps brightness, volume, cover position, or target temperature with debounced service calls.
   Back (keyCode 461): Steps out of Settings or a Bubble pop-up sub-view first; at root, closes the overlay immediately.
   Magic Remote: Hover, click, and wheel scrolling work naturally alongside D-pad focus.
6. PC-First Development & Packaging Workflow
   The entire app—including the QR/OAuth pairing flow—must be developable and testable on a PC browser before deploying to a TV:

Dev server (localhost): Vite dev server for the UI paired with the same Node.js pairing/auth module running locally (mocking the Luna service bridge), so the full phone QR → HA OAuth → dashboard selection → live WebSocket control flow can be tested against a real Home Assistant instance on the LAN.
Offline fixture mode: Load captured lovelace/config + subscribe_entities JSON snapshots for offline UI work and automated tests without toggling real devices.
TV Simulator shell (dev-only): Renders the transparent right-side drawer over a 1920×1080 toggleable mock video/still backdrop (light/dark/high-contrast) and maps keyboard keys to webOS remote codes (Arrows, Enter, Escape/Backspace → 461, PageUp/PageDown → CH+/CH-).
Packaging: Single build script outputs the chrome79-targeted web bundle + JS service and packages both into an _all.ipk via ares-package.
Automated tests: Unit tests for Lovelace/Bubble Card parsing, entity extraction, OAuth state/PKCE validation, and D-pad focus transitions.
