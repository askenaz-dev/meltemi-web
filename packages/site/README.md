# `packages/site`

The product site of the Meltemi family, served at `meltemi.dev` as the static assets of a
Cloudflare Worker with no code: hand-written HTML in English and Spanish, the IDE's design
tokens, `_headers` and `_redirects`, and the sea in motion. No framework: the pages are what is in
`public/`, and the build adds `public/assets/` (the module scripts bundled from `src/` and the
still pictures of the sea), which Git ignores. Every word, link and download works without a
script ([decision 0006](../../docs/decisions/0006-site-in-motion.md)).

Written by the OpenSpec change
[`product-site`](../../openspec/changes/product-site/proposal.md). The decisions are in
[`docs/decisions/0001`](../../docs/decisions/0001-family-repositories.md) and
[`0003`](../../docs/decisions/0003-family-web-on-cloudflare.md), amended by [`0006`](../../docs/decisions/0006-site-in-motion.md).

## Pages

```
public/
├── index.html  es/index.html              the family home, walkthrough and film
├── ide/  es/ide/                          the Meltemi IDE: index, method/, agents/, downloads/
├── diagrams/  es/diagrams/                Meltemi Diagrams: open the app, install, the account
├── forge/  es/forge/                      Meltemi Forge: installation, profiles, first session
├── privacy/  terms/  es/privacy/  es/terms/
├── 404.html                               English, with a way to the Spanish home
├── media/                                 screenshots, product marks, MP4 films and posters
├── tokens.css  site.css                   the IDE's tokens; the site's one stylesheet
└── _headers  _redirects                   the policy of every path; the old addresses
```

Every page is an `index.html` in its folder, linked with root-relative addresses and a trailing
slash (`/ide/method/`), and every page has a twin in the other language at the same path under
`/es/`. A page declares `<html lang>` and three alternates: `en` and `x-default` point at the
English page, `es` at the Spanish one.

## Preview and checks

```bash
pnpm site:dev     # build, then wrangler dev on http://localhost:8789: clean URLs, _redirects and _headers as in production
pnpm test         # the checks of the site, with the rest of the workspace
pnpm site:browser # build, serve on 127.0.0.1 and drive the installed Chrome through every page
```

`pnpm site:browser` needs Chrome installed, or `MELTEMI_BROWSER` naming a Chromium build. It
downloads nothing, and a request beyond this machine fails it. Words after it run only the checks
whose names contain them.

The port is the `SITE_URL` the identity service's `.dev.vars` names, beside the identity service
on 8787 and the Diagrams Worker on 8788.

`test/site.test.ts` walks `public/` and reports every offender by page and address: each page has
its twin, `<html lang>` and alternates; Spanish pages link Spanish pages; every internal link
(and anchor) leads to a file; no script, style, form, event handler or resource from another
origin; the twins link the same external places (each language's readme of the IDE repository
counts as one); the old addresses redirect with a 301 and the policy headers are set; the Diagrams
page opens the app and gives the exact install command; every header links the documentation
portal (`docs.meltemi.dev`) in its language, and the Diagrams and IDE pages lead their
documentation buttons there; the privacy notice says what a question to its "Ask the docs"
reaches, and states the inventory; the downloads pages name no version; and **no page still says `OWNER-CONTACT`**.

## Editing a page

1. Edit the English page and its Spanish twin in the same change: same structure, same facts,
   the same external links. Spanish is natural Latin American Spanish, not a word-for-word copy.
2. Use the classes of `site.css` (`hero`, `card` in a `grid`, `btn`, `notice`, `tableWrap`,
   `state`, `figure`, `details`); do not add a script, inline style or external resource: the
   policy in `_headers` would block them and `pnpm test` refuses them first.
3. A new page is `public/<name>/index.html` and `public/es/<name>/index.html`, linked from the
   navigation or the page that introduces it.
4. Run `pnpm site:dev` and read the page in both languages, then `pnpm test`.

## The product tour

The homes use native radio controls to show the onboarding example in three steps. The player
loads the corresponding `media/tour-{en,es}.mp4` on request. If the server returns the entire
file without a seekable range, `src/site.ts` uses a local Blob for seeking. Each film has a WebP
poster and a text version on the page. The browser suite checks both languages.

