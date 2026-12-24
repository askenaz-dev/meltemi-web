## Decisions

- Use the shipped onboarding exercise. The public guide links the private release with its access requirement and describes the local source setup. A public installer would require a distribution decision by the owner.
- Use the existing home sea on the Forge page. This keeps its still image, motion preferences and pause behavior with no new renderer.
- Use native controls for the walkthrough and film. Keep the narrative in the HTML for keyboard users, readers without scripts and people who prefer text. Motion highlights the change in the diagram. The visitor controls the pace.
- Render localized films with HyperFrames outside the site build. Local posters and `preload="none"` keep the video off the initial request path. Use a same-origin media directive in the existing CSP. A remote player would require a third party on each visit.

## Interfaces

`packages/site/public` serves the two homes, the Forge guides, the product marks and the videos. The existing product and policy pages link to the new guides. `site.css` uses the desktop tokens. The site build, `@meltemi/ocean`, the IDE release markers and the identity session contract retain their existing interfaces.

`test/site.test.ts` checks language pairs, links, policy, product availability and media. `scripts/browser.ts` checks playback and the walkthrough against the local Worker with external requests blocked. The video is authored locally from the onboarding example, the Forge profile catalog and the IDE's browser fixture.
