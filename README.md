# GB AI Development Studio V1

A mobile-friendly Next.js starter for an automatic Gemini-powered multi-agent project planning team.

## What V1 does

- Accepts a project brief from the dashboard.
- Runs specialist agents in sequence: Researcher, System Analyst, UI/UX Designer, Frontend Developer, Backend Developer, Code Debugger, and QA Tester.
- Passes each agent's report to the next agent as shared project context.
- Runs a Project Manager synthesis at the end.
- Keeps the Gemini API key on the server.

**Important:** This V1 creates coordinated planning/review reports. It does not yet create, edit, execute, or deploy project source-code files. The Researcher uses model knowledge and does not perform live web browsing. Those capabilities can be added in later versions with explicit tools and sandboxing.

## Deploy using a phone

1. Extract this ZIP if your phone's file manager supports it.
2. Create a new GitHub repository.
3. Upload the extracted project files and folders to the repository root (not the ZIP file alone).
4. In Vercel, choose **Add New → Project**, import the GitHub repository, and deploy.
5. In Vercel project settings, open **Environment Variables** and add:
   - `GEMINI_API_KEY` = your Gemini API key
   - `GEMINI_MODEL` = `gemini-3.8-flash` (change if this model is unavailable for your API key)
6. Redeploy after adding environment variables.
7. Open your Vercel deployment URL and test with a short project brief.

## Local setup (optional)

```bash
npm install
cp .env.example .env.local
# Put your key in .env.local
npm run dev
```

Open http://localhost:3000.

## Security notes

- Never put the key in a `NEXT_PUBLIC_` variable.
- Never commit `.env.local` or share your API key in screenshots or chat.
- Add authentication, rate limiting, quotas, and persistent project storage before allowing public users.
- Set usage limits in Google AI Studio / your Google Cloud billing controls as applicable.

## Architecture

- UI: Next.js App Router
- Server endpoint: `POST /api/team`
- Gemini SDK: `@google/genai`
- Shared context: sequential agent report handoff within one request
- Hosting target: Vercel

## Current limits

- Agent reports are sequential, not simultaneous.
- The app does not have user accounts or saved project history yet.
- It does not execute generated code.
- Long runs may be affected by serverless function duration and Gemini API quotas.
