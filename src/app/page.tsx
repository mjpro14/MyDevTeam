"use client";

import { useState } from "react";

type Agent = { name: string; role: string; icon: string; description: string };
type Message = { id: number; name: string; role: string; to: string; text: string; status: "thinking" | "sent" };

const agents: Agent[] = [
  { name: "Researcher", role: "researcher", icon: "⌕", description: "Requirements, domain research and feature discovery" },
  { name: "System Analyst", role: "analyst", icon: "◇", description: "Architecture, data model and technical plan" },
  { name: "UI/UX Designer", role: "designer", icon: "▧", description: "Screens, flows and design specifications" },
  { name: "Frontend Developer", role: "frontend", icon: "⌘", description: "Frontend implementation plan and components" },
  { name: "Backend Developer", role: "backend", icon: "⚙", description: "APIs, database and business logic plan" },
  { name: "Code Debugger", role: "debugger", icon: "⌁", description: "Find defects and recommend necessary fixes" },
  { name: "QA Tester", role: "qa", icon: "✓", description: "Test cases, edge cases and acceptance checks" }
];

export default function Home() {
  const [project, setProject] = useState("Create a modern POS system with inventory, cashier accounts, sales reports, and an admin dashboard.");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [active, setActive] = useState("");
  const [finalReport, setFinalReport] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("Ready for a project");
  let nextId = 1;

  async function startTeam() {
    if (!project.trim() || busy) return;
    setBusy(true); setMessages([]); setFinalReport(""); setError(""); setActive(""); setStatus("Opening team room…"); nextId = 1;
    try {
      const response = await fetch("/api/team", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project }) });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "The AI team request failed.");
      }
      if (!response.body) throw new Error("Streaming is not supported by this response.");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let currentRole = "";
      let currentId = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split("\n\n");
        buffer = frames.pop() || "";
        for (const frame of frames) {
          const line = frame.split("\n").find(part => part.startsWith("data: "));
          if (!line) continue;
          const event = JSON.parse(line.slice(6));
          if (event.type === "team_start") setStatus(String(event.message || "Team started"));
          if (event.type === "agent_start") {
            currentRole = String(event.role);
            currentId = nextId++;
            setActive(String(event.name));
            setStatus(`${event.name} is preparing a message for ${event.to}…`);
            setMessages(prev => [...prev, { id: currentId, name: String(event.name), role: currentRole, to: String(event.to), text: "", status: "thinking" }]);
          }
          if (event.type === "agent_delta") {
            const piece = String(event.text || "");
            setMessages(prev => prev.map(msg => msg.id === currentId ? { ...msg, text: msg.text + piece } : msg));
            if (currentRole === "manager") setFinalReport(prev => prev + piece);
          }
          if (event.type === "agent_done") {
            setMessages(prev => prev.map(msg => msg.id === currentId ? { ...msg, text: String(event.output || msg.text), status: "sent" } : msg));
            setStatus(`${event.name} sent a message to ${event.to}.`);
            setActive("");
          }
          if (event.type === "complete") {
            setFinalReport(String(event.finalReport || ""));
            setStatus("All agents finished. Project Manager delivered the handoff.");
            setActive("");
          }
          if (event.type === "error") throw new Error(String(event.error || "Gemini stream failed."));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error.");
      setStatus("Team stopped because of an error.");
    } finally { setBusy(false); setActive(""); }
  }

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brandMark">GB</div>
        <div className="brandText"><strong>GB AI DEVELOPMENT STUDIO</strong><span>YOUR AI SOFTWARE TEAM</span></div>
        <div className="status"><i /> {busy ? "LIVE" : "READY"}</div>
      </header>
      <section className="hero">
        <div className="eyebrow">GEMINI-POWERED MULTI-AGENT WORKSPACE</div>
        <h1>Build with a team,<br /><em>not just one bot.</em></h1>
        <p>Watch specialist agents share their reports in a live team room. The Project Manager coordinates the handoffs and prepares the final project brief.</p>
      </section>
      <section className="workspace">
        <div className="sectionHead"><div><span className="kicker">01 / NEW PROJECT</span><h2>What are we building?</h2></div><span className="pill">Automatic collaboration</span></div>
        <label className="fieldLabel" htmlFor="project">PROJECT INSTRUCTIONS</label>
        <textarea id="project" value={project} onChange={e => setProject(e.target.value)} placeholder="Describe the website or app you want to build..." />
        <div className="actions"><span className="hint">Each agent reads earlier messages and responds in sequence.</span><button onClick={startTeam} disabled={busy || !project.trim()}>{busy ? "Team is working…" : "Start AI team →"}</button></div>
        {error && <div className="error">{error}</div>}
      </section>
      <section className="teamSection">
        <div className="sectionHead"><div><span className="kicker">02 / YOUR SPECIALISTS</span><h2>Meet the team</h2></div><span className="muted">7 agents + 1 manager</span></div>
        <div className="agentGrid">
          {agents.map((agent, index) => <article className={`agentCard ${active === agent.name ? "activeAgent" : ""}`} key={agent.role}>
            <div className="agentTop"><div className="agentIcon">{agent.icon}</div><span className="agentNo">AGENT 0{index + 1}</span></div>
            <h3>{agent.name}</h3><p>{agent.description}</p><span className="agentState">{active === agent.name ? "● SPEAKING NOW" : messages.some(m => m.role === agent.role && m.status === "sent") ? "● MESSAGE SENT" : "○ STANDBY"}</span>
          </article>)}
          <article className={`agentCard manager ${active === "Project Manager" ? "activeAgent" : ""}`}>
            <div className="agentTop"><div className="agentIcon">✳</div><span className="agentNo">COORDINATOR</span></div>
            <h3>Project Manager</h3><p>Coordinates the team and prepares your final handoff.</p><span className="agentState">{active === "Project Manager" ? "● SPEAKING NOW" : "● TEAM LEAD"}</span>
          </article>
        </div>
      </section>
      <section className="chatSection">
        <div className="sectionHead"><div><span className="kicker">03 / LIVE TEAM ROOM</span><h2>Agent conversations</h2></div><span className={`pill ${busy ? "livePill" : ""}`}>{busy ? "● LIVE CONVERSATION" : "TEAM CHAT"}</span></div>
        <div className="chatStatus"><span className={busy ? "pulseDot" : "idleDot"} />{status}</div>
        {messages.length === 0 && !busy && <div className="emptyChat"><div className="emptyIcon">✳</div><strong>Your team room is waiting</strong><p>Start a project to watch the Researcher, Analyst, Designers, Developers, Debugger and QA Tester exchange their findings.</p></div>}
        <div className="chatFeed">
          {messages.map((msg, index) => <article className={`chatMessage role-${msg.role}`} key={msg.id}>
            <div className="chatAvatar">{msg.name === "Project Manager" ? "✳" : agents.find(a => a.role === msg.role)?.icon || "•"}</div>
            <div className="chatBubble"><div className="chatMeta"><strong>{msg.name}</strong><span>TO {msg.to.toUpperCase()}</span><small>{msg.status === "thinking" ? "TYPING…" : `MESSAGE 0${index + 1}`}</small></div><div className="chatText">{msg.text || <span className="typing">Preparing message<span>…</span></span>}</div></div>
          </article>)}
        </div>
      </section>
      {finalReport && <section className="finalCard"><span className="kicker">PROJECT MANAGER / FINAL HANDOFF</span><h2>Team summary</h2><pre>{finalReport}</pre><button className="secondaryButton" onClick={() => navigator.clipboard?.writeText(finalReport)}>Copy final report</button></section>}
      <footer><span>GB AI DEVELOPMENT STUDIO · V1.1</span><span>API key stays on the server</span></footer>
    </main>
  );
}
