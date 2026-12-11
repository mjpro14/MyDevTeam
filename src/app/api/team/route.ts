import { GoogleGenAI } from "@google/genai";

export const runtime = "nodejs";
export const maxDuration = 300;

 type Agent = { name: string; role: string; instruction: string };
const agents: Agent[] = [
  { name: "Researcher", role: "researcher", instruction: "Research the project domain from your existing knowledge. Identify user needs, workflows, essential features, risks, and questions. Do not claim live internet research. Mark assumptions." },
  { name: "System Analyst", role: "analyst", instruction: "Use the user's brief and Researcher's report. Define scope, roles, modules, architecture, data entities, relationships, and implementation sequence. Address the Researcher's findings directly." },
  { name: "UI/UX Designer", role: "designer", instruction: "Use the project brief and analyst report. Specify responsive screens, navigation, user flows, accessibility, and visual design. Mention how the design satisfies the requirements." },
  { name: "Frontend Developer", role: "frontend", instruction: "Use the analyst and designer reports. Define frontend components, states, validation, loading/error states and API contracts. Identify any clarification needed from Backend Developer." },
  { name: "Backend Developer", role: "backend", instruction: "Use the analyst and frontend reports. Define backend modules, API endpoints, validation, database transactions, authentication, authorization, and security. Respond to frontend integration needs." },
  { name: "Code Debugger", role: "debugger", instruction: "Review all preceding reports for contradictions, missing edge cases, unsafe assumptions and likely implementation defects. Recommend only necessary corrections; no unrelated features." },
  { name: "QA Tester", role: "qa", instruction: "Use all preceding reports to create test scenarios and acceptance criteria. Cover normal flows, validation, permissions, failure cases, concurrency and data integrity. Mark tests requiring a running implementation." }
];

type EventData = Record<string, unknown>;
function send(controller: ReadableStreamDefaultController<Uint8Array>, data: EventData) {
  controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(data)}\n\n`));
}

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return new Response(JSON.stringify({ error: "GEMINI_API_KEY is missing. Add it in Vercel Environment Variables, then redeploy." }), { status: 500, headers: { "Content-Type": "application/json" } });

  let body: { project?: string };
  try { body = await request.json(); }
  catch { return new Response(JSON.stringify({ error: "Invalid request body." }), { status: 400, headers: { "Content-Type": "application/json" } }); }

  const project = typeof body.project === "string" ? body.project.trim() : "";
  if (project.length < 10) return new Response(JSON.stringify({ error: "Please enter a project description with at least 10 characters." }), { status: 400, headers: { "Content-Type": "application/json" } });
  if (project.length > 12000) return new Response(JSON.stringify({ error: "Project description is too long. Keep it under 12,000 characters." }), { status: 400, headers: { "Content-Type": "application/json" } });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const ai = new GoogleGenAI({ apiKey });
      const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";
      const reports: { name: string; role: string; output: string }[] = [];
      let sharedContext = `USER PROJECT REQUEST:\n${project}\n\nYou are a specialist in GB AI Development Studio. This is a shared team room. Read earlier agents' reports and explicitly build on them. Stay within your assigned role. Do not claim you edited files, ran tests, browsed the web, or deployed anything.`;
      try {
        send(controller, { type: "team_start", model, message: "Project Manager assigned the project. Team room is open." });
        for (let i = 0; i < agents.length; i++) {
          const agent = agents[i];
          const next = agents[i + 1]?.name || "Project Manager";
          send(controller, { type: "agent_start", name: agent.name, role: agent.role, to: next, index: i });
          const responseStream = await ai.models.generateContentStream({
            model,
            contents: `${sharedContext}\n\nYOUR ASSIGNMENT:\n${agent.instruction}\n\nWrite a useful, structured team-room message addressed to ${next}. Refer to earlier reports where relevant. Be practical and concise.`,
            config: { temperature: 0.35, maxOutputTokens: 1500 }
          });
          let output = "";
          for await (const chunk of responseStream) {
            const piece = chunk.text || "";
            if (piece) {
              output += piece;
              send(controller, { type: "agent_delta", role: agent.role, text: piece });
            }
          }
          output = output.trim() || "No text was returned by this agent.";
          reports.push({ name: agent.name, role: agent.role, output });
          send(controller, { type: "agent_done", name: agent.name, role: agent.role, to: next, output });
          sharedContext += `\n\n--- ${agent.name.toUpperCase()} MESSAGE TO ${next.toUpperCase()} ---\n${output}`;
        }

        send(controller, { type: "agent_start", name: "Project Manager", role: "manager", to: "You", index: agents.length });
        const managerStream = await ai.models.generateContentStream({
          model,
          contents: `${sharedContext}\n\nYou are the Project Manager. Respond to the team and user with a final handoff: summarize decisions, scope, phases, unresolved questions, risks, and next concrete development step. Be honest that this run generated plans/reports, not a finished or deployed application.`,
          config: { temperature: 0.25, maxOutputTokens: 1800 }
        });
        let finalReport = "";
        for await (const chunk of managerStream) {
          const piece = chunk.text || "";
          if (piece) { finalReport += piece; send(controller, { type: "agent_delta", role: "manager", text: piece }); }
        }
        send(controller, { type: "agent_done", name: "Project Manager", role: "manager", to: "You", output: finalReport.trim() });
        send(controller, { type: "complete", logs: reports, finalReport: finalReport.trim(), message: "Project Manager completed the team handoff." });
      } catch (error) {
        console.error("Gemini team stream error:", error);
        const message = error instanceof Error ? error.message : "Unknown Gemini API error.";
        send(controller, { type: "error", error: message });
      } finally {
        controller.close();
      }
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no"
    }
  });
}
