# product-site Specification

## Purpose
The family's site at meltemi.dev: the static bilingual pages that present Meltemi IDE and Meltemi Diagrams, link their downloads and documentation, and state the privacy and terms of the services the family runs.

## Requirements

### Requirement: The site links the documentation portal
Every page's header navigation SHALL carry "Docs" to `https://docs.meltemi.dev/` in the
page's language; the Diagrams page's documentation buttons SHALL lead to the portal's Diagrams
section and the IDE page's quickstart to its IDE section, in place of GitHub's `docs` folder and
readme; the privacy notice SHALL say that a question typed into the portal's "Ask the docs" is
sent to Cloudflare Workers AI to be answered and is not stored.

#### Scenario: The links
- **WHEN** the checks read `/diagrams/index.html` and `/es/diagrams/index.html`
- **THEN** both link the portal's Diagrams section in their language and no longer link
  `tree/main/docs`, and every page's header links the portal

#### Scenario: The privacy sentence
- **WHEN** the checks read `/privacy/index.html` and `/es/privacy/index.html`
- **THEN** both name Workers AI and say the question is not stored

#### Scenario: A twin that forgot the portal
- **WHEN** the Spanish IDE page lacks the portal link the English one has
- **THEN** `pnpm test` fails naming the link

### Requirement: Continuous sea-to-content transition

The product site's shared hero SHALL have no decorative bottom divider. Its sea drawing
SHALL blend into the page at its lower edge without changing the layout, sailing marks or
interactive boundaries.

#### Scenario: Family landing pages

- **WHEN** Home, IDE or Diagrams is viewed in English or Spanish, in either color scheme
- **THEN** the hero and first content section share a continuous background without a
  horizontal dividing rule or an abrupt edge in the sea drawing.

#### Scenario: Static and narrow presentations

- **WHEN** motion is reduced, JavaScript is unavailable, or the viewport is narrow
- **THEN** the same transition remains visible and the existing text, links, focus indicators
  and applicable animation controls retain their behavior and readability.

### Requirement: The IDE pages' capability table states what the IDE ships
`/ide/` and `/es/ide/` SHALL carry, in their section `state`, one row per capability of the IDE,
each with its name, its state and a note that says what ships and what is missing, as last
verified against the IDE's repository and its latest release. The checks SHALL pin every row's
name, state and note in both languages and SHALL fail naming the page and the row that differs.

#### Scenario: The rows as verified
- **WHEN** the checks read `/ide/` and `/es/ide/`
- **THEN** the mobile companion is "In development" / "En desarrollo" with a note that says it is built from source, tested on an emulator and has no published APK, and the SDK is "Not yet" / "Todavía no" with a note that names the public JSON Schemas

#### Scenario: A row that drifts
- **WHEN** a row's state or note differs from the pinned record, for instance the companion back to "Not yet"
- **THEN** `pnpm test` fails naming the page and the row

### Requirement: The Diagrams page
The English and Spanish Diagrams pages SHALL link the app, the VS Code extension and Diagrams'
section of the documentation portal. Both pages SHALL give the npm install command, name the
installed command and its alias, and carry the same external links.

#### Scenario: The app link and CLI
- **WHEN** the checks read `/diagrams/index.html` and `/es/diagrams/index.html`
- **THEN** both link `https://diagrams.meltemi.dev/` and contain `npm install --global @meltemi/diagrams-cli`, `meltemi-diagrams` and `mdg`

#### Scenario: Twins with different links fail
- **WHEN** the Spanish page lacks a link the English page has
- **THEN** `pnpm test` fails naming the link

### Requirement: The home and Diagrams pages state what the products ship
In both languages, the Diagrams pages SHALL explain that the app works without an account and
what features signing in with GitHub or Google adds. The home and Diagrams pages SHALL show each
feature's verified availability in their tables. The verification record SHALL give its date.

#### Scenario: A state that is not the product's
- **WHEN** a row of the home's state table or of the Diagrams page's account table differs from the recorded verification
- **THEN** `pnpm test` fails naming the page and the row
