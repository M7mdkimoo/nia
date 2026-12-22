# Lemma

One sourced idea and one recall question a day. Lemma is a static, installable web app. It works without an account or a backend. There are no ads, analytics, payment flows or external links inside the cards.

## Content

`cards.json` contains the whole card bank. To add a card, append it to `cards`, keep its `id` unique and permanent, and follow the same fields as the other cards. Use `headline`, `body`, `why`, `topic`, structured `citation` and `question` (`prompt` and `answer`; `options` and `correct` are optional). Keep `quote` under 60 words, and include it only if it matches the listed public-domain edition. Set `rights` to `paraphrase-only` and omit `quote` otherwise. Keep source URLs as editorial metadata, not external navigation in the reader. The old `questions.js` file is not loaded by this release. The app preserves already assigned daily cards by ID. New readers begin at the first card; after finishing the current bank, the daily rotation repeats.

The default interface is English, and there are 15 additional interface languages. Card bodies, quiz text and quotations are in English. Quotations from books display the credited English translation, not a new translation prepared for the app.

## Development and hosting

Serve the repository through HTTP locally (for example `python -m http.server`) or through GitHub Pages. There is no build step. The app shell and last downloaded bank are available offline after the first successful load. The review schedule is anchored at 1, 3 and 7 days after a miss; repeated misses restart the schedule. If a review is late, the next stage never becomes due again on the same day. Spoken playback requires an English browser/OS voice. It advances by section and then to the next available due or saved card rather than skipping ahead to tomorrow.

## Pi Browser

`progress.js` is the identity, progress and entitlement boundary. Only it reads or writes storage. It keeps the existing local history where possible and uses local storage for progress regardless of whether the user connects to Pi. An optional Pi SDK v2 connection appears only in Pi Browser and loads the SDK only when selected. The account display is session-only: it does not persist access tokens, use client identity to grant access, or claim cross-device sync.

This repository is not a Pi Developer Portal registration or an Ecosystem listing. The owner can configure a project and its validation file later. For server-backed progress, add a backend to verify the SDK token with Pi before keying any record by user ID; replace the local provider rather than putting SDK calls into the reader. Set hosting headers for any future listing as called for by the current Pi developer documentation. Leave payments disabled for v1.
