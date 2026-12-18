# AGENTS.md — Engineering Rules for Aibo Fat Fish (大肥魚)

This repository is a mobile-first PWA & Capacitor 8 Android Live2D companion built with React 19, Vite 8, TypeScript, Oxlint, and Vitest on a pure-frontend BYOK privacy architecture.

---

## 1. Commit & Privacy Hygiene
- **Single-purpose commits**: Keep each commit focused on one subsystem or fix.
- **Never commit secrets or backups**: Never stage `.env`, API keys, or personal backup `*.json` exports.
- **Backup key stripping invariant**: `serializeBackupForExport` and `parseImportedBackup` in `src/services/storage.ts` (and `src/services/nativeBridge.ts`) MUST strip provider API keys on default export and preserve existing local keys when restoring backups without keys.

## 2. Core Architectural Invariants
- **Context-Gated Prompt & `[OS]` Monologue**: Unlike `aibo-pet`, `aibo-fat-fish` intentionally uses `[OS]` inner monologue (parsed by `src/utils/innerOs.ts` and stripped before speech in `src/services/ttsService.ts`) alongside context-gated modules in `src/services/promptBuilder.ts` and `src/services/motivationEngine.ts`. Only inject weather, hydration, pomodoro, wish, or rice modules when relevant to the conversation, and sanitize short-term history to prevent template lock-in.
- **Streaming & Rendering Performance**: Keep auto-save paused during active streaming (`src/hooks/useFishPersistence.ts`) and keep Live2D rendering paused when backgrounded or hidden.
- **Sanitization & Updater Security**: Sanitize all rendered Markdown and SVG studio outputs via `DOMPurify` (`src/utils/markdown.ts`). Preserve the official HTTPS domain allowlist and SHA-256 verification in `src/services/updaterBridge.ts` and Android native updater classes.
- **Hippocampus Memory**: Maintain the Core + Archival 256-dim vector and lexical retrieval pipeline (`src/services/hippocampusMemory.ts`, `src/services/vectorMemory.ts`, `src/services/memoryExtractor.ts`).

## 3. Verification Before Finishing
```bash
npm run lint && npm test && npm run build
```
- **When modifying `android/` or native Capacitor bridges**: also run `npx cap sync android` (and `(cd android && ./gradlew testDebugUnitTest)` when JDK/Gradle is available).
- **Human-in-the-loop Gate**: Do not run `git push` automatically; pushing to `main` triggers `.github/workflows/android-apk.yml` and `.github/workflows/deploy.yml`.
