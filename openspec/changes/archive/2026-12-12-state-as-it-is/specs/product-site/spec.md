## ADDED Requirements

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
