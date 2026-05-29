# AGENTS.md

## Project Overview

Lens Finder is a demo web app that simulates an image-search style recommendation flow.
It must not perform real image recognition, image matching, or visual search.

The expected user flow is:

1. A user uploads an image.
2. The UI shows a short "searching" style animation.
3. The app always displays: `画像から該当コンテンツを検出できませんでした`
4. The app then shows one random recommendation from `data/recommendations.json`.

## Non-Negotiable Product Rules

- Do not implement real image recognition, OCR, visual embeddings, image similarity search, or third-party image search.
- Make it clear in README and UI copy that this is a demo feature and does not compare uploaded images.
- Treat uploaded images as temporary demo inputs.
- The search flow must always continue to the recommendation display.
- If API persistence fails, the user-facing flow should still continue through the recommendation display whenever possible.
- Authentication must be switchable by `AUTH_PROVIDER`.
- Only `AUTH_PROVIDER=demo` needs to work in the first implementation phase.
- Keep the auth structure ready for future Google OAuth and X OAuth providers.

## Technical Stack

- Node.js
- Express
- Supabase Postgres
- Vanilla HTML, CSS, and JavaScript
- Multer
- dotenv
- Local URL: `http://127.0.0.1:5173`

Keep this stack unless the user explicitly changes the project direction. Frontend files belong under `public/`.

## Recommended Structure

```text
.
├── data/
│   └── recommendations.json
├── public/
│   ├── css/
│   └── js/
├── src/
│   ├── auth/
│   ├── config/
│   ├── db/
│   ├── routes/
│   └── services/
├── uploads/
├── schema.sql
├── supabase/
│   └── schema.sql
├── package.json
├── .env.example
└── README.md
```

## Implementation Notes

- Prefer small modules with clear boundaries.
- Keep demo auth isolated under `src/auth`.
- Add future OAuth providers behind the same auth interface rather than branching throughout routes.
- Keep recommendation loading separate from upload handling.
- Avoid storing uploaded file contents in the database; store metadata only if needed.
- If upload retention is added, make cleanup behavior explicit.

## Project-Wide Rules

### Security and Secrets

- Do not hard-code secrets, OAuth credentials, session secrets, API keys, or tokens.
- Load configuration from environment variables through `.env` in local development.
- Do not commit `.env`, database files, or real uploaded files.
- OAuth access tokens should not be stored in the database by default.
- If token storage becomes necessary later, document the reason and add encryption or another explicit protection strategy first.
- Cookies should use `HttpOnly` and `SameSite=Lax` by default.
- Use `Secure` cookies when running behind HTTPS in production.

### Upload Handling

- Accept only `image/*` uploads.
- Reject files larger than 8 MB.
- Generate randomized stored filenames.
- Never use the original filename as part of a filesystem path.
- Store original filenames only as optional metadata.
- Keep uploaded file contents out of Supabase Postgres.
- Keep `SUPABASE_SERVICE_ROLE_KEY` server-side only. Never expose it in `public/` or client JavaScript.
- Treat uploaded files as temporary demo data unless a retention policy is explicitly added.

### Demo Search Behavior

- The app must not infer content from uploaded images.
- The app must always show: `画像から該当コンテンツを検出できませんでした`
- The app must then show one random recommendation from `data/recommendations.json`.
- Recommendation selection must not depend on image contents.
- Server-side logging or DB failures must not block the user from reaching the recommendation result if the upload itself was accepted.

### Frontend and UI

- Keep frontend code in `public/`.
- Use vanilla HTML, CSS, and JavaScript.
- Make UI responsive enough for smartphone widths.
- Clearly state in the UI that this is a demo feature and does not perform image matching.
- Do not copy specific brand logos or proprietary images without permission.
- Use original, licensed, generated, or clearly placeholder visual assets.

### Data and Git Hygiene

- Keep sample recommendations in `data/recommendations.json`.
- Keep real runtime databases ignored from Git.
- Keep real files inside `uploads/` ignored from Git.
- Commit placeholder files such as `.gitkeep` only when needed to preserve folders.

### Verification

- After implementing a new feature, run either a startup check or an appropriate test.
- Prefer focused tests for services and route behavior as the project grows.
- For UI changes, verify that the app still works at `http://127.0.0.1:5173` and does not break on narrow screens.
