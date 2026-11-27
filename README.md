# My Angel's day 🥰❣️

A mobile-friendly birthday site starter with entry password, two admin roles, 29-stage survey, 29-question quiz, admin-only results, private chat and private media uploads.

## Important setup notes
- This package is the **website source**, not a live published website. It has not been deployed and has no public URL yet.
- The login secrets are intentionally NOT embedded in the source. Add them as private environment variables in your hosting dashboard.
- Because passwords were shared in chat, use fresh passwords before publishing. Do not reuse personal account passwords.
- Survey wording and quiz questions/options are based on the text supplied. Quiz Q25 accepts both C and D; Q29 accepts any of the four choices.
- The survey copy supplied contains 29 stages when the final farewell is kept as the final stage.

## Services needed
1. A Node.js host such as Render.
2. A PostgreSQL database (Render PostgreSQL or another managed PostgreSQL provider).
3. A Cloudinary account for persistent photo/video uploads.

## Environment variables
Copy `.env.example` values into your host's Environment settings:
- `DATABASE_URL`
- `SESSION_SECRET` (long random value)
- `ENTRY_PASSWORD`
- `ADMIN_USERNAME` / `ADMIN_PASSWORD`
- `SECOND_ADMIN_USERNAME` / `SECOND_ADMIN_PASSWORD`
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`

Set `NODE_ENV=production`.

## Deploy on Render (Android browser)
1. Create a GitHub repository and upload the contents of this folder.
2. In Render, choose **New → Web Service**, connect the repository.
3. Runtime: Node. Build command: `npm install`. Start command: `npm start`.
4. Add a managed PostgreSQL database and set `DATABASE_URL` from its Internal Database URL.
5. Add all other environment variables from the list above.
6. Add Cloudinary credentials so private media survives restarts.
7. Deploy. Open the `onrender.com` URL shown by Render.
8. A custom domain such as `msrm2926.com` must be purchased/owned and configured separately; this project cannot register a domain automatically.

## Known implementation limits / security notes
- Admin and second-admin access is server-side role checked. Results API is admin-only.
- Entry password gates the public survey/quiz routes; it is not a substitute for a strong admin login.
- For production, enable provider-side upload limits and review Cloudinary access settings.
- Chat currently refreshes when opened; real-time live updates can be added later.
- The profile and background art files are the two images supplied in the conversation.