The 40-second films were rendered with HyperFrames 0.10.69 at 1280 × 720, 30 fps. The source
material comes from Forge's `docs/examples/ide-session/onboarding.meltemi` and
`docs/windows-quickstart.md`. The drawings are exports from the Diagrams CLI. The composer and
saved revision panel use the IDE's `desktop/ui/tests/forge-browser.mjs` fixture with the onboarding
example. The films are static assets in the site build.

The Forge symbols come from `marca/simbolos/{claro,oscuro}.svg` in Forge at
`64c34f4387d172869525b907851fe48c249a1454`. The Diagrams glyph comes from
`brand/meltemi-diagrams-glyph.svg` in Diagrams at `43cb160451f21cc91134456f1ac9f72192e1872f`.

## The tokens

`public/tokens.css` is a copy of the design tokens of the IDE's desktop client
(`desktop/ui/src/app.css`, whose normative source is the IDE repository's `design-system/`). Its
header names the commit it was copied from. Never edit a value here: change the client's token and
copy it across. After the IDE's tokens change, or to check the copy:

```bash
pnpm site:tokens --ide C:\meltemi\repositories\ide
```

The script compares **every** `--name: value;` declaration (the design tokens are `--bg`,
`--surface`, `--text` and the rest; only two carry the `--mel-` prefix), light and dark blocks,
as the ordered list of values of each name. It fails naming the token when the site has one the
client lacks or a value the client does not declare for it, and it refuses fewer than 30 tokens.
Exit 0 means every token matches, 1 a divergence, 2 a bad argument or an unreadable file. This is
the replacement for the IDE repository's `core/meltemid/tests/site.rs`, which leaves with its
`site/` folder.

## Where the pages come from

The IDE's four pages and their Spanish twins, `site.css`, `tokens.css` and the two screenshots were
moved from `site/` of the IDE repository, and the three brand SVGs (`meltemi-mark-gradient.svg`,
`meltemi-lockup-dark.svg`, `meltemi-lockup-light.svg`) from its `brand/`, all at the commit
**`463c34e8cda2043536abd85ccab67314b3289cca`** of `askenaz-dev/meltemi`. The IDE's release
workflow staged those SVGs into `site/media/` at publish time, so the folder alone never had them;
`site/CNAME` was a GitHub Pages file and is not copied. Only the links of the moved pages changed
(to the new structure); their words are the IDE's.

`media/tui-sessions.svg` was copied again, byte for byte, from `docs/media/` of the IDE at the
commit **`bd72c637d232f12edd5bc554f3e70bbaed16518f`** (2026-10-28). Until then the site carried a
hand-fixed copy: the IDE's generator (`tui/examples/capture_svg.rs`) wrote `--` inside an XML
comment, which made the file invalid XML, and its reversed runs had no monospace face. The
generator now writes a well-formed file with both text classes in the monospace face, a docs lint
in the IDE checks every SVG of `docs/media/`, and the capture shows the sessions view grouped by
project and state. Later refreshes copy the file as it is: on 2026-10-28 it was copied again from
the IDE's commit **`ec223233061391ff5d9206b3e603c89be415056e`** (change `enfasis-con-color`), where the TUI paints what it
emphasises in the brand's blue instead of reverse video and the capture carries those colours.

The old GitHub Pages addresses (`/method.html`, `/es/downloads.html`…) redirect with a 301 to the
page that now holds their content, and `/media/meltemi-mark-gradient.svg` keeps answering.

## The owner's part

The privacy notice and the terms are plain-language drafts, not legal advice. They say
`OWNER-CONTACT` where the contact address goes; put the address there in all four pages and
read the drafts before the site is published.

## Deployment

`.github/workflows/deploy.yml` uploads `public/` with `wrangler deploy` after successful push CI
for the current `main` SHA. Older recovery runs do not roll production back. See
[RELEASING.md](../../RELEASING.md) for validation and recovery.
Everything else is declared in `packages/infra` and applied by its pipeline: the Worker
`meltemi-site` itself, the zone `meltemi.dev`, and the Custom Domain `meltemi.dev` that replaces
the GitHub Pages records when `apex_on_github_pages` turns `false`. `wrangler.jsonc` therefore has
no route and keeps `workers_dev` and `preview_urls` off.
