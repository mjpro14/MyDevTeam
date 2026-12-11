import { GoogleGenAI } from "@google/genai";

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
function safeFiles(value: any) {
  if (!value || !Array.isArray(value.files)) throw new Error("The code generator returned no files.");
  const allowed = new Set(["index.html", "styles.css", "app.js", "README.md", "backend/server.js", "backend/schema.sql", "backend/API.md"]);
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
        const codePrompt = `You are a senior full-stack engineer. Build a polished, responsive, functional starter implementation for this project.\nPROJECT:\n${brief}\nRESEARCH:\n${research}\nARCHITECTURE:\n${analysis}\nUI/UX:\n${design}\nTEAM REVIEW:\n${review}\n\nReturn ONLY one valid JSON object with this exact shape: {"files":[{"path":"index.html","content":"..."}]}\nGenerate these files:\n1. index.html — complete semantic HTML, links styles.css and app.js.\n2. styles.css — polished responsive styling, mobile-first.\n3. app.js — working client-side interactions with validation and useful empty/error states; no external libraries.\n4. backend/server.js — illustrative Node.js Express API implementation, with validation and safe error handling. Include a comment listing required npm dependencies.\n5. backend/schema.sql — database schema appropriate to the project.\n6. backend/API.md — endpoint contracts, request/response examples and security notes.\n7. README.md — setup, run instructions, architecture and limitations.\nDo not use markdown fences. Escape all JSON strings correctly. Keep each file complete. Do not claim backend is running. Do not put secrets in files. Keep total output concise enough to fit.`;
        const generated = await callModel(ai, models, codePrompt, 12000,
          chunk => emit(controller, { type: "code_progress", text: chunk.slice(0, 240) }),
          status => emit(controller, status));
        let files = safeFiles(extractJson(generated.text));
        emit(controller, { type: "files_generated", files: files.map(f => ({ path: f.path, size: f.content.length })), count: files.length });

        emit(controller, { type: "phase", phase: "debugging", message: "Debugger and QA are reviewing generated source files." });
        const fileContext = files.map(f => `\n--- FILE: ${f.path} ---\n${f.content}`).join("\n");
        const auditPrompt = `Review this generated project for concrete bugs, broken references, security issues, missing requirements and likely runtime errors.\nPROJECT: ${brief}\nFILES:\n${fileContext}\n\nReturn a concise list of specific defects. If none, say no critical defects found. Do not claim to have executed the code.`;
        const audit = await sendAgent("Code Debugger", "debugger", auditPrompt, 1400);
        const qa = await sendAgent("QA Tester", "qa",
          `Review project and debugger findings.\nPROJECT: ${brief}\nDEBUGGER REVIEW:\n${audit}\nFILES:\n${fileContext}\n\nList manual test cases with expected outcomes. Identify any blockers. Do not claim tests were run.`, 1200);

        emit(controller, { type: "phase", phase: "repair", message: "Applying one bounded correction pass based on code review." });
        const repairPrompt = `You are a careful code repair agent. Apply only concrete corrections supported by the reviews. Preserve the project's intent. Return ONLY valid JSON: {"files":[{"path":"index.html","content":"..."}]}. Include all files from the supplied project, not only changed files, so the project remains complete. Allowed paths: index.html, styles.css, app.js, backend/server.js, backend/schema.sql, backend/API.md, README.md. No markdown fences. Do not claim tests were executed.\nPROJECT: ${brief}\nDEBUGGER REVIEW:\n${audit}\nQA REVIEW:\n${qa}\nCURRENT FILES:\n${fileContext}`;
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

        const preview = buildPreview(files);
        emit(controller, { type: "preview_ready", html: preview });
        const summary = await sendAgent("Project Manager", "manager",
          `Project: ${brief}\n\nResearch:\n${research}\n\nArchitecture:\n${analysis}\n\nDesign:\n${design}\n\nTeam review:\n${review}\n\nDebugger:\n${audit}\n\nQA plan:\n${qa}\n\nProvide a clear handoff: what files were generated, what is implemented in frontend, what backend source is supplied, known limitations, and next steps. Explicitly say backend code is generated source only and has not been deployed or executed; QA checks are proposed, not executed.`, 1300);

        emit(controller, { type: "complete", files, summary, message: "Source files generated. Preview is ready; backend requires separate deployment and testing." });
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
