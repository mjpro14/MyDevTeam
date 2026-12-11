# GB AI Development Studio V3.1

Gemini-powered multi-agent autonomous development workspace.

## V3 features
- Researcher, System Analyst, UI/UX Designer, peer review council, Frontend/Backend source generation, Debugger, QA and Project Manager.
- Live agent activity feed and streaming terminal output.
- Generates project source files and exports a ZIP.
- Creates a temporary E2B cloud sandbox and uploads generated project files.
- Installs dependencies and runs the actual Vite production build in the isolated sandbox.
- If the build fails, sends the real build output to Gemini for one automatic repair attempt and retries the build.
- On successful build, starts a live frontend preview in the temporary sandbox and starts the generated Express backend if present.

## Required Vercel environment variables
- `GEMINI_API_KEY` — Google AI Studio API key.
- `GEMINI_MODEL` — a model ID available to your Google AI Studio project.
- `E2B_API_KEY` — E2B sandbox API key.
- `GEMINI_FALLBACK_MODEL` — optional backup Gemini model ID.

Never put API keys in `NEXT_PUBLIC_*` variables or source files.

## Deploy using a phone
1. Extract this ZIP.
2. Upload all extracted files and folders from the ZIP root to the root of the GitHub repository, replacing the previous version.
3. In Vercel, open Project → Settings → Environment Variables and add the required values above.
4. Redeploy the project.

## Deployment note
The API route allows up to 300 seconds for the multi-agent and build workflow. Your Vercel plan must support that function duration; otherwise long runs can time out and should be moved to a separate background worker.

## Important limits and safety
The generated application code is executed only inside a temporary E2B isolated sandbox, not on the Vercel server. Outbound sandbox traffic is restricted to the npm registry for dependency installation; generated code should be treated as untrusted. Do not provide real customer data, production secrets, or private credentials to generated projects. The preview and backend URL are temporary and expire with the sandbox. The backend may use an in-memory store unless the generated project explicitly configures a database; a temporary sandbox is not a production deployment. Review the code and security settings before deploying anything publicly.

The pipeline runs `npm run build` and `npm test` inside the isolated sandbox. A failed build or test triggers one automatic correction attempt using the actual terminal output, followed by a second run. The UI reports the returned exit codes; this does not replace a full security review or browser-based end-to-end testing.


## Virtual office animation
The office is an animated visual representation of the current agent event stream. The highlighted character corresponds to the agent currently responding; the other characters idle at their desks. It does not imply that agents physically navigate the page or that independent model sessions are running in parallel.
