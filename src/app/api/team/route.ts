import { GoogleGenAI } from "@google/genai";
import { Sandbox } from "e2b";

export const runtime = "nodejs";
export const maxDuration = 300;

type Ev = Record<string, unknown>;
const encoder = new TextEncoder();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

function emit(c: ReadableStreamDefaultController<Uint8Array>, data: Ev) {
  c.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
}
function errText(error: unknown) {
  const e = error as { message?: string; status?: number; code?: number };
  return (e?.message || String(error)).replace(/\s+/g, " ").slice(0, 600);
}
function temporary(error: unknown) {
  const e = error as { status?: number; code?: number; message?: string };
  return [429, 503].includes(e?.status || 0) || [429, 503].includes(e?.code || 0) ||
    /429|503|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|rate.?limit/i.test(errText(error));
}
async function callModel(ai: GoogleGenAI, models: string[], prompt: string, maxOutputTokens: number,
  onChunk: (text: string) => void, onStatus: (data: Ev) => void): Promise<{ text: string; model: string }> {
  let last: unknown;
  for (let mi = 0; mi < models.length; mi++) {
    const model = models[mi];
    if (mi) onStatus({ type: "fallback", model, message: `Switching to backup model ${model}` });
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        if (attempt > 1) {
          onStatus({ type: "retry", attempt, message: `Temporary Gemini error. Retry ${attempt}/2` });
          await wait(1300 * attempt);
        }
        const stream = await ai.models.generateContentStream({
          model, contents: prompt, config: { maxOutputTokens }
        });
        let text = "";
        for await (const part of stream) {
          const chunk = part.text || "";
          text += chunk;
          if (chunk) onChunk(chunk);
        }
        return { text, model };
      } catch (error) {
        last = error;
        if (!temporary(error)) throw error;
        if (attempt === 2 && mi < models.length - 1) break;
      }
    }
  }
  throw last || new Error("All configured Gemini models are unavailable.");
}
function extractJson(text: string): any {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(cleaned); } catch {}
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
  throw new Error("Gemini did not return valid JSON. Please retry with a shorter project brief.");
}
function pickFiles(value: any, allowed: Set<string>) {
  if (!value || !Array.isArray(value.files)) throw new Error("Agent did not return a valid files array.");
  const result: { path: string; content: string }[] = [];
  for (const item of value.files) {
    if (!item || typeof item.path !== "string" || typeof item.content !== "string") continue;
    const path = item.path.replace(/\\/g, "/").replace(/^\/+/, "");
    if (allowed.has(path) && !path.split("/").includes("..")) result.push({ path, content: item.content.slice(0, 80000) });
  }
  if (!result.length) throw new Error("Agent did not generate any allowed source files.");
  return result;
}
function safeFiles(value: any) {
  if (!value || !Array.isArray(value.files)) throw new Error("The code generator returned no files.");
  const allowed = new Set(["index.html", "styles.css", "app.js", "package.json", "README.md", "backend/server.js", "backend/schema.sql", "backend/API.md", "tests/smoke.test.js"]);
  const files: { path: string; content: string }[] = [];
  for (const item of value.files) {
    if (!item || typeof item.path !== "string" || typeof item.content !== "string") continue;
    const path = item.path.replace(/\\/g, "/").replace(/^\/+/, "");
    if (!allowed.has(path) || path.split("/").some((p: string) => p === "..")) continue;
    files.push({ path, content: item.content.slice(0, 80000) });
  }
  const required = ["index.html", "styles.css", "app.js"];
  for (const path of required) if (!files.some(f => f.path === path)) {
    files.push({ path, content: path === "index.html" ? "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Project Preview</title><link rel=\"stylesheet\" href=\"styles.css\"></head><body><main><h1>Preview unavailable</h1><p>The AI did not generate the required frontend file. Run the build again.</p></main><script src=\"app.js\"></script></body></html>" : path === "styles.css" ? "body{font-family:system-ui;padding:2rem}" : "console.info('Project frontend loaded');"
    });
  }
  const safePackage = {
    name: "gb-generated-project", version: "1.0.0", private: true, type: "module",
    scripts: { build: "vite build", preview: "vite preview --host 0.0.0.0", test: "node --test" },
    dependencies: { express: "^5.1.0", cors: "^2.8.5" },
    devDependencies: { vite: "^7.0.0" }
  };
  const packageFile = files.find(f => f.path === "package.json");
  if (packageFile) packageFile.content = JSON.stringify(safePackage, null, 2);
  else files.push({ path: "package.json", content: JSON.stringify(safePackage, null, 2) });
  return files;
}
function buildPreview(files: {path:string;content:string}[]) {
  const get = (p: string) => files.find(f => f.path === p)?.content || "";
  let html = get("index.html");
  const css = get("styles.css").replace(/<\/style/gi, "<\\/style");
  const js = get("app.js").replace(/<\/script/gi, "<\\/script");
  html = html.replace(/<link\b[^>]*href=["']styles\.css["'][^>]*>/i, "");
  html = html.replace(/<script\b[^>]*src=["']app\.js["'][^>]*>\s*<\/script>/i, "");
  html = html.replace(/<script\b[^>]*src=["'][^"']+["'][^>]*>\s*<\/script>/gi, "");
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; object-src 'none'">`;
  if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, match => `${match}${csp}`);
  if (/<\/head>/i.test(html)) html = html.replace(/<\/head>/i, `<style>${css}</style></head>`);
  else html = `<style>${css}</style>${html}`;
  if (/<\/body>/i.test(html)) html = html.replace(/<\/body>/i, `<script>${js}</script></body>`);
  else html += `<script>${js}</script>`;
  return html;
}

type SandboxCommandResult = { exitCode: number; stdout: string; stderr: string };
async function runChecked(sandbox: Sandbox, command: string, options: Record<string, unknown> = {}): Promise<SandboxCommandResult> {
  try {
    return await sandbox.commands.run(command, options as any) as unknown as SandboxCommandResult;
  } catch (error) {
    const result = error as { exitCode?: number; stdout?: string; stderr?: string; message?: string };
    if (typeof result.exitCode === "number") {
      return { exitCode: result.exitCode, stdout: result.stdout || "", stderr: result.stderr || result.message || "" };
    }
    throw error;
  }
}

async function runInSandbox(files: {path:string;content:string}[], emitEvent: (data: Ev) => void) {
  if (!process.env.E2B_API_KEY) {
    emitEvent({ type: "sandbox_unavailable", message: "E2B_API_KEY is not configured. Source generation will finish, but isolated build execution is disabled." });
    return null;
  }
  let sandbox: Sandbox | undefined;
  try {
    emitEvent({ type: "sandbox_start", message: "Creating isolated cloud development environment…" });
    sandbox = await Sandbox.create({
      timeoutMs: 60 * 60 * 1000,
      allowInternetAccess: true,
      network: { allowPublicTraffic: true, allowOut: ["registry.npmjs.org"], denyOut: ["0.0.0.0/0"] }
    });
    emitEvent({ type: "sandbox_ready", sandboxId: sandbox.sandboxId, message: "Sandbox created. Uploading project files." });
    let backendUrl: string | null = null;
    if (files.some(f => f.path === "backend/server.js")) {
      backendUrl = `https://${sandbox.getHost(4000)}`;
      const index = files.find(f => f.path === "index.html");
      if (index) {
        const previewOrigin = `https://${sandbox.getHost(4173)}`;
        const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'self' data: blob:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self' ${backendUrl}; object-src 'none'; base-uri 'self'; form-action 'self'">`;
        const config = `${csp}<script>window.GB_API_BASE_URL=${JSON.stringify(backendUrl)};</script>`;
        index.content = index.content.replace(/<\/head>/i, `${config}</head>`);
        index.content = index.content.replace(/<body([^>]*)>/i, `<body$1 data-preview-origin="${previewOrigin}">`);
      }
    }
    await sandbox.commands.run("mkdir -p /home/user/project/backend /home/user/project/tests");
    for (const file of files) {
      await sandbox.files.write(`/home/user/project/${file.path}`, file.content);
      emitEvent({ type: "file_uploaded", path: file.path });
    }
    emitEvent({ type: "build_start", message: "Installing dependencies in isolated sandbox…" });
    const install = await runChecked(sandbox, "cd /home/user/project && npm install --no-audit --no-fund", {
      timeoutMs: 180000,
      onStdout: (data: string) => emitEvent({ type: "terminal", stream: "stdout", text: data.slice(-1200) }),
      onStderr: (data: string) => emitEvent({ type: "terminal", stream: "stderr", text: data.slice(-1200) })
    });
    if (install.exitCode !== 0) {
      const installError = (install.stderr || install.stdout || "npm install failed").slice(-2500);
      emitEvent({ type: "build_result", success: false, exitCode: install.exitCode, output: installError });
      return { sandbox, build: { exitCode: 1, stdout: "", stderr: `Dependency installation failed: ${installError}` }, test: { exitCode: 1, stdout: "", stderr: "Tests skipped because dependencies did not install." } };
    }
    if (backendUrl) {
      await sandbox.commands.run(`cd /home/user/project && FRONTEND_ORIGIN=https://${sandbox.getHost(4173)} PORT=4000 node backend/server.js`, { background: true });
      const health = await runChecked(sandbox, "sleep 2; curl -fsS http://127.0.0.1:4000/health", { timeoutMs: 10000 });
      if (health.exitCode === 0) emitEvent({ type: "backend_started", url: backendUrl, message: "Backend /health endpoint responded inside the temporary sandbox." });
      else {
        emitEvent({ type: "backend_failed", message: `Backend /health check failed: ${(health.stderr || health.stdout || "").slice(-500)}` });
        backendUrl = null;
        const index = files.find(f => f.path === "index.html");
        if (index) {
          index.content = index.content.replace(/<script>window\.GB_API_BASE_URL=.*?<\/script>/, "");
          await sandbox.files.write("/home/user/project/index.html", index.content);
        }
      }
    }
    const build = await runChecked(sandbox, "cd /home/user/project && npm run build", {
      timeoutMs: 180000,
      onStdout: (data: string) => emitEvent({ type: "terminal", stream: "stdout", text: data.slice(-1200) }),
      onStderr: (data: string) => emitEvent({ type: "terminal", stream: "stderr", text: data.slice(-1200) })
    });
    emitEvent({ type: "build_result", success: build.exitCode === 0, exitCode: build.exitCode, output: `${build.stdout || ""}\\n${build.stderr || ""}`.slice(-5000) });
    const test = await runChecked(sandbox, "cd /home/user/project && npm test", {
      timeoutMs: 90000,
      onStdout: (data: string) => emitEvent({ type: "terminal", stream: "test", text: data.slice(-1200) }),
      onStderr: (data: string) => emitEvent({ type: "terminal", stream: "test-error", text: data.slice(-1200) })
    });
    emitEvent({ type: "test_result", success: test.exitCode === 0, exitCode: test.exitCode, output: `${test.stdout || ""}\\n${test.stderr || ""}`.slice(-4000) });
    return { sandbox, build, test, backendUrl };
  } catch (error) {
    if (sandbox) await sandbox.kill().catch(() => undefined);
    throw error;
  }
}

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return Response.json({ error: "GEMINI_API_KEY is missing in Vercel Environment Variables." }, { status: 500 });
  let body: { project?: string };
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid request body." }, { status: 400 }); }
  const brief = typeof body.project === "string" ? body.project.trim() : "";
  if (brief.length < 10 || brief.length > 10000) return Response.json({ error: "Project brief must be 10–10,000 characters." }, { status: 400 });

  const primaryModel = process.env.GEMINI_MODEL?.trim();
  if (!primaryModel) return Response.json({ error: "GEMINI_MODEL is missing. Set it to a model ID available in your Google AI Studio project." }, { status: 500 });
  const models = [primaryModel];
  const fallback = process.env.GEMINI_FALLBACK_MODEL;
  if (fallback && !models.includes(fallback)) models.push(fallback);

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const ai = new GoogleGenAI({ apiKey });
      const reports: string[] = [];
      const sendAgent = async (name: string, role: string, prompt: string, limit = 1200) => {
        emit(controller, { type: "agent_start", name, role });
        try {
          const result = await callModel(ai, models, prompt, limit,
            chunk => emit(controller, { type: "agent_chunk", name, role, text: chunk }),
            status => emit(controller, { ...status, name, role }));
          reports.push(`## ${name}\n${result.text}`);
          emit(controller, { type: "agent_done", name, role, output: result.text, model: result.model });
          return result.text;
        } catch (error) {
          const message = errText(error);
          emit(controller, { type: "agent_failed", name, role, error: message });
          reports.push(`## ${name}\nBLOCKED: ${message}`);
          return `BLOCKED: ${message}`;
        }
      };

      try {
        emit(controller, { type: "phase", phase: "planning", message: "Research and architecture planning started." });
        const research = await sendAgent("Researcher", "researcher",
          `Project brief:\n${brief}\n\nAct as a product researcher. Define users, workflows, core requirements, edge cases, and assumptions. Do not claim live web research.`, 1000);
        const analysis = await sendAgent("System Analyst", "analyst",
          `Project brief:\n${brief}\n\nResearch findings:\n${research}\n\nDefine architecture, modules, data model, permissions, and API needs.`, 1100);
        const design = await sendAgent("UI/UX Designer", "designer",
          `Project brief:\n${brief}\n\nRequirements:\n${research}\n\nArchitecture:\n${analysis}\n\nDefine responsive screens, navigation, visual system, accessibility and interaction states.`, 1000);

        emit(controller, { type: "phase", phase: "discussion", message: "Specialists are reviewing the plan and sharing opinions." });
        const review = await sendAgent("Team Review Council", "council",
          `Project:\n${brief}\n\nResearch:\n${research}\n\nAnalysis:\n${analysis}\n\nDesign:\n${design}\n\nSimulate a structured cross-functional review with distinct opinions from Frontend Developer, Backend Developer, Debugger and QA. Identify disagreements, risks and agreed decisions. Label each speaker clearly.`, 1500);

        emit(controller, { type: "phase", phase: "coding", message: "Frontend and backend source files are being generated." });
        const frontendPrompt = `You are the Frontend Developer on a professional software team. Build a polished, responsive, functional frontend for this project.\\nPROJECT:\\n${brief}\\nRESEARCH:\\n${research}\\nARCHITECTURE:\\n${analysis}\\nUI/UX SPEC:\\n${design}\\nTEAM DECISIONS:\\n${review}\\n\\nReturn ONLY valid JSON with shape {"files":[{"path":"index.html","content":"..."}]}. Generate exactly index.html, styles.css and app.js. Use semantic accessible HTML. In index.html load CSS with <link rel="stylesheet" href="/styles.css"> and JS with <script type="module" src="/app.js"></script> so Vite can bundle them. Implement the actual screens and interactions, responsive mobile-first styling, form validation, loading/empty/error states. Use window.GB_API_BASE_URL as the API origin when calling backend routes (fallback to an empty string for local development). Do not use external libraries. Do not add other external network calls. No markdown fences. JSON escape strings correctly.`;
        const frontendRaw = await sendAgent("Frontend Developer", "frontend", frontendPrompt, 7000);
        const frontendFiles = pickFiles(extractJson(frontendRaw), new Set(["index.html", "styles.css", "app.js"]));

        const backendPrompt = `You are the Backend Developer on a professional software team. Build the backend source and tests for this project.\\nPROJECT:\\n${brief}\\nRESEARCH:\\n${research}\\nARCHITECTURE:\\n${analysis}\\nFRONTEND CONTRACT: the frontend will use HTTP APIs on the same project; document the endpoints and CORS behavior.\\n\\nReturn ONLY valid JSON with shape {"files":[{"path":"backend/server.js","content":"..."}]}. Generate exactly these files: backend/server.js (runnable Express server, bind 0.0.0.0 and process.env.PORT || 4000, enable CORS restricted to process.env.FRONTEND_ORIGIN, /health route, validate inputs, safe errors, no secrets; use in-memory demo data if no database is configured), backend/schema.sql (appropriate SQL schema), backend/API.md (endpoint contracts and examples), tests/smoke.test.js (Node built-in test runner tests that do not require external services), README.md (setup and limitations). Do not use extra dependencies beyond express and cors. No markdown fences. JSON escape strings correctly.`;
        const backendRaw = await sendAgent("Backend Developer", "backend", backendPrompt, 7000);
        const backendFiles = pickFiles(extractJson(backendRaw), new Set(["backend/server.js", "backend/schema.sql", "backend/API.md", "tests/smoke.test.js", "README.md"]));
        let files = safeFiles({ files: [...frontendFiles, ...backendFiles] });
        emit(controller, { type: "files_generated", files: files.map(f => ({ path: f.path, size: f.content.length })), count: files.length });

        emit(controller, { type: "phase", phase: "debugging", message: "Debugger and QA are reviewing generated source files." });
        const fileContext = files.map(f => `\n--- FILE: ${f.path} ---\n${f.content}`).join("\n");
        const frontendReview = await sendAgent("Frontend Developer — Peer Review", "frontend",
          `You are the Frontend Developer. Review the backend source and API contract against the UI you created. Identify concrete integration mismatches, missing endpoints, validation issues or CORS problems. Propose exact corrections. Do not merely agree.\\nPROJECT: ${brief}\\nFILES:\\n${fileContext}`, 900);
        const backendReview = await sendAgent("Backend Developer — Peer Review", "backend",
          `You are the Backend Developer. Review the frontend source against your API contract. Identify concrete mismatches, unsafe assumptions, missing loading/error handling or invalid request payloads. Propose exact corrections. Do not merely agree.\\nPROJECT: ${brief}\\nFILES:\\n${fileContext}`, 900);
        const peerContext = `\\nFRONTEND PEER REVIEW:\\n${frontendReview}\\nBACKEND PEER REVIEW:\\n${backendReview}`;
        const auditPrompt = `Review this generated project for concrete bugs, broken references, security issues, missing requirements and likely runtime errors.\nPROJECT: ${brief}\nFILES:\n${fileContext}${peerContext}\n\nReturn a concise list of specific defects. If none, say no critical defects found. Do not claim to have executed the code.`;
        const audit = await sendAgent("Code Debugger", "debugger", auditPrompt, 1400);
        const qa = await sendAgent("QA Tester", "qa",
          `Review project and debugger findings.\nPROJECT: ${brief}\nDEBUGGER REVIEW:\n${audit}\nPEER REVIEWS:\n${peerContext}\nFILES:\n${fileContext}\n\nList manual test cases with expected outcomes. Identify any blockers. Do not claim tests were run.`, 1200);

        emit(controller, { type: "phase", phase: "repair", message: "Applying one bounded correction pass based on code review." });
        const repairPrompt = `You are a careful code repair agent. Apply only concrete corrections supported by the reviews. Preserve the project's intent. Return ONLY valid JSON: {"files":[{"path":"index.html","content":"..."}]}. Include all files from the supplied project, not only changed files, so the project remains complete. Allowed paths: package.json, index.html, styles.css, app.js, backend/server.js, backend/schema.sql, backend/API.md, tests/smoke.test.js, README.md. No markdown fences. Do not claim tests were executed.\nPROJECT: ${brief}\nDEBUGGER REVIEW:\n${audit}\nQA REVIEW:\n${qa}\nPEER REVIEWS:\n${peerContext}\nCURRENT FILES:\n${fileContext}`;
        try {
          const repaired = await callModel(ai, models, repairPrompt, 12000,
            chunk => emit(controller, { type: "repair_progress", text: chunk.slice(0, 160) }),
            status => emit(controller, status));
          const repairedFiles = safeFiles(extractJson(repaired.text));
          if (repairedFiles.length >= 3) files = repairedFiles;
          emit(controller, { type: "repair_done", count: files.length, message: "Correction pass completed. Review the files before production use." });
        } catch (error) {
          emit(controller, { type: "repair_skipped", message: `Correction pass could not complete: ${errText(error)}` });
        }

        let sandboxResult: Awaited<ReturnType<typeof runInSandbox>> = null;
        try {
          sandboxResult = await runInSandbox(files, data => emit(controller, data));
          if (sandboxResult && (sandboxResult.build.exitCode !== 0 || sandboxResult.test.exitCode !== 0)) {
            emit(controller, { type: "phase", phase: "auto_fix", message: "Real build failed. Debugger is analyzing the terminal output." });
            const buildError = `BUILD OUTPUT:\\n${sandboxResult.build.stderr || sandboxResult.build.stdout || "Build command failed"}\\nTEST OUTPUT:\\n${sandboxResult.test.stderr || sandboxResult.test.stdout || "Tests failed"}`.slice(-7000);
            const fixPrompt = `Fix this project using the real isolated build error. Return the COMPLETE project as JSON only: {"files":[{"path":"...","content":"..."}]}. Allowed paths: package.json, index.html, styles.css, app.js, backend/server.js, backend/schema.sql, backend/API.md, tests/smoke.test.js, README.md.\nBUILD ERROR:\n${buildError}\nCURRENT FILES:\n${files.map(f=>`\\n--- ${f.path} ---\\n${f.content}`).join("\\n")}`;
            const fixed = await callModel(ai, models, fixPrompt, 12000,
              chunk => emit(controller, { type: "repair_progress", text: chunk.slice(0,160) }),
              status => emit(controller,status));
            files = safeFiles(extractJson(fixed.text));
            emit(controller, { type: "auto_fix_done", count: files.length, message: "Debugger correction created. Re-running build." });
            await sandboxResult.sandbox.kill().catch(() => undefined);
            sandboxResult = await runInSandbox(files, data => emit(controller, data));
          }
          if (sandboxResult && sandboxResult.build.exitCode === 0 && sandboxResult.test.exitCode === 0) {
            await sandboxResult.sandbox.commands.run("cd /home/user/project && npm run preview -- --host 0.0.0.0 --port 4173", { background: true });
            const previewUrl = `https://${sandboxResult.sandbox.getHost(4173)}`;
            emit(controller, { type: "preview_ready", url: previewUrl, backendUrl: sandboxResult.backendUrl, sandboxId: sandboxResult.sandbox.sandboxId, message: "Live frontend preview is running in the isolated cloud workspace." });
          } else if (sandboxResult) {
            emit(controller, { type: "build_failed", message: "Build or tests still fail after one automatic repair attempt." });
          }
        } catch (error) {
          emit(controller, { type: "sandbox_error", message: errText(error) });
        }

        const buildStatus = sandboxResult ? (sandboxResult.build.exitCode === 0 && sandboxResult.test.exitCode === 0 ? "Production build and Node tests passed in the isolated sandbox." : "Build or tests failed after repair.") : "Isolated build unavailable or not configured.";
        const summary = await sendAgent("Project Manager", "manager",
          `Project: ${brief}\\n\\nResearch:\\n${research}\\n\\nArchitecture:\\n${analysis}\\n\\nDesign:\\n${design}\\n\\nTeam review:\\n${review}\\n\\nDebugger review:\\n${audit}\\n\\nQA review:\\n${qa}\\n\\nActual build status: ${buildStatus}\\n\\nPrepare a handoff and distinguish confirmed build status from proposed tests. State clearly that the E2B workspace is temporary and not a permanent deployment.`, 1300);

        emit(controller, { type: "complete", files, summary, message: "V3 workflow finished. Review build result and preview status." });
      } catch (error) {
        emit(controller, { type: "fatal", error: errText(error) });
      } finally { controller.close(); }
    }
  });
  return new Response(stream, { headers: {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no"
  }});
}
