# AGENT.md: Zubaan backend prototype

Read the code before changing behavior. This file describes the current chapter-based prototype; if it conflicts with implementation, report the discrepancy and follow the user's scope.

## 1. Product and scope

Help learners practice useful English through authored exercises and short scripted Challenges, with native-language support and spaced review. Current loop: onboarding → placement → sequential chapter path → attempt → first results → learner memory → progress/review. Challenges use embedded deterministic dialogue, not LLM roleplay. Speech is a separate STT/TTS API.

Keep the prototype minimal. Secure auth, payments, streaming, pronunciation scoring and infrastructure expansion require an explicit task. Do not introduce new dependencies or change providers without discussing the need. Ask about open product/provider/security decisions; do not silently implement speculative choices. Existing task authorization and user preferences take precedence over these defaults.

## 2. Architecture

Strict TypeScript ES modules, Express, MongoDB/Mongoose, Zod, multer, dotenv, pino. Checks use executable TypeScript assertions; do not assume a test framework is installed.

Route → controller → service → model/provider. Routes wire middleware; controllers read validated input and call a service; services orchestrate business logic without req/res; models define persistence; providers wrap vendor requests. App code must not call vendor URLs or import vendor SDKs outside providers. Pure generator/path/review/scoring/matching helpers belong in utils.

Content lives in src/content/chapters/<slug>/chapter.ts plus language bundles such as hi.ts, registered in content/chapters/index.ts and persisted by seed/seedChapters.ts. Placement has its own authored content. Authoring types, validation and translation building are defined in src/content/chapters/authoring.ts, src/validators/chapterValidator.ts and src/content/chapters/build.ts.

Models: User, Item/ItemTranslation, Exercise/ExerciseTranslation, Chapter/ChapterTranslation, LearnerItem, ChapterProgress, LessonAttempt, Conversation, SpeechLog. LessonAttempt covers chapter and review attempts; lessonId in attempts/conversations is an internal Chapter reference, not a public lesson identifier.

## 3. Contract and behavior rules

- Public base /api; identity currently comes from x-user-id loaded by attachUser, not JWT. Health/audio/onboarding are public. DEV_TOOLS=false hides dev routes with 404 before identity checks.
- Validate requests with Zod middleware, use res.locals.validated and asyncHandler, throw ApiError. Error envelope is error.message with optional error.code. Do not claim unmatched Express routes already share that envelope.
- Native response fields are native/promptNative; lang identifies resolved content language. Only hi bundles are published. Keep bundle filenames and language maps. Chapter Challenges expose chapterSlug/lessonOrder, never lessonId. Preserve saved snapshots and normalize old public fields on reads.
- Authoritative Challenge response contract: GET /chapters/:slug/lessons/:order returns chapterSlug, lessonOrder, resolved lang and meta. Starting a Challenge attempt returns those public lesson identity/language fields and stores a snapshot with lang, localized title, chat, sentences, turnCount and scoringRule. Conversation start, turn and read responses expose resolved lang; AI messages expose native, while script turns provide native, repeatNative, hint.native and closingNative. The implementation is in src/services/chapterService.ts, src/services/attemptService.ts and src/services/conversationService.ts.
- Historical Challenge reads normalize old public field names, default a missing lang to hi, and fill missing line-translation fields from the current Hindi-authored script without changing saved English. Exact English matches are preferred; for legacy directions repeats that no longer match current wording, use the same turn's current repeat translation, and use the current closing translation when closingNative is absent. This supports loading and resuming historical conversations; do not rewrite their played script.
- First exercise result counts once, including learner-memory changes. Duplicates return recorded:false. Retry results do not alter memory or score. Strength changes +1 for correct/said, −1 otherwise, bounded 0–5.
- Progress verifies ownership, saved exercise membership, completion, required first results and computed score. Client verdict flags are still trusted; do not claim server-side answer grading. Keep transactions and idempotency/concurrency guards intact.
- Follow computed path restrictions; unlockAll is separate from DEV_TOOLS. Test-out currently requires unlockAll plus a qualifying Challenge score. Do not add a bypass silently.
- Every AI Challenge line, repeat and closing line needs authored native translation. Preserve played English script and first-attempt scoring.
- STT is not pronunciation scoring. Sarvam is the only STT adapter; TTS supports Kokoro and Sarvam. Verify vendor parameters from current vendor documentation before changing integration behavior; never invent latency measurements.
- Never log secrets/raw user audio or store audio in MongoDB. Audio files/URLs and metadata are separate. Keep secrets in .env and maintain .env.example when configuration changes.

## 4. Code style

Write simple, readable TypeScript. Prefer clarity over abstraction; avoid any, keep types/functions small, use clear names and early returns. Comment why, not what. State design reasons in one or two lines so the developer can understand the choice. Add files only when needed. Index queried identifiers; preserve ownership boundaries. Do not refactor unrelated code or rewrite working files for style.

## 5. Workflow

1. Read this file, relevant code and task instructions. State a short plan and assumptions.
2. Make the smallest useful change, preserving unrelated work. Ask about unresolved open decisions when needed; continue safe independent work where possible.
3. Update Section 3 of this tracked file for API/request/response/validation/environment contract changes, and keep the tracked Postman collection examples in sync. Routes, validators, controllers and services remain the runtime source of truth. Explicit user instructions about documentation or commits override this default. Do not commit unless asked.
4. Validate with the checks below. Use safe development DBs; understand fixture writes and cleanup before running checks. Never run cleanup:legacy --apply or other destructive operations without authorization. Seed dry-run before publishing changed content.
5. Report behavior, design reasons, changed files, verification, limitations and remaining debts. Use real check/Postman examples; label projections/fixtures rather than inventing responses.

## 6. Checks before finishing

For application/content tasks run these; for docs-only work verify Markdown, links and code accuracy without unnecessary DB writes. Explain any skipped/unavailable check.

```sh
npm run typecheck
npm run lint
npm run format:check
npm run postman:check
npm run validate:chapters
npm run check:chapters
npm run check:generator
npm run check:chapter-api
npm run check:chapter-flow
npm run check:chapter-path
npm run check:review
npm run check:profile-dev
npm run check:contract
```

Run flow/path/review before standalone contract so captures exist. For content also run seed:chapters -- --dry-run. For compiler/runtime changes run build where appropriate. If touching zubaan-web, follow its AGENTS.md and run its typecheck, lint, format:check and build. Do not add packages merely to perform checks.

Current architecture and debts: Sections 2-3 of this file, with implementation under src/app.ts and src/services/. Endpoint contract summary: Section 3; request validation and runtime behavior are defined by src/routes/, src/validators/, src/controllers/ and src/services/. Authoring constraints: Section 2 plus src/content/chapters/authoring.ts, src/validators/chapterValidator.ts and src/content/chapters/build.ts.
