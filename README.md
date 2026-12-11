# GB AI Development Studio V2

Gemini-powered multi-agent code-generation workspace.

## V2 features
- Researcher, System Analyst and UI/UX Designer planning reports.
- Facilitated cross-functional review council.
- Frontend and backend source-code generation into downloadable project files.
- Code Debugger review and one bounded repair pass.
- QA review and manual test plan.
- Sandboxed frontend preview (HTML/CSS/JS).
- Source file browser and ZIP export.
- Gemini retry and optional fallback model.

## Deploy from a phone
1. Upload the contents of this folder to the root of your GitHub repository (replace the previous V1.3 files).
2. Import/sync the repository in Vercel.
3. Add environment variables:
   - `GEMINI_API_KEY` = your Google AI Studio API key
   - `GEMINI_MODEL` = a model ID available to your API project (required)
   - `GEMINI_FALLBACK_MODEL` = optional second model ID available to your API project
4. Redeploy.

Do not put API keys in `NEXT_PUBLIC_*` variables or source files.

## Run locally
- `npm install`
- `npm run dev`

## Important safety and deployment boundaries
V2 generates source files and displays the frontend in a sandboxed browser iframe. The generated backend source is downloadable but is **not executed, hosted, connected to a database, or deployed** by this application. QA output is a code review and proposed manual test plan, not proof that tests ran. Review all generated files, install dependencies deliberately, run tests in an isolated environment, configure authentication/secrets, and deploy backend services separately before production use.

The generated source file allowlist prevents model output from writing arbitrary paths into the downloadable project. The preview iframe is sandboxed and applies a restrictive Content Security Policy to block network connections and external resources. Do not add automatic shell execution of model-generated code to a public Vercel function.
