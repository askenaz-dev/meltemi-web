## ADDED Requirements

### Requirement: Three product paths

Every header SHALL link to Forge in the current language. The home page SHALL introduce each product independently and the Forge page SHALL explain how to use it with Claude Code in a terminal or in the IDE.

#### Scenario: Find the installation path

- **WHEN** a visitor follows Forge from either home page
- **THEN** the guide shows the Windows prerequisites and restricted release link, the source installation commands and the first profile command

### Requirement: Onboarding walkthrough

Both home pages SHALL let visitors examine the diagram, the profile and the session at their own pace.

#### Scenario: Select a step

- **WHEN** a visitor changes the selected step by keyboard or touch
- **THEN** the page shows its example, explanation and product link without a page reload

#### Scenario: Reduced motion and script-free browsing

- **WHEN** a visitor requests reduced motion or disables scripts
- **THEN** all three examples and links remain available without automatic animation

### Requirement: Local film

Each home page SHALL offer a user-initiated film in its language, a text equivalent and a same-origin poster. The browser SHALL defer the video request until playback.

#### Scenario: Play the film

- **WHEN** a visitor chooses to play the film
- **THEN** the native controls play, seek and pause the MP4 under the site's policy

#### Scenario: Media unavailable

- **WHEN** the MP4 cannot load
- **THEN** the walkthrough and text alternative remain readable
