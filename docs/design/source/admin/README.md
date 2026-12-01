# Admin screens (slice 1b)

Approved by Favour on 2 Dec 2026. Phone first: every screen works one-handed at 360 px (FR-6.7). On a laptop the same screens sit in a centred column; there are no separate desktop layouts.

Each `Admin<Name>.dc.html` file is the light design. `Admin<Name>Dark.dc.html` only imports it with the dark theme. Read the light file: styles are inline, and every `{{t.<token>}}` is a design token. The token values are in the `renderVals()` script at the bottom of each file and in CLAUDE.md. Placeholder text in square brackets, such as `[Your next project]`, is not content.

| File | Screen | FRs |
| --- | --- | --- |
| AdminSignIn | Sign in with GitHub | FR-5.1, FR-5.3 |
| AdminDenied | Any other GitHub account: signed out, nothing changed | FR-5.1 |
| AdminHome | Links to every section, View site, Sign out | FR-5.3 |
| AdminProjects | Projects in order, featured star (up to 4), move up and down, drafts dashed, New project | FR-6.1, FR-6.3 |
| AdminProjectEdit | Draft or published, card fields with counters, links, case study sections, images link, delete; Preview and Save pinned at the bottom | FR-6.1, FR-6.4, FR-6.5, FR-6.8 |
| AdminImages | Cover first, alt text required (error state shown), caption, reorder, replace, delete, compression and upload progress | FR-6.2 |
| AdminProfile | Hero copy, bio, portrait, email and links, resume upload | FR-6.5, FR-6.6 |
| AdminFacts | Fact card order, card editor with doodle picker and desktop size; the distance card moves but has fixed text | FR-6.9 |
| AdminExperience | List and entry editor with bullets and certificate upload; Education, Leadership roles and Skills use the same pattern | FR-6.5, FR-6.10 |
| AdminDialogs | Leave without saving, delete confirmation, saved message, save error | FR-6.8 |

Decisions made with these designs (2 Dec 2026): up and down buttons on every screen size instead of drag (FR-6.3); a new project's first publish waits for the deploy hook, about 2 to 3 minutes (FR-6.4).
