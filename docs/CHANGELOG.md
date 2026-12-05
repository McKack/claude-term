# Changelog

What changed for people using Pubbi, newest first. One short line per change.

## Unreleased

- When the AI clicks or types in a page, Pubbi rides a cursor there first, presses, and types letter by letter, so you can follow each step.
- The page preview is 16:10 (a phone 10:16), as wide as the free part of the chat, with round corners and the app's scrollbar. It can float over the app to try any size.
- Fixed: Pubbi and his note didn't show while he fills in Stripe's test card. Stripe now keeps its form in its own frame, so the page around it draws him.
- Run, Build and Deploy buttons spin until the step is under way, then say how it went.
- Build & Release has Stores: send the build, texts and screenshots to Google Play (internal testing), App Store Connect (TestFlight) and Steam (a build you set live). The texts live in the project's store folder, and Pubbi can write them.
- Tasks are one list in the order Pubbi takes them: the queue first, then the plan and the handover, with the New task field at the top and its actions in the "…" menu.
- Open a text file and ask Pubbi about it in the panel beside it; his answers show there and in the chat.
- Suggested next steps carry Pubbi's sparkle, so you can tell them from your own messages.
- On a Stripe test checkout in the Browser tab, Pubbi types the test card in field by field while you watch; a click takes over, and Pay stays yours.
- Pubbi in web pages is dark on light pages and light on dark ones.
- The page preview in the chat shows once a tenth of it is in view.
- Bigger text and buttons throughout, a round add field for tasks, and Pubbi's face on every step in the chat.
- Adding a folder that is already a project opens that project instead of adding it twice.
- A project's .env can keep its values in the system keychain: the file keeps only the names, and only Run, Build, Deploy and your `!` commands get the values, never the AI.
- Pubbi raises his hand when there is news, and a red dot with the count floats up from his finger. Click him to read it.
- The header has a Tasks button (open by default), a dark and light switch, and a "…" menu with the other panels and Settings.
- Say "connect Stripe" (or Supabase, Vercel, Cloudflare, Resend) and Pubbi shows the connect card at once.
- Supabase, Vercel, Cloudflare, Resend and Stripe accounts connect in the Browser tab: Pubbi points at your steps and takes the key, no AI sees it.
- Chat is the only view. The editor and terminal are gone; the file viewer still edits images and text.
- Type `!` and a command (like `!git status`) to run it in the project folder; the AI sees the output with your next message.
- Keys of developer accounts live in the system keychain instead of plain files.
- Pubbi answers simple app questions himself ("open settings", "dark mode", "where is the font setting"), without the AI.
- Pubbi is round and turns in 3D, looks around, dips in fast turns and hops between moods. Click him and see.
- A new look: cream by day, plum-black by night, thick round buttons, a pink card for what needs you, and a new icon.
- Usage is one pie beside the AI: context, 5 hours and week together.
- Preview in the chat: open the project's page, point at things, comment and send it all at once.
- The AI uses the Browser tab itself: it reads, clicks, types and takes screenshots while you watch; final steps like payments stay yours.
- Every project has its own browser with its own logins.
- Pubbi can put confirm buttons and settings into the chat; only you press them.
- Thumbs up and down on Pubbi's messages tell the AI what went well.
- Scroll fades only dim the edges, and the chat no longer jumps.
- Clauracle is now Pubbi: new name, icon and app ID. Settings, logins and projects carry over.
- A message no longer starts the next task by itself.
- Push after each reply can be switched off per project.

## 0.1.9

- Unslop is built in: after UI work it finds what looks AI-made (off until you pick a level).
- Landing pages Pubbi makes are shorter and sell: a headline, screenshots, a few selling points.
- Cloud building on Blacksmith, Namespace, Depot, WarpBuild, Avrea or Ubicloud besides GitHub.
- At a limit a project only switches to AIs of the same group; OpenCode moves between its own models by score.
- A local web server opens in the Browser tab by itself; addresses in the chat are links.
- Website and DNS setup finds who hosts the DNS, says what is missing, and ticks steps from the live site.
- .env stays hidden from AIs that run through OpenCode and from tasks handed to other accounts.
- Fixes: window freezes, a stray terminal after a restart, a crash on Windows shutdown during builds.

## 0.1.8

- Works without Anthropic: OpenRouter, Gemini, ChatGPT, Grok, DeepSeek, GLM, Kimi, MiniMax, Ollama, custom endpoints and free local models.
- Relays have an order, so other providers or a local model can stand in and hand back.
- Agents can run on any AI of the project; The Manager sorts chat messages into tasks.
- Tasks can stay local or be GitHub issues, per project.
- Developer and service accounts are set up once in Settings and picked per project.
- First-run setup, one step at a time, with a first project step.
- Build & Release in four steps: Targets, Stage, Build, Release.
- Markdown files can be edited in their formatted view.
- Notifications queue up and open what they are about.
- One meaning per look for buttons and toggles across the app.

## 0.1.7

- Pick the project's licence; LICENSE.md and CREDITS.md are written without AI, and library licences are checked.
- Staged releases: a finished build is kept with its commit and released later.
- Relays switch accounts at a limit instead of looping, and pause until the reset when all are out.
- Windows: own title bar; building a project that is open from its build folder works.
- Long pastes become a chip; every message is saved before it is filed.
- Skills and connections install from their source on first run and update daily.
- Snooze for notifications, spelling suggestions, keyboard focus rings, one style for close and add buttons.
- Pubbi is licensed under GPL-3.0.

## 0.1.4

- `/build <platform>` builds one target; the Builds card shows progress.
- After a task: a report with what was done, a timeline and a PDF.
- Image editor and file viewer: boxes, lines, notes, zoom and pan; one viewer for images, PDFs and logs.
- Services: one-click Google Play service account, Stripe webhook and SSH deploy keys.
- Missing tools or packages behind a failed command get a one-click Install.
- Settings › Extensions finds and installs skills and MCP connections.
- Linux builds through WSL on Windows; GitHub Actions minutes shown in Build & Release.

## 0.1.3

- Questions get an answer instead of becoming tasks; proposed tasks come as cards to accept.
- Smart builds: big changes and fixes build and relaunch by themselves.
- Website service: host, address, landing, privacy and terms pages made and deployed.
- Collaborators in the GitHub tab; edit issues in place.
- AI accounts can use a custom endpoint.

## 0.1.2

- Tasks are GitHub issues, one queue per project.
- Questions that block the work pause the auto run; answering resumes it.
- Auto-push after each turn, and an optional release once a build succeeds.

## 0.1.1

- Release wizard with a checklist per stage.
- A second launch focuses the running window.
- The window no longer freezes on git, gh or keychain calls.

## 0.1.0

- First release of the desktop app for Windows, macOS and Linux.
- Projects side by side, each with its own AI and GitHub account, settings and `.env`.
- Several Claude accounts that take over at a limit; clear and continue with a handover file.
- Build, run and deploy detected per project; an in-app browser with a phone view.
- Mac signing: certificate to GitHub secrets, CI signs and notarizes.
