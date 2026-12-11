"use client";

import { useState } from "react";

type Agent = { name: string; role: string; icon: string; description: string };
type Log = { name: string; role: string; output: string };

const agents: Agent[] = [
  { name: "Researcher", role: "researcher", icon: "⌕", description: "Requirements, domain research and feature discovery" },
  { name: "System Analyst", role: "analyst", icon: "◇", description: "Architecture, data model and technical plan" },
  { name: "UI/UX Designer", role: "designer", icon: "▧", description: "Screens, flows and design specifications" },
  { name: "Frontend Developer", role: "frontend", icon: "⌘", description: "Frontend implementation plan and components" },
  { name: "Backend Developer", role: "backend", icon: "⚙", description: "APIs, database and business logic plan" },
  { name: "Code Debugger", role: "debugger", icon: "⌁", description: "Find and fix defects only" },
  { name: "QA Tester", role: "qa", icon: "✓", description: "Test cases, edge cases and acceptance checks" }
];

export default function Home() {
  const [project, setProject] = useState("Create a modern POS system with inventory, cashier accounts, sales reports, and an admin dashboard.");
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState<Log[]>([]);
  const [finalReport, setFinalReport] = useState("");
  const [error, setError] = useState("");

  async function startTeam() {
    if (!project.trim() || busy) return;
    setBusy(true);
    setLogs([]);
    setFinalReport("");
    setError("");
    try {
      const response = await fetch("/api/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "The AI team request failed.");
      setLogs(data.logs || []);
      setFinalReport(data.finalReport || "No final report was returned.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brandMark">GB</div>
        <div className="brandText"><strong>GB AI DEVELOPMENT STUDIO</strong><span>YOUR AI SOFTWARE TEAM</span></div>
        <div className="status"><i /> {busy ? "WORKING" : "READY"}</div>
      </header>

      <section className="hero">
        <div className="eyebrow">GEMINI-POWERED MULTI-AGENT WORKSPACE</div>
        <h1>Build with a team,<br /><em>not just one bot.</em></h1>
        <p>One project manager coordinates specialist agents. Each agent has a clear responsibility and passes its findings to the next.</p>
      </section>

      <section className="workspace">
        <div className="sectionHead"><div><span className="kicker">01 / NEW PROJECT</span><h2>What are we building?</h2></div><span className="pill">Automatic collaboration</span></div>
        <label className="fieldLabel" htmlFor="project">PROJECT INSTRUCTIONS</label>
        <textarea id="project" value={project} onChange={e => setProject(e.target.value)} placeholder="Describe the website or app you want to build..." />
        <div className="actions"><span className="hint">The team will work in sequence and share each result.</span><button onClick={startTeam} disabled={busy || !project.trim()}>{busy ? "Team is working…" : "Start AI team →"}</button></div>
        {error && <div className="error">{error}</div>}
      </section>

      <section className="teamSection">
        <div className="sectionHead"><div><span className="kicker">02 / YOUR SPECIALISTS</span><h2>Meet the team</h2></div><span className="muted">7 agents + 1 manager</span></div>
        <div className="agentGrid">
          {agents.map((agent, index) => <article className="agentCard" key={agent.role}>
            <div className="agentTop"><div className="agentIcon">{agent.icon}</div><span className="agentNo">AGENT 0{index + 1}</span></div>
            <h3>{agent.name}</h3><p>{agent.description}</p><span className="agentState">{busy ? "● TEAM ACTIVE" : "○ STANDBY"}</span>
          </article>)}
          <article className="agentCard manager">
            <div className="agentTop"><div className="agentIcon">✳</div><span className="agentNo">COORDINATOR</span></div>
            <h3>Project Manager</h3><p>Assigns work, shares context and prepares the final project brief.</p><span className="agentState">● TEAM LEAD</span>
          </article>
        </div>
      </section>

      {(logs.length > 0 || busy) && <section className="results">
        <div className="sectionHead"><div><span className="kicker">03 / LIVE WORKSPACE</span><h2>Team activity</h2></div><span className="pill">{logs.length} reports received</span></div>
        {busy && <div className="working"><span className="spinner" /> Gemini agents are collaborating. This can take a little while.</div>}
        {logs.map((log, index) => <article className="logCard" key={`${log.role}-${index}`}>
          <div className="logTitle"><div><span className="logIndex">0{index + 1}</span><strong>{log.name}</strong></div><span className="done">REPORT RECEIVED</span></div>
          <pre>{log.output}</pre>
        </article>)}
      </section>}

      {finalReport && <section className="finalCard"><span className="kicker">PROJECT MANAGER / FINAL HANDOFF</span><h2>Team summary</h2><pre>{finalReport}</pre><button className="secondaryButton" onClick={() => navigator.clipboard?.writeText(finalReport)}>Copy final report</button></section>}

      <footer><span>GB AI DEVELOPMENT STUDIO · V1</span><span>API key stays on the server</span></footer>
    </main>
  );
}
