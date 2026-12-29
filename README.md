# CSSLAB Cinema Club

**A movie nomination, voting, and watch-history platform for the CSSLAB community.**

CSSLAB Cinema Club brings the entire movie-night experience into one place. Members can nominate films, vote on what to watch next, participate in special head-to-head matchups, and share ratings and reviews after screenings.

**Website:** [CSSLAB Cinema Club](https://barry0708.github.io/csslab-cinema/)  
**Source code:** [GitHub Repository](https://github.com/Barry0708/csslab-cinema)

## Features

### Movie Nominations
- Search for and nominate movies to the shared candidate pool.
- Browse movie posters, descriptions, and trailer links.
- Sort candidates by vote count or personal voting status.

### Movie Voting
- Administrators can start voting rounds, set deadlines, and schedule screenings.
- Members can submit their selections and change their votes while voting is open.
- Vote counts and voter information appear after voting begins.
- Completed rounds display the winning movie and final results.

### Special Duels
- Run separate, single-choice voting rounds between selected movies.
- Handle tied results with a dedicated tiebreaking flow.
- Enjoy distinct visuals and animations for head-to-head matchups.

### Watch History and Reviews
- Keep an archive of previously screened movies and viewing dates.
- Rate watched movies and share personal reviews.
- Revisit past screenings and the club's movie history.

### Accounts and Administration
- Support Google sign-in with National Cheng Kung University accounts, depending on deployment configuration.
- Allow members to customize their display names.
- Provide administrative controls for movies, voting rounds, and watch history.
- Include Discord notification management functionality.

## How It Works

1. Sign in to the website.
2. Browse the candidate pool or nominate a movie.
3. Once voting opens, select your preferred movies and submit your ballot.
4. Check the results when voting closes, or join a special duel when available.
5. After a screening, visit the watch history to leave a rating or review.

## Tech Stack

| Component | Technology |
| --- | --- |
| Frontend | React, TypeScript |
| Icons | Lucide React |
| Bundler | esbuild |
| Static site files | `docs/` |
| Backend API | Cloudflare Workers |
| Data storage | Cloudflare D1; optional private Google Sheets backend |
| Authentication | Google Identity Services (when enabled) |

The frontend source is located in `frontend/`, while the generated static site files are stored in `docs/`. Movie, voting, and account data are retrieved through the backend API.

## Local Development

Requires Node.js and npm.

```bash
cd frontend
npm install
npm run build
```

The build command bundles the frontend into `docs/ui.js` using esbuild.

The API endpoint is configured in `docs/config.js`. A working backend and the appropriate authentication configuration are required for the full website to function.

For the optional Google Sheets backend and D1 migration procedure, see
[`backend/SHEETS_SETUP.md`](backend/SHEETS_SETUP.md). The production Worker
continues using D1 until its Sheets cutover flag is enabled.

---

Built for the CSSLAB Cinema Club community.
