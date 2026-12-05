// ---- Services: what a project signs in with, takes payments through, ships to. Links, steps and its .env keys in one place ----
// ponytail: a static list, no AI. Add one = an entry here
const SERVICES = {
  google: {name: 'Google', note: 'Cloud project, APIs, billing, Sign in with Google', keys: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']},
  apple: {name: 'Sign in with Apple', note: 'Apple Developer account', keys: ['APPLE_CLIENT_ID', 'APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY'],
    steps: ['App ID|Make an App ID with Sign in with Apple ticked', 'Services ID|Make a Services ID with your web domain and return URL: that ID is the client ID', 'Key|Make a key with Sign in with Apple and download the .p8 (only once)'],
    links: [['App IDs', 'https://developer.apple.com/account/resources/identifiers/list'], ['Services IDs', 'https://developer.apple.com/account/resources/identifiers/list/serviceId'], ['Keys', 'https://developer.apple.com/account/resources/authkeys/list']]},
  github: {name: 'Sign in with GitHub', note: 'OAuth app', keys: ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET'],
    steps: ['OAuth app|New OAuth App, with your callback URL', 'Client secret|Generate a client secret'], links: [['OAuth apps', 'https://github.com/settings/developers']]},
  microsoft: {name: 'Sign in with Microsoft', note: 'Entra app registration', keys: ['MICROSOFT_CLIENT_ID', 'MICROSOFT_CLIENT_SECRET', 'MICROSOFT_TENANT_ID'],
    steps: ['App registration|New registration, with a Web redirect URI', 'Client secret|Certificates & secrets: new client secret'], links: [['App registrations', 'https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade']]},
  discord: {name: 'Sign in with Discord', note: 'Discord application', keys: ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET'],
    steps: ['Application|New Application', 'OAuth2|OAuth2: add a redirect, copy the client ID and secret'], links: [['Applications', 'https://discord.com/developers/applications']]},
  auth0: {name: 'Auth0', note: 'Hosted sign-in', keys: ['AUTH0_DOMAIN', 'AUTH0_CLIENT_ID', 'AUTH0_CLIENT_SECRET'], links: [['Dashboard', 'https://manage.auth0.com/']]},
  clerk: {name: 'Clerk', note: 'Hosted sign-in', keys: ['CLERK_PUBLISHABLE_KEY', 'CLERK_SECRET_KEY'], links: [['Dashboard', 'https://dashboard.clerk.com/']]},
  supabase: {name: 'Supabase', note: 'Database, auth, storage', keys: ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'],
    steps: ['Project|Make a project (pick the one to use by filling **SUPABASE_URL** if you have several)', devStep('supabase', '', 'Supabase', 'access token'),
      autoStep('supabase', 'Pubbi reads the URL and keys with that token', 'Fill URL & keys', 'SUPABASE_SERVICE_ROLE_KEY', 'supabase')],
    links: [['Projects', 'https://supabase.com/dashboard/projects'], ['Access tokens', 'https://supabase.com/dashboard/account/tokens']]},
  firebase: {name: 'Firebase', note: 'Auth, Firestore, hosting', keys: ['FIREBASE_API_KEY', 'FIREBASE_AUTH_DOMAIN', 'FIREBASE_PROJECT_ID', 'FIREBASE_APP_ID'],
    steps: ['Google project|Pick the Google account and Cloud project under the **Google** service', autoStep('firebase', 'Pubbi adds Firebase and a web app to that project and fills its config', 'Fill config', 'FIREBASE_APP_ID', 'firebase')],
    links: [['Console', 'https://console.firebase.google.com/']]},
  stripe: {name: 'Stripe', note: 'Payments', keys: ['STRIPE_PUBLISHABLE_KEY', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'],
    steps: [devStep('stripe', 'STRIPE_SECRET_KEY', 'Stripe', 'API key pair'),
      autoStep('stripe', 'Pubbi adds a webhook endpoint at **your website address**/api/stripe/webhook and fills its signing secret', 'Make webhook', 'STRIPE_WEBHOOK_SECRET', 'stripe')], links: [['API keys', 'https://dashboard.stripe.com/apikeys'], ['Webhooks', 'https://dashboard.stripe.com/webhooks']]},
  resend: {name: 'Resend', note: 'Email', keys: ['RESEND_API_KEY'], steps: [devStep('resend', '', 'Resend', 'key'), 'Domain|Verify your domain (Pubbi can do it: ask for it in the chat)'], links: [['Domains', 'https://resend.com/domains'], ['API keys', 'https://resend.com/api-keys']]},
  sentry: {name: 'Sentry', note: 'Error tracking', keys: ['SENTRY_DSN'], links: [['Projects', 'https://sentry.io/organizations/']]},
  vercel: {name: 'Vercel', note: 'Hosting', keys: ['VERCEL_TOKEN'], steps: [devStep('vercel', 'VERCEL_TOKEN', 'Vercel', 'token')], links: [['Tokens', 'https://vercel.com/account/tokens'], ['Dashboard', 'https://vercel.com/dashboard']]},
  // steps: string | {t, a: () => action html}; **x** = UI name on the other site (bold)
  // Mac signing is no service: the project's Apple Developer card is the whole setup (appleOf, release checklist sign row)
  appstore: {name: 'App Store Connect', note: 'iOS / macOS releases', keys: ['ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_PRIVATE_KEY'],
    steps: [{n: 'Apple Developer account', k: 'ASC_KEY_ID', t: 'Pick the Apple Developer account: its App Store Connect API key is saved there once (Pubbi reads the downloaded **AuthKey_….p8** from **Downloads**)', a: () => devSel('apple', 'appstore')}, 'App ID|Identifiers › + › App IDs › App: Explicit, paste the Bundle ID below, tick the capabilities the app uses', 'Certificates|Certificates › + › Apple Distribution (iOS) or Mac App Distribution + Mac Installer Distribution (macOS)',
      'Profile|Profiles › + › App Store Connect: pick the App ID and certificate, download the profile', 'App record|Make the app record with the same Bundle ID'],
    links: [['Register App ID', 'https://developer.apple.com/account/resources/identifiers/add/bundleId'], ['Certificates', 'https://developer.apple.com/account/resources/certificates/add'], ['Profiles', 'https://developer.apple.com/account/resources/profiles/add'],
      ['Apps', 'https://appstoreconnect.apple.com/apps'], ['API keys', 'https://appstoreconnect.apple.com/access/integrations/api']]},
  play: {name: 'Google Play', note: 'Android releases', keys: ['PLAY_SERVICE_ACCOUNT_JSON'],
    steps: ['App|Make the app', {n: 'Google Play account', k: 'PLAY_SERVICE_ACCOUNT_JSON', t: 'Pick the Google Play account. Its service account is made once in that account (Pubbi runs gcloud and saves the JSON key), then every project reuses it', a: () => devSel('play', 'play')},
      'Invite the service account|Play Console › **Users and permissions** › **Invite new users**: paste the service account email (copied when it was made), give it release rights'],
    links: [['Play Console', 'https://play.google.com/console']]},
  // #40: keys/steps/links follow the picked host (HOSTS) → getters; host/domain/pages live in p.site (siteHtml)
  website: {name: 'Website', note: 'Landing page, privacy policy and terms on your domain',
    get keys() { return HOSTS[siteOf().host]?.keys || []; },
    get steps() { return HOSTS[siteOf().host]?.steps; }, // DNS is its own service below
    get links() { return HOSTS[siteOf().host]?.links; }},
  // #602 DNS works alone or with any host: Cloudflare (Pubbi adds the record, target from the host or typed) or by hand (the exact record shown)
  dns: {name: 'DNS', note: 'Points your address at the website',
    get keys() { return ['cloudflare', 'directadmin'].includes(siteOf().dns) ? DEVK[siteOf().dns].keys : []; },
    get steps() { return dnsSteps(); },
    get links() { return siteOf().dns === 'cloudflare' ? [['Cloudflare DNS', 'https://dash.cloudflare.com/']] : []; }},
  steam: {name: 'Steam', note: 'Game releases', keys: ['STEAM_APP_ID', 'STEAM_WEB_API_KEY', 'STEAM_BUILD_USER', 'STEAM_BUILD_PASSWORD'],
    steps: ['App|Pay the app fee and make the app in Steamworks', devStep('steam', 'STEAM_WEB_API_KEY', 'Steam', 'Web API key')], links: [['Steamworks', 'https://partner.steamgames.com/apps'], ['Web API key', 'https://steamcommunity.com/dev/apikey']]},
};
// #40 website hosts: fields (.env keys) + easiest setup path per kind. ponytail: static list, add one = an entry
// server logins (host, user, deploy key) are saved accounts (DEVK ssh); keyInstall = password once → authorized_keys
const CF_TOKEN_URL = 'https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=' + encodeURIComponent('[{"key":"zone_dns","type":"edit"},{"key":"zone","type":"read"}]') + '&accountId=*&zoneId=all&name=Pubbi%20DNS';
const SSHK = ['SITE_SSH_HOST', 'SITE_SSH_USER', 'SITE_SSH_PRIVATE_KEY', 'SITE_PATH'], A_REC = 'an **A** record to the server\'s IP (shown in the panel)';
const SSHPICK = what => ({n: 'SSH login', k: 'SITE_SSH_PRIVATE_KEY', t: `Pick the server login (host, user = ${what}, deploy key). It is saved once in Settings › Accounts, where Pubbi makes the key`, a: () => devSel('ssh')});
const SSHPUB = (n, t) => ({n, t, a: () => `<button class="btn sm" onclick="devPub()">${icon('copy')}Copy public key</button>`});
const SSHPATH = {n: 'Site folder', k: 'SITE_PATH', t: 'Fill **SITE_PATH**: the folder on the server the site is served from', a: () => `<button class="btn sm" onclick="fillKeys('website', ['SITE_PATH'])">${icon('key')}Fill in</button>`};
async function devPub() { // public key of the project's server login, for the hosting panel
  const d = (S.devs || []).find(x => x.kind === 'ssh' && (P(cur).devs || []).includes(x.id)); if (!d) return toast('Pick the SSH login first', 'err');
  const k = Object.fromEntries(await call('dev_keys', {id: d.id})).SITE_SSH_PUBLIC_KEY; if (!k) return toast(`${d.name} has no deploy key yet: make it in Settings › Accounts`, 'err');
  copy(k); toast('Public key copied', 'ok');
}
function keyInstall() {
  dlgTop(`<h2>Install the deploy key${infoI('Logs in once with the server password to add the key. The password is not saved.')}</h2>
    ${field('Password', `<input id="kiPw" type="password" onkeydown="event.key=='Enter'&&keyInstallGo()">`)}<p id="kiMsg" class="err" style="font-size:var(--fs)"></p>
    <div class="btns"><button class="btn ghost" onclick="closeTop()">Cancel</button><button id="kiBtn" class="btn primary" onclick="keyInstallGo()">Install</button></div>`);
  $('kiPw').focus();
}
async function keyInstallGo() {
  const b = $('kiBtn'); b.disabled = true; b.innerHTML = '<span class="spin"></span>Installing…';
  try { await call('site_key_install', {pid: cur, pw: $('kiPw').value}); closeTop(); toast('Deploy key installed', 'ok');
    stepSet('website', SERVICES.website.steps.findIndex(y => y.h === 'keyinst')); }
  catch (e) { $('kiMsg').textContent = e; b.disabled = false; b.textContent = 'Install'; }
}
const HOSTS = {
  cpanel: {name: 'cPanel', how: 'SSH (rsync/scp) into the subdomain\'s folder', keys: SSHK, dns: A_REC, links: [],
    steps: ['Subdomain|In cPanel: **Domains** › **Create a New Domain** with your subdomain; its document root is **SITE_PATH** (like public_html/app)',
      SSHPICK('cPanel username'), SSHPUB('Authorize the key', '**SSH Access** › **Manage SSH Keys** › **Import Key**: paste the public key, then **Authorize** it'), SSHPATH]},
  // the arctim.no way, hosting half: DirectAdmin API with a Login Key (no SSH). DNS is the DNS service (Cloudflare or by hand)
  directadmin: {name: 'DirectAdmin', how: `the DirectAdmin API: a deploy script that POSTs the files multipart to $DA_URL/CMD_API_FILE_MANAGER (action=upload, path=$SITE_PATH plus the sub folder, file1..fileN; basic auth DA_USER:DA_KEY; one call per folder; success = "error=0" in the reply; on Git Bash set MSYS_NO_PATHCONV=1)`,
    keys: ['DA_URL', 'DA_USER', 'DA_KEY', 'SITE_PATH'], dns: 'an **A** record to the server\'s IP (the host in the DirectAdmin address)', links: [],
    steps: [{n: 'DirectAdmin login', k: 'DA_KEY', t: 'In DirectAdmin: **Login Keys** › **Create key**, allowing at least **CMD_API_SHOW_DOMAINS**, **CMD_API_SUBDOMAINS**, **CMD_API_SSL** and **CMD_API_FILE_MANAGER** (**CMD_API_DOMAIN** too for a new domain). Then add it here once: every project can reuse it',
        a: () => devSel('directadmin')},
      autoStep('dasub', 'Pubbi makes the subdomain on the server and fills **SITE_PATH** (skipped when it exists)', 'Make subdomain', 'SITE_PATH'),
      autoStep('dassl', 'Pubbi turns on **HTTPS** (Let\'s Encrypt) once the address answers in DNS: until the DNS service has pointed it here it says so. A new name can take a few minutes', 'Turn on HTTPS')]},
  plesk: {name: 'Plesk', how: 'SSH (rsync/scp) into the subdomain\'s folder', keys: SSHK, dns: A_REC, links: [],
    steps: ['Subdomain|**Websites & Domains** › **Add Subdomain**; its document root is **SITE_PATH**', 'SSH access|**Web Hosting Access**: set SSH access to /bin/bash', SSHPICK('the subscription system user'), SSHPUB('Add the key', '**SSH Keys** › **Add**: paste the public key'), SSHPATH]},
  ssh: {name: 'SSH / SFTP server (VPS)', how: 'rsync over SSH into SITE_PATH (served by the web server there)', keys: SSHK, dns: A_REC, links: [],
    steps: ['Web root|Make a web root for the subdomain on the server (like /var/www/app) and a server block / vhost for it with HTTPS (Caddy does it by itself)', SSHPICK('your login on it'),
      {n: 'Install the key', t: 'Pubbi installs the key with your server password (asked once, not saved)', h: 'keyinst', a: () => `<button class="btn sm primary" onclick="keyInstall()">${icon('key')}Install key</button>`}, SSHPATH]},
  cfpages: {name: 'Cloudflare Pages', how: 'wrangler pages deploy', keys: ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'], dns: 'add it under the Pages project › **Custom domains** (Cloudflare makes the CNAME)',
    steps: ['API token|**My Profile** › **API Tokens** › **Create Token** with **Cloudflare Pages: Edit**', fillStep('CLOUDFLARE_API_TOKEN'), autoStep('cfpages', 'Pubbi reads your **Account ID** with that token', 'Get Account ID', 'CLOUDFLARE_ACCOUNT_ID')],
    links: [['API tokens', 'https://dash.cloudflare.com/profile/api-tokens']]},
  netlify: {name: 'Netlify', how: 'netlify deploy --prod', keys: ['NETLIFY_AUTH_TOKEN', 'NETLIFY_SITE_ID'], dns: 'a **CNAME** to <site>.netlify.app (Domain management shows it)',
    steps: ['Access token|**User settings** › **Applications** › **New access token**', fillStep('NETLIFY_AUTH_TOKEN'), autoStep('netlify', 'Pubbi makes the site and fills its **Site ID**', 'Make site', 'NETLIFY_SITE_ID')],
    links: [['Sites', 'https://app.netlify.com/'], ['Tokens', 'https://app.netlify.com/user/applications#personal-access-tokens']]},
  vercel: {name: 'Vercel', how: 'vercel deploy --prod', keys: ['VERCEL_TOKEN'], dns: 'a **CNAME** to cname.vercel-dns.com (Project › Domains)',
    steps: [devStep('vercel', 'VERCEL_TOKEN', 'Vercel', 'token')], links: [['Tokens', 'https://vercel.com/account/tokens']]},
  ghpages: {name: 'GitHub Pages', how: 'a GitHub Actions Pages workflow (Pubbi sets the address in the Pages settings itself)', keys: [], dns: 'a **CNAME** to <owner>.github.io',
    steps: [autoStep('ghpages', 'Turn on **Pages** with source **GitHub Actions** and your address on it (repo must be on GitHub)', 'Turn on Pages'), 'HTTPS|Optional: tick **Enforce HTTPS** once the domain check passes'], links: [['Pages docs', 'https://docs.github.com/pages']]},
};
const SITEPG = {landing: ['Landing page', '/'], privacy: ['Privacy Policy', '/privacy'], terms: ['Terms of Service', '/terms']};
const siteOf = (p = P()) => ({pages: Object.keys(SITEPG), ...(p.site || {})});
const siteUrl = (pg, p) => `https://${siteOf(p).domain}${SITEPG[pg][1]}`;
async function siteSet(ch) {
  if ('host' in ch) { stepReset('website'); stepReset('dns'); } // other host = other steps (and another DNS target)
  if ('dns' in ch) stepReset('dns');
  for (const k of ['domain', 'domain2']) if (k in ch) ch[k] = ch[k].trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if ('domain2' in ch || 'target2' in ch) stepReset('dns');
  if ('domain' in ch) { delete BUNDLE[cur]; delete RELC[cur]; }
  await setP({site: {...siteOf(), ...ch}}); await refresh(); drawServices();
}
const siteTog = (pg, on) => siteSet({pages: Object.keys(SITEPG).filter(k => k === pg ? on : siteOf().pages.includes(k))});
function siteHtml() {
  const s = siteOf(), h = HOSTS[s.host];
  return field('Host', `<select onchange="siteSet({host:this.value})">${options({'': 'Pick your host…', ...Object.fromEntries(Object.entries(HOSTS).map(([k, x]) => [k, x.name]))}, s.host || '')}</select>`)
    + field('Address', `<input class="mono" placeholder="app.example.com" value="${esc(s.domain || '')}" onchange="siteSet({domain:this.value})">`)
    + `<div class="box" style="margin:0">${Object.entries(SITEPG).map(([k, [n, path]]) => optRow(esc(n), `<span class="mono">${s.domain ? esc(s.domain) : ''}${path}</span>`,
      sw(s.pages.includes(k), `siteTog('${k}', this.checked)`))).join('')}</div>`
    + (s.domain ? bundleRow() + '<p class="hint">Bundle ID suggestion follows this address, reversed</p>' : '')
    + (h && s.domain && s.pages.length ? `<button class="btn primary block" onclick="siteMake()">${icon('sparkle')}${s.host === 'directadmin' ? 'Make the website' : 'Make &amp; deploy the website'}</button>` : '')
    + (s.host === 'directadmin' && s.domain ? `<button class="btn block" onclick="siteDeploy(this)" title="Uploads this project's site folder to the server">${icon('up')}Deploy site/</button>` : '');
}
// Pubbi's own upload of site/; it becomes the project's Deploy step when none is set
async function siteDeploy(b) {
  const pid = cur; b.disabled = true; b.innerHTML = '<span class="spin"></span>Deploying…';
  try { const v = await call('site_auto', {pid, host: 'dadeploy'}); toast('Deployed ' + v, 'ok', ['Open it', () => siteGo(siteUrl('landing', P(pid)))]);
    if (!P(pid).build.deploy && pid === cur) { await setP({build: {...P(pid).build, deploy: 'clauracle:site'}}); await refresh(); } }
  catch (e) { const [t, act] = siteFix(String(e), 'dadeploy', b, 'website'); toast(t, 'err', act); }
  if (pid === cur) drawServices();
}
// #602 hosts whose DNS target Pubbi knows (A record to the server / the host's CNAME); others need it typed
const DNS_AUTO = ['directadmin', 'vercel', 'ghpages'];
function dnsSteps() {
  // the second address takes the same steps, named with a 2 (Rust site_second): on this repository's GitHub Pages unless a target is typed
  const s = siteOf(), all = [{n: '', d: s.domain, host: s.host, target: s.target}, ...s.domain2 ? [{n: '2', d: s.domain2, host: s.target2 ? '' : 'ghpages', target: s.target2}] : []];
  const pages = all[1]?.host ? [autoStep('ghpages2', `Turn on **Pages** for this repository with **${s.domain2}** as its address`, 'Set Pages address', undefined, 'dns')] : [];
  const add = (h, t) => [...all.map(x => autoStep(h + x.n, t(x.d ? `**${x.d}**` : '**your subdomain**', x.target ? 'to ' + x.target : x.host === 'directadmin' ? 'to the server' : DNS_AUTO.includes(x.host) ? 'to ' + HOSTS[x.host].name : 'type where it points below'), x.n ? 'Add second record' : 'Add DNS record', undefined, 'dns')), ...pages];
  if (s.dns === 'manual') return [...all.map((x, i) => { const r = siteOk()?.to[i]?.split(' '); // the exact record, once known
    return {n: x.n ? 'Add second record' : 'Add the record', h: 'dnsman' + x.n, t: `At your DNS provider add ${x.d ? `**${x.d}**` : '**your subdomain**'} → ${r ? `${r[0] === 'A' ? 'an **A**' : 'a **CNAME**'} record to **${r[1]}**` : x.target ? `**${x.target}**` : HOSTS[x.host]?.dns || 'the address your host gives you'}. Keep it DNS only (not proxied) if the host makes its own certificate`}; }), ...pages];
  if (s.dns === 'directadmin') return [{n: 'DirectAdmin login', k: 'DA_KEY', t: 'Pick the DirectAdmin account; its Login Key must also allow **CMD_API_DNS_CONTROL**', a: () => devSel('directadmin')},
    ...add('dadns', (d, where) => `Pubbi adds the record for ${d} on DirectAdmin (${where}), if the domain's nameservers are that server's`)];
  if (s.dns !== 'cloudflare') return [];
  return [{n: 'Cloudflare token', k: 'CLOUDFLARE_API_TOKEN', t: 'The button opens Cloudflare with the token filled in (**DNS: Edit**, **Zone: Read**): press **Continue to summary** › **Create Token**, then add it here',
      a: () => `<button class="btn sm" data-url="${CF_TOKEN_URL}">Make token</button>` + devSel('cloudflare')},
    ...add('cfdns', (d, where) => `Pubbi adds the record for ${d} on Cloudflare (${where}; DNS only, so the host can get its certificate)`)];
}
function dnsHtml() {
  const s = siteOf(), f = (k, n, ph) => field(n, `<input class="mono" placeholder="${ph}" value="${esc(s[k] || '')}" onchange="siteSet({${k}:this.value.trim()})">`);
  return field('DNS', `<select onchange="siteSet({dns:this.value})">${options({'': 'Pick how the name is pointed…', cloudflare: 'Cloudflare: Pubbi adds the record', directadmin: 'DirectAdmin: Pubbi adds the record', manual: 'I do it myself: show me the record'}, s.dns || '')}</select>`)
    + (s.dns && (s.target || !DNS_AUTO.includes(s.host) || s.host === 'ghpages' && !P().owner) ? f('target', 'Points to', 'IP address or host name') : '')
    + (s.dns && s.domain ? f('domain2', 'Second address (optional)', 'app.example.com') : '')
    + (s.dns && s.domain2 ? f('target2', 'Second one points to', s.host === 'ghpages' ? 'IP address or host name' : 'this repository\'s GitHub Pages') : '')
    + (s.dns && !s.domain ? '<p class="hint">Set the address under Website first</p>' : '');
}
function sitePrompt() {
  const s = siteOf(), h = HOSTS[s.host], pg = s.pages.map(k => `${SITEPG[k][0]} (${SITEPG[k][1]})`).join(', ');
  if (!h || !s.domain) return 'Set up the project website: ask me via the ask tool which host and address to use.';
  return `Make the project website as a small static site in site/ (plain HTML/CSS, unless the project already has a web setup): ${pg}, served at https://${s.domain}. `
    + `Read the README and code first; plain voice of this app, no template filler. Privacy policy and terms must match what the app really collects and does `
    + `(what's required by Google Play / App Store); ask me via the ask tool for the owner name, contact email and country if you can't find them. `
    + (s.host === 'directadmin' ? 'Pubbi uploads site/ itself (Deploy site/ under the Website service), so write no deploy script and do not deploy. Only if the pages can\'t live in site/: d' : 'D')
    + `eploy to ${h.name} via ${h.how}${h.keys.length ? `, with a deploy script that reads ${h.keys.join(', ')} from .env at run time (never print or commit them)` : ''}. `
    + (s.host === 'directadmin' ? '' : `Tell me the deploy command so I can set it as the project's Deploy step.`);
}
async function siteMake() { const text = sitePrompt(); if (await sure(`Ask Pubbi?\n\n${text}\n${estTok()}`)) sendNow(cur, {text, atts: []}); }
// the project's Apple Developer account card (Mac signing needs nothing else)
const appleOf = (p = P()) => (S.devs || []).find(d => d.kind === 'apple' && (p?.devs || []).includes(d.id));
// signed = the Apple card, or signing keys already in .env / on GitHub (set up before the card existed)
const macSigned = (p = P()) => !!appleOf(p) || (RELC[p.id]?.c?.sign || []).includes('APPLE_SIGNING_IDENTITY') || !!SECRETS[p.id]?.includes('APPLE_CERTIFICATE');
const macPick = () => { openManager(cur); jumpTo('[data-f=p-acct]'); };
// services live in Settings > Projects for the open project; the Build tab reads them too
const svcOpen = (f = 'p-svc') => openManager(cur).then(() => jumpTo(`[data-f=${f}]`));
const svcRedraw = () => { if ($('svcBox')) drawServices(); drawRight(); };
const svcOf = p => [...new Set([...(p.gcp ? ['google'] : []), ...(p.services || [])])].filter(id => SERVICES[id]);
async function svcAdd(id) { await setP({services: [...svcOf(P()), ...(id === 'firebase' ? ['google'] : []), id]}); /* firebase needs the Google card's account+project */ await refresh(); if ($('svcBox')) openSettings(); drawRight(); }
async function svcRemove(id) { if (!await sure(`Remove ${SERVICES[id].name} from this project?\n\nIts keys in .env stay; you can add the service again.`, 'Remove', 'Cancel', undefined, true)) return; await setP({services: svcOf(P()).filter(x => x !== id)}); await refresh(); if ($('svcBox')) openSettings(); drawRight(); }
// #162 type › provider › service; an id may sit in several types; provider '' = no caption; unlisted ids → Other
const SVCTYPE = {'Sign-in': {Google: ['google', 'firebase'], Apple: ['apple'], GitHub: ['github'], Microsoft: ['microsoft'], Discord: ['discord'], Auth0: ['auth0'], Clerk: ['clerk'], Supabase: ['supabase']},
  Database: {Supabase: ['supabase'], Google: ['firebase']}, Payments: {Stripe: ['stripe']}, Email: {Resend: ['resend']},
  Hosting: {'': ['website', 'dns'], Vercel: ['vercel'], Google: ['firebase']}, Monitoring: {Sentry: ['sentry']},
  'App stores': {Apple: ['appstore'], Google: ['play'], Valve: ['steam']}, Cloud: {Google: ['google']}};
// #247 services that are features inside the app (≠ hosting/stores/cloud) → svcWire: AI checks the code, files `needs-user` tasks for unused ones
const svcFeats = ids => ids.filter(id => ['Sign-in', 'Database', 'Payments', 'Email', 'Monitoring'].some(t => Object.values(SVCTYPE[t]).flat().includes(id)));
// #259 not integrated yet = in-app services not yet handed off (p.wired); ponytail: handed off ≠ verified in code, Claude's check decides per service
const svcUnwired = p => svcFeats(svcOf(p)).filter(id => !(p.wired || []).includes(id));
async function svcWire() {
  const p = P(), ids = svcUnwired(p), n = ids.map(id => SERVICES[id].name); if (!n.length) return;
  if (!await sure(`Integrate ${n.join(', ')} into the app?\n\nClaude checks the code for each one (a sign-in screen or button, a checkout, sent emails…) and adds a task to wire in each one the app doesn't use yet. They show on the GitHub tab.\n${estTok()}`)) return;
  await setP({wired: [...new Set([...(p.wired || []), ...ids])]}); closeDlg(); rightTab('gh');
  sendNow(cur, {text: `These services were added to the project but may not be integrated into the app yet: ${n.join(', ')}. For each, check whether the app's code already uses it where users see it (e.g. Sign in with Apple → a login screen/button that calls it; Stripe → a checkout; Resend → emails sent; Sentry → SDK init). Don't change code now. For each one not wired in and no open issue covers: \`gh issue create --label clauracle --label feature\`, title "Integrate <service> into the app", body = what's missing + the plan (where it shows, the flow; keys are already in .env). Then reply with one line per service: used (where) or filed #N.`, atts: []});
}
function svcMenu(el) {
  const left = id => SERVICES[id] && !svcOf(P()).includes(id), it = id => ({label: SERVICES[id].name, hint: SERVICES[id].note, run: () => svcAdd(id)});
  const seen = new Set(Object.values(SVCTYPE).flatMap(t => Object.values(t).flat()));
  // app stores come with a developer account (Settings › Accounts › Other accounts), picked per project
  const {'App stores': _, ...rest} = SVCTYPE, types = {...rest, Other: {'': Object.keys(SERVICES).filter(id => !seen.has(id))}};
  const menu = [...Object.entries(types).map(([t, pr]) => {
    // provider w/ ≥2 left → caption + indented rows; 1 → plain row
    const items = Object.entries(pr).flatMap(([n, ids]) => { ids = ids.filter(left);
      return n && ids.length > 1 ? [{title: n}, ...ids.map(id => ({...it(id), sub: 1}))] : ids.map(it); });
    return items.length && {label: t, items};
  }), {label: 'App stores', hint: 'Apple, Google Play, Steam: a developer account', run: () => addAcct(['Apple Developer', 'Google Play', 'Steam'])}].filter(Boolean);
  menuAt(el, menu.length ? menu : [{title: 'All services added'}]);
}
let envKeys = {files: [], have: new Set()};
const BUNDLE = {}; // pid → bundle ID, cached per app run ∵ file reads; restart after editing the config
async function drawServices() {
  const p = P(), ids = svcOf(p);
  const files = await call('env_list', {pid: cur}).catch(() => []);
  envKeys = {files, have: new Set(files.flatMap(f => f.keys.filter(([, v]) => v).map(([k]) => k)))};
  if ((ids.includes('appstore') || ids.includes('website')) && !(cur in BUNDLE)) BUNDLE[cur] = await call('bundle_id', {pid: cur}).catch(() => null);
  const box = $('svcBox'); if (!box) return;
  $('envBox').innerHTML = secretsFold(files);
  if (!ids.length) {
    box.innerHTML = empty('No services yet', `<button class="btn sm" onclick="svcMenu(this)">${icon('plus')}Add a service</button>`);
    SVCDOT[cur] = ''; tabDots();
    return envJump(files);
  }
  box.innerHTML = ids.map(id => { const x = SERVICES[id], miss = x.keys.filter(k => !envKeys.have.has(k));
    return sec(esc(x.name), (id === 'google' ? '<div id="gcloud" class="sc" style="padding:0;border:0;gap:10px">' + skel(60, 'b100') + '</div>' : '')
      + (id === 'website' ? siteHtml() : id === 'dns' ? dnsHtml() : '')
      + (x.steps ? stepper(id, x.steps) : '')
      + (x.links ? `<div class="btnrow">${x.links.map(([l, u]) => `<button class="btn sm" data-url="${esc(u)}">${esc(l)}</button>`).join('')}</div>` : '')
      + (id === 'appstore' ? bundleRow() : '')
      + `<div class="keys">${x.keys.map(k => `<div><span>${k}</span>${envKeys.have.has(k) ? '<small class="ok">set</small>' : '<small class="faint">missing</small>'}</div>`).join('')}</div>`
      + (guideOf(id, miss) ? `<button class="btn primary block" onclick="svcGet('${id}')">${icon('key')}Get the keys step by step</button>` : '')
      + (miss.length ? `<button class="btn${guideOf(id, miss) ? '' : ' primary'} block" onclick="fillKeys('${id}')">${icon('key')}Fill in ${miss.length} key${miss.length > 1 ? 's' : ''}</button>` : ''),
      (id === 'website' && !siteReady() || id === 'dns' && !siteOf().dns ? '<span class="pill dim">set up</span>'
        : `<span class="pill${miss.length ? ' dim' : ''}">${miss.length ? `${x.keys.length - miss.length}/${x.keys.length}` : 'ready'}</span>`)
      + `<button class="ib" title="Remove from this project" onclick="svcRemove('${id}')">${icon('trash')}</button>`); }).join('')
    // level up: every service set → next step is Build & Release
    + (ids.every(svcDone) ? `<div class="nextstep"><p><span class="nw">All services and secrets set up.</span><span class="nn">Next step:</span></p><button class="btn sm primary block" onclick="closeDlg(); rightTab('build')"><span class="nw">Next step:&nbsp;</span>Build &amp; Release ${icon('go')}</button>
      ${(u => u.length ? `<button class="btn sm block" onclick="svcWire()" title="${esc(u.map(id => SERVICES[id].name).join(', '))}: Claude checks the code and adds a task on the GitHub tab to wire in each one the app doesn't use yet">${icon('back')}Go back: Integrate ${u.length} service${u.length > 1 ? 's' : ''}</button>` : '')(svcUnwired(p))}</div>` : '');
  if (ids.includes('google')) drawCloud();
  SVCDOT[cur] = svcNext(); tabDots();
  envJump(files);
  const pid = cur; siteLive().then(ch => ch && pid === cur && drawServices());
}
const svcNext = () => svcOf(P()).find(id => !svcDone(id)) || ''; // first service with a step or key still open
// what is still open, read again (project opened, turn ended): keys or records may have been set outside the Services page
async function svcCheck() {
  const pid = cur; SVCDOT[pid] ??= '';
  const files = await call('env_list', {pid}).catch(() => null);
  if (pid !== cur) return delete SVCDOT[pid]; // asked again when the project is opened
  if (!files) return;
  envKeys = {files, have: new Set(files.flatMap(f => f.keys.filter(([, v]) => v).map(([k]) => k)))};
  await siteLive();
  if (pid !== cur) return;
  SVCDOT[pid] = svcNext();
  if (!$('ready').hidden) drawChrome();
}
// the account kind whose setup guide gets these missing keys of a service (the one the project uses first), if any
const guideOf = (id, ks) => { const on = k => S.devs?.some(d => d.kind === k && (P(cur).devs || []).includes(d.id));
  const fit = Object.keys(DEVK).filter(k => DEVK[k].svc.includes(id) && DEVGUIDE[k] && ks.some(x => DEVK[k].keys.includes(x))); return fit.find(on) || fit[0]; };
const svcMiss = id => SERVICES[id].keys.filter(k => !envKeys.have.has(k));
// that guide, opened at the step that gets them (the project's account, else the first one, else a new one); Save copies the keys into the project
async function svcGet(id) { const kind = guideOf(id, svcMiss(id)); if (!kind) return fillKeys(id);
  if (CONNECTS[kind]) return chatConnect(kind); // in the chat: the Browser tab does the steps
  const of = (S.devs || []).filter(d => d.kind === kind), d = of.find(d => (P(cur).devs || []).includes(d.id)) || of[0];
  await devDlg(kind, d?.id || '', cur);
  const k = svcMiss(id).find(k => DEVK[kind].keys.includes(k)); document.querySelector(`#dlg2 li[data-keys~="${k}"]`)?.scrollIntoView({block: 'start'}); }
// opened from a .env file in the tree (previewFile): open Secrets, scroll to + mark that file
function envJump(files) {
  if (!envAt) return;
  const i = files.findIndex(f => f.file === envAt), el = document.querySelectorAll('#envBox .envfile')[i];
  if (el) { el.closest('details').open = true; el.scrollIntoView({block: 'start'}); el.style.borderColor = 'var(--accent)'; } envAt = null;
}
// step wizards: progress per project+service in localStorage `steps` {pid: {svc: {d: [done idx], csr}}} ∵ UI-only state, survives restarts
const STEPS = (() => { try { return JSON.parse(localStorage.steps || '{}'); } catch { return {}; } })();
const stepOf = id => (STEPS[cur] ||= {})[id] ||= {d: []};
function stepSet(id, i, on, extra) {
  const s = Object.assign(stepOf(id), extra); s.d = s.d.filter(x => x !== i);
  if (on ?? true) s.d.push(i);
  try { localStorage.steps = JSON.stringify(STEPS); } catch {}
  if ($('svcBox')) drawServices();
}
const stepTog = (id, i) => stepSet(id, i, !stepOf(id).d.includes(i));
function stepReset(id) { delete (STEPS[cur] || {})[id]; try { localStorage.steps = JSON.stringify(STEPS); } catch {} drawServices(); }
// auto-tick from checks: .env keys / repo secrets ⇒ earlier steps done. s.a = auto idx already applied ∴ a manual untick sticks
function stepAuto(id) {
  const h = k => envKeys.have.has(k), st = SERVICES[id].steps || [];
  // every key filled means the steps that produce them are done; the website's DNS step can't be read from keys
  if (SERVICES[id].keys.every(h) && id !== 'website' && id !== 'dns') return stepReq(st);
  // a step's own key set means that step is done; DNS and HTTPS are done once the address answers (however that was set up)
  const live = siteOk(), up = Object.fromEntries(SITEUP.map(([h, n]) => [h, live?.up[n]]));
  const acc = x => x.dev && (S.devs || []).some(d => d.kind === x.dev && (P(cur).devs || []).includes(d.id)); // its key is in the keychain, not in .env
  return st.flatMap((x, i) => x.k && h(x.k) || up[x.h] || acc(x) ? [i] : []);
}
// steps a working address ticks → which entry of site_live's `up`
const SITEUP = [...['cfdns', 'dadns', 'dnsman'].flatMap(h => [[h, 0], [h + '2', 2]]), ['dassl', 1], ['ghpages2', 3]];
// the website addresses as last seen (Rust site_live), asked again after 5 minutes while a step waits for it
const SITELIVE = {};
const siteKey = () => JSON.stringify([siteOf().domain, siteOf().host, siteOf().dns, siteOf().target, siteOf().domain2, siteOf().target2]);
const siteOk = () => SITELIVE[cur]?.k === siteKey() ? SITELIVE[cur].v : null;
async function siteLive() { // → true when the answer changed
  const pid = cur, k = siteKey(), was = SITELIVE[pid], old = JSON.stringify(siteOk());
  if (!siteOf().domain || was?.k === k && Date.now() - was.t < 300e3 || !['website', 'dns'].some(id => svcOf(P()).includes(id)
    && (SERVICES[id].steps || []).some((x, i) => SITEUP.some(([h]) => h === x.h) && !stepOf(id).d.includes(i)))) return false;
  SITELIVE[pid] = {k, t: Date.now(), v: siteOk()};
  const v = await call('site_live', {pid}).catch(() => null);
  if (v) SITELIVE[pid].v = v;
  return !!v && JSON.stringify(v) !== old;
}
function stepSync(id) { // → true if new steps got ticked (persisted)
  const s = stepOf(id), n = stepAuto(id).filter(i => !(s.a || []).includes(i));
  if (!n.length) return false;
  s.a = [...(s.a || []), ...n]; s.d = [...new Set([...s.d, ...n])];
  try { localStorage.steps = JSON.stringify(STEPS); } catch {}
  return true;
}
// required = not "Optional…"; all ticked → service's steps count as done
// step = 'Title|text' or {n: title, t: text, …}; the title shows beside the number, the text full width below it
const stepParts = x => { const t = x.t || x, i = t.indexOf('|'); return x.n ? [x.n, t] : i < 0 ? ['', t] : [t.slice(0, i), t.slice(i + 1)]; };
const stepReq = steps => steps.map((x, i) => i).filter(i => !/^Optional/.test(stepParts(steps[i])[1]));
const stepsDone = id => { const st = SERVICES[id].steps; return !st || (stepSync(id), stepReq(st).every(i => stepOf(id).d.includes(i))); };
const siteReady = () => { const s = siteOf(); return !!(HOSTS[s.host] && s.domain); };
const svcDone = id => (id !== 'website' || siteReady()) && (id !== 'dns' || !!siteOf().dns) && stepsDone(id) && SERVICES[id].keys.every(k => envKeys.have.has(k));
function stepOpen(id) { const s = stepOf(id); s.open = !s.open; try { localStorage.steps = JSON.stringify(STEPS); } catch {} drawServices(); }
function stepper(id, steps) {
  stepSync(id); const s = stepOf(id), done = stepsDone(id);
  const head = done ? `<button class="stdone${s.open ? ' open' : ''}" onclick="stepOpen('${id}')" title="${s.open ? 'Fold the steps' : 'Show the steps'}">${icon('check')}<span>All ${stepReq(steps).length} steps done</span>${icon('down')}</button>` : '';
  if (done && !s.open) return head;
  return head + (s.d.length || s.csr ? `<div class="streset"><button class="btn sm ghost" onclick="stepReset('${id}')">Reset steps</button></div>` : '')
    + `<ol class="stepper tsteps">${steps.map((x, i) => { const [ti, tx] = stepParts(x); const on = s.d.includes(i), shut = stepReq(steps).some(j => j < i && !s.d.includes(j)); // locked until the required steps before it are done
      return `<li class="${on ? 'done' : ''}${shut ? ' off' : ''}"><button class="sn" onclick="stepTog('${id}', ${i})" title="${on ? 'Mark not done' : 'Mark done'}">${on ? icon('check') : i + 1}</button>`
        + stHead(esc(ti)) + `<span>${esc(tx).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</span>${x.a ? `<div class="btnrow">${x.a()}</div>` : ''}${x.u ? x.u(s) : ''}</li>`; }).join('')}</ol>`;
}
// Bundle ID row: current value (copy) + Change (edit dialog w/ live check, suggestion = com.<gh owner>.<app>)
function bundleRow(stack) {
  const b = BUNDLE[cur] || {};
  return `<div class="keys${stack ? ' st' : ''}"><div><span>Bundle ID</span><small>${b.id ? `<a href="#" title="Copy" onclick="copy(BUNDLE[cur].id);return false">${esc(b.id)}</a>` : '<span class="faint">not set</span>'}
    ${b.file || b.suggest ? ` <a href="#" onclick="bundleEdit();return false">Change</a>` : ''}</small></div></div>`;
}
const BID_OK = s => /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(s);
function bundleEdit() {
  const b = BUNDLE[cur] || {}, v = b.id || b.suggest || '';
  dlgTop(`<h2>Bundle ID${infoI("Your app's ID at Apple. Changing it after the first release makes it a different app.")}</h2>
    ${field('ID', `<input id="bidIn" class="mono" value="${esc(v)}" oninput="bidPrev()">`)}
    ${b.suggest && b.suggest !== v ? `<div class="btnrow"><button class="btn sm ghost" onclick="$('bidIn').value='${esc(b.suggest)}';bidPrev()">Use ${esc(b.suggest)}</button></div>` : ''}
    <p id="bidMsg" class="dim" style="font-size:var(--fs)"></p>
    <div class="btns"><button class="btn ghost" onclick="closeTop()">Cancel</button><button class="btn primary" id="bidSave" onclick="bundleSave()">Save</button></div>`);
  bidPrev(); $('bidIn').focus();
}
function bidPrev() {
  const v = $('bidIn').value.trim(), ok = BID_OK(v), b = BUNDLE[cur] || {};
  $('bidMsg').className = ok ? 'dim' : 'err';
  $('bidMsg').innerHTML = ok ? `Apple App ID <b>${esc(v)}</b> | written to <span class="mono">${esc(b.file || '(no config found)')}</span>` : 'Use letters, digits and -, split by dots, like com.you.app';
  $('bidSave').disabled = !ok || !b.file;
}
async function bundleSave() {
  try { await call('bundle_id_set', {pid: cur, id: $('bidIn').value.trim()}); delete BUNDLE[cur]; closeTop(); drawServices(); }
  catch (e) { $('bidMsg').className = 'err'; $('bidMsg').textContent = e; }
}
const APPLE_CERTS = 'https://developer.apple.com/account/resources/certificates/add';
// repo secret names cached per project ∵ gh round trip; refreshed after a send
const SECRETS = {};
// Mac signing for CI builds: the Apple keys from .env go to the repo's Actions secrets
const MACK = ['APPLE_CERTIFICATE', 'APPLE_CERTIFICATE_PASSWORD', 'APPLE_SIGNING_IDENTITY', 'APPLE_TEAM_ID', 'APPLE_ID', 'APPLE_PASSWORD'];
async function macSecrets() {
  try { await call('gh_secrets_set', {pid: cur, keys: MACK}); SECRETS[cur] = await call('gh_secrets', {pid: cur}).catch(() => null); toast('Mac signing keys sent to GitHub', 'ok'); drawRight(); }
  catch (e) { toast(String(e), 'err'); }
}
// every missing key of a service (or just `only`) in one dialog, written into the project's .env (values never go through Claude)
function fillKeys(id, only) {
  const x = SERVICES[id], miss = (only || x.keys).filter(k => !envKeys.have.has(k)), files = envKeys.files.map(f => f.file);
  if (!miss.length) return toast('Already set');
  dlgTop(`<h2>${esc(x.name)} keys${infoI("Saved in the project's .env file, hidden from Pubbi. Leave a field empty to skip it.")}</h2>
    <div class="sc" style="border:0;padding:0;background:none">${miss.map(k => field(`<span class="mono">${k}</span>`, /KEY$|JSON/.test(k) && /PRIVATE|JSON/.test(k)
      ? `<textarea data-k="${k}" rows="3" class="mono"></textarea>` : `<input data-k="${k}" class="mono">`)).join('')}
    ${field('File', `<select id="fkFile">${options(Object.fromEntries((files.length ? files : ['.env']).map(f => [f, f])), files[0] || '.env')}</select>`)}</div>
    <p id="fkMsg" class="err" style="font-size:var(--fs)"></p>
    <div class="btns">${guideOf(id, miss) ? `<button class="btn ghost" onclick="closeTop(); svcGet('${id}')">${icon('key')}Step by step…</button><span class="grow"></span>` : ''}<button class="btn ghost" onclick="closeTop()">Cancel</button><button class="btn primary" onclick="saveKeys()">Save</button></div>`);
  topDlg().querySelector('[data-k]')?.focus();
}
async function saveKeys() {
  const file = $('fkFile').value;
  try { for (const el of topDlg().querySelectorAll('[data-k]')) if (el.value.trim()) await call('env_set', {pid: cur, file, key: el.dataset.k, value: el.value.trim()}); }
  catch (e) { $('fkMsg').textContent = e; return; }
  closeTop(); svcRedraw();
}
async function drawCloud() {
  const box = $('gcloud'), p = P();
  if (!box) return;
  const g = await call('gcloud_info', {pid: cur}).catch(e => ({installed: true, error: String(e)}));
  if (!$('gcloud')) return;
  if (!g.installed) {
    box.innerHTML = `<p class="hint">Cloud projects, APIs and billing go through Google's own gcloud CLI.</p><button class="btn primary block" onclick="install('gcloud', this).then(ok => ok && drawCloud())">${icon('cloud')}Install gcloud</button>`;
    return;
  }
  const list = x => Array.isArray(x) ? x : [], err = g.error || [g.accounts, g.projects].find(x => x?.error)?.error;
  const accts = list(g.accounts).map(a => a.account), projs = list(g.projects);
  const on = new Set(list(g.apis).map(a => a.config?.name || a.name?.split('/').pop()));
  const id = p.name.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^[^a-z]+/, '').slice(0, 23) + '-' + Math.random().toString(36).slice(2, 6);
  const con = path => `https://console.cloud.google.com/${path}?project=${encodeURIComponent(p.gcp)}`;
  box.innerHTML = field('Google account', `<div class="row"><select class="grow" onchange="setP({gaccount:this.value}).then(drawCloud)">${options({'': 'gcloud default', ...Object.fromEntries(accts.map(a => [a, a]))}, p.gaccount)}</select>
      <button class="ib" title="Add a Google account" onclick="gLogin(this)">${icon('plus')}</button></div>`)
    + field('Cloud project', `<select onchange="setP({gcp:this.value}).then(refresh).then(svcRedraw)">${options({'': 'None', ...Object.fromEntries(projs.map(x => [x.projectId, `${x.name} (${x.projectId})`]))}, p.gcp)}</select>`)
    + `<div class="row"><input id="gNew" class="grow mono" value="${esc(id)}" title="6-30 characters: lowercase letters, digits, hyphens"><button class="btn" onclick="gDo('create', $('gNew').value.trim())">Create</button></div>`
    + (p.gcp ? field('Billing', `<select onchange="gDo('billing', this.value)">${options({'': g.linked?.billingEnabled ? 'Linked' : 'Not linked',
      ...Object.fromEntries(list(g.billing).filter(b => b.open).map(b => [b.name.split('/').pop(), b.displayName]))}, (g.linked?.billingAccountName || '').split('/').pop())}</select>`)
    + `<div class="fl"><span>APIs</span><div class="box" style="margin:0">${Object.entries(APIS).map(([api, l]) => optRow(esc(l), `<span class="mono">${api}</span>`,
      sw(on.has(api), `gDo('api', '${api}', this.checked, this)`))).join('')}</div></div>
    <div class="fl"><span>Sign in with Google${infoI('Set up the consent screen and a client in Google, then fill in the keys below.')}</span></div>
    <div class="btnrow"><button class="btn sm" data-url="${con('auth/overview')}">Consent screen</button><button class="btn sm" data-url="${con('auth/clients')}">Clients</button><button class="btn sm" data-url="${con('home/dashboard')}">Console</button></div>` : '')
    + `<p id="gMsg" class="${err ? 'err' : 'hint'}" style="font-size:var(--fs);margin:0">${esc(err || '')}</p>`;
}
async function gDo(action, arg, on, el) {
  if (!arg) return;
  $('gMsg').className = 'hint'; $('gMsg').textContent = 'Working…';
  try { await call('gcloud_do', {pid: cur, action, arg, on}); if (action === 'create') { await setP({gcp: arg}); await refresh(); return svcRedraw(); } drawCloud(); }
  catch (e) { $('gMsg').className = 'err'; $('gMsg').textContent = e; if (el) el.checked = !on; }
}
async function gLogin(btn) {
  btn.disabled = true; $('gMsg').textContent = 'Finish signing in in your browser…';
  try { await call('gcloud_login'); drawCloud(); } catch (e) { $('gMsg').textContent = e; btn.disabled = false; }
}

const PRESETS = {
  'Google OAuth': ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI'],
  'Apple Sign in': ['APPLE_CLIENT_ID', 'APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY'],
  'GitHub OAuth': ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET'],
  'Stripe': ['STRIPE_SECRET_KEY', 'STRIPE_PUBLISHABLE_KEY', 'STRIPE_WEBHOOK_SECRET'],
  'Database': ['DATABASE_URL'],
};
const shown = {};
// .env lives beside the project's services as the "Secrets" fold (closed by default); redraw = both
const drawEnv = () => drawServices();
const secretsFold = files => fold('svc-secrets', 'Secrets' + infoI('.env files. Values stay hidden until you show them.'), envHtml(files), 0,
  `<span class="pill dim">${files.length} file${files.length === 1 ? '' : 's'}</span>`);
// .env values into the system keychain or back into the file; the switch goes back if that fails
async function envVault(el) { el.disabled = true; try { await call('env_vault', {pid: cur, on: el.checked}); toast(el.checked ? 'The values are in the keychain now. The file keeps only the names.' : 'The values are back in the .env file.', 'ok'); } catch (e) { el.checked = !el.checked; toast(String(e), 'err'); } el.disabled = false; drawEnv(); }
function envHtml(files) {
  return (P().hide_env ? '<p class="hint">Pubbi can\'t read these files.</p>' : '')
    + files.map(f => `<div class="envfile"><div class="row"><b class="grow mono">${esc(f.file)}</b>
      ${f.ignored === false ? `<span class="pill err">not git-ignored</span><button class="btn sm ghost" onclick="call('env_ignore', {pid:cur, file:'${esc(f.file)}'}).then(drawEnv)">Ignore it</button>` : f.ignored ? '<small class="ok">git-ignored</small>' : ''}</div>
      ${f.file === '.env' ? optRow('Keep the values in the keychain' + infoI('The file keeps only the names. Run, Build, Deploy and your ! commands get the values; the AI and scripts it starts never do.'), '', sw(f.vault, `envVault(this)`)) : ''}
      ${f.keys.map(([k, v]) => { const id = f.file + ':' + k; return `<div class="kv"><span class="k sel">${esc(k)}</span>
        <span class="row" style="gap:0"><button class="ib" title="${shown[id] ? 'Hide' : 'Show'}" onclick="shown['${esc(id)}']=!shown['${esc(id)}']; drawEnv()">${icon('eye')}</button><button class="ib" title="Copy" onclick='navigator.clipboard.writeText(${esc(JSON.stringify(v))})'>${icon('copy')}</button><button class="ib" title="Edit" onclick="editKey('${esc(f.file)}', '${esc(k)}')">${icon('pen')}</button><button class="ib" title="Delete" onclick="keyDel('${esc(f.file)}', '${esc(k)}')">${icon('trash')}</button></span>
        <span class="v sel">${v ? (shown[id] ? esc(v) : '•'.repeat(Math.min(24, v.length))) : '<i>empty</i>'}</span></div>`; }).join('')}
      <div class="row" style="margin-top:8px"><input class="grow mono" placeholder="NEW_KEY" id="nk-${esc(f.file)}"><button class="ib" title="Add" onclick="editKey('${esc(f.file)}', $('nk-${esc(f.file)}').value)">${icon('plus')}</button>
      <select onchange="preset('${esc(f.file)}', this.value); this.value=''"><option value="">Preset…</option>${Object.keys(PRESETS).map(k => `<option>${k}</option>`).join('')}</select></div></div>`).join('')
    + `<div class="row"><input id="newEnv" class="mono" value="${files.length ? '.env.local' : '.env'}" style="width:130px"><button class="btn" onclick="setKey($('newEnv').value, 'EXAMPLE_KEY', '')">New file</button></div>`;
}
async function setKey(file, key, value) {
  try { await call('env_set', {pid: cur, file, key, value}); } catch (e) { say(e); }
  svcRedraw();
}
async function keyDel(file, key) { if (await sure(`Delete ${key} from ${file}?\n\nThe value is removed from the file and can't be restored.`, 'Delete', 'Cancel', undefined, true)) setKey(file, key, null); }
function editKey(file, key) {
  if (!key) return;
  dlgTop(`<h2 class="mono">${esc(key)} <small class="dim">${esc(file)}</small></h2><textarea id="ev" rows="4" style="width:100%" class="mono" placeholder="Value (paste multi-line keys as they are)"></textarea>
    <div class="btns"><button class="btn ghost" onclick="closeTop()">Cancel</button><button class="btn primary" onclick="setKey('${esc(file)}', '${esc(key)}', $('ev').value); closeTop()">Save</button></div>`);
}
async function preset(file, name) {
  if (!name) return;
  const have = (await call('env_list', {pid: cur})).find(f => f.file === file)?.keys.map(k => k[0]) || [];
  for (const k of PRESETS[name]) if (!have.includes(k)) await call('env_set', {pid: cur, file, key: k, value: ''});
  drawEnv();
}

