# IntervueX - Analytic Module Model (Implementation Plan)

## Step 1: Add module abstraction docs + types

- Define `AnalyticsModule` interface (collectFeatures, generateInsight, validate, persist)
- Decide versioning + windowing semantics

## Step 2: Refactor current analytics flow into modules

- Split existing logic into modules:
  - InterviewAnalyticsModule (features from Interview)
  - ResumeAnalyticsModule (features from ResumeAnalysis)
  - CodingAnalyticsModule (features from CodingSubmission)
  - ReadinessCoachingModule (AI synthesis: career readiness)

## Step 3: Upgrade persistence model

- Extend `AnalyticsSchema` to store versioned, module-scoped outputs (snapshots + module outputs)
- Keep backward compatibility with `recommendationsCache`

## Step 4: Provider abstraction for LLM

- Refactor `aiService.js` into a provider layer (GeminiProvider first)
- Standardize `generateJsonWithSchema` and retry policy

## Step 5: Strict AI output validation

- Reuse validation patterns from `aiResponseParser.js`
- Add schema validation for AI analytics insights (not only interview prompts)

## Step 6: Add async job scaffolding (optional but recommended)

- Add job runner folder `server/src/jobs/analytics/*`
- Introduce job status fields and idempotency key behavior

## Step 7: Implement module-driven endpoint changes

- Update `analyticsController.getRecommendations` to:
  - call module cache lookup (by inputHash)
  - enqueue regeneration if missing (or regenerate synchronously for now)

## Step 8: Test & verify

- Run server tests or at least manual smoke checks for:
  - caching correctness
  - output parsing/validation failures
  - versioned persistence behavior
