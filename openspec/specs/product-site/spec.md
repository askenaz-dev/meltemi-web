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
Both IDE pages SHALL show a capability table with the pinned names, states and
notes between the capability markers. Before deploying, the renderer SHALL
replace both tables from the verified `capabilities.json` for the latest IDE
release, escaping each value. If the record cannot be used, the committed rows
SHALL stay.

#### Scenario: The rows as verified
- **WHEN** the checks read `/ide/` and `/es/ide/`
- **THEN** each carries the two markers once, and the committed rows match the pinned record in name, state and note

#### Scenario: A row that drifts
- **WHEN** a committed row's state or note differs from the pinned record
- **THEN** `pnpm test` fails naming the page and the row

#### Scenario: A published capabilities file
- **WHEN** the script is given a valid file for version `0.3.0` and the tag `v0.3.0`
- **THEN** both pages carry one row per capability in the file's order, with the state's style and words in each language, and every value escaped

#### Scenario: A file that cannot be used
- **WHEN** the file's version is not the tag's, a state is unknown, a language is missing or the JSON does not parse
- **THEN** the script writes nothing, says why, exits 0, and the committed rows stay

#### Scenario: Markers missing
- **WHEN** one of the two pages lacks its capability markers
- **THEN** the script fails naming the page, before the site is uploaded

#### Scenario: The switch changes no words
- **WHEN** the fixture that mirrors the IDE's record is rendered into the committed pages
- **THEN** the rows equal the committed rows, cell by cell, in both languages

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
