"use client";

import { useState } from "react";
import JSZip from "jszip";

type FileItem = { path: string; content: string };
type Msg = { id: number; name: string; role: string; text: string; status: "working" | "done" | "failed" };

const team = [
  ["Researcher","researcher","⌕","Requirements and user workflows"],
  ["System Analyst","analyst","◇","Architecture and data design"],
  ["UI/UX Designer","designer","▧","Screens and user experience"],
  ["Frontend Developer","frontend","⌘","Actual frontend source files"],
  ["Backend Developer","backend","⚙","API and database source files"],
  ["Code Debugger","debugger","⌁","Source review and corrections"],
  ["QA Tester","qa","✓","Test plan and defect review"],
  ["Project Manager","manager","✳","Coordination and final handoff"]
];

const officePeople = [
  { name:"Researcher", role:"researcher", avatar:"🧑‍🔬", desk:"Research desk", x:12, y:22, task:"Reading project brief" },
  { name:"System Analyst", role:"analyst", avatar:"🧑‍💻", desk:"Analysis desk", x:38, y:22, task:"Mapping system flow" },
  { name:"UI/UX Designer", role:"designer", avatar:"👩‍🎨", desk:"Design studio", x:65, y:22, task:"Designing interface" },
  { name:"Frontend Developer", role:"frontend", avatar:"👨‍💻", desk:"Frontend station", x:12, y:66, task:"Building the UI" },
  { name:"Backend Developer", role:"backend", avatar:"🧑‍💻", desk:"Backend station", x:38, y:66, task:"Writing API code" },
  { name:"Code Debugger", role:"debugger", avatar:"🕵️", desk:"Debug lab", x:65, y:66, task:"Checking for errors" },
  { name:"QA Tester", role:"qa", avatar:"🧑‍🔧", desk:"QA station", x:85, y:66, task:"Testing the build" },
  { name:"Project Manager", role:"manager", avatar:"👩‍💼", desk:"Team hub", x:85, y:22, task:"Coordinating the team" }
];

export default function Home() {
  const [project,setProject]=useState("Create a modern POS system with inventory, cashier accounts, sales reports, product management, and an admin dashboard.");
  const [busy,setBusy]=useState(false);
  const [messages,setMessages]=useState<Msg[]>([]);
  const [active,setActive]=useState("");
  const [status,setStatus]=useState("Ready to build");
  const [phase,setPhase]=useState("idle");
  const [files,setFiles]=useState<FileItem[]>([]);
  const [selected,setSelected]=useState("index.html");
  const [preview,setPreview]=useState("");
  const [previewUrl,setPreviewUrl]=useState("");
  const [backendUrl,setBackendUrl]=useState("");
  const [terminal,setTerminal]=useState<string[]>([]);
  const [buildStatus,setBuildStatus]=useState("Not started");
  const [summary,setSummary]=useState("");
  const [error,setError]=useState("");
  const [tab,setTab]=useState<"chat"|"preview"|"code">("chat");
  const [zipBusy,setZipBusy]=useState(false);
  let nextId=1;

  async function startBuild(){
    if(busy||project.trim().length<10)return;
    setBusy(true);setMessages([]);setFiles([]);setPreview("");setPreviewUrl("");setBackendUrl("");setTerminal([]);setBuildStatus("Not started");setSummary("");setError("");setPhase("planning");setStatus("Starting AI development team…");setTab("chat");nextId=1;
    try{
      const res=await fetch("/api/team",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({project})});
      if(!res.ok){const d=await res.json().catch(()=>({}));throw new Error(d.error||"The build request failed.");}
      if(!res.body)throw new Error("Streaming response is unavailable.");
      const reader=res.body.getReader();const decoder=new TextDecoder();let buffer="";let current=0;
      while(true){
        const {value,done}=await reader.read();if(done)break;
        buffer+=decoder.decode(value,{stream:true});const chunks=buffer.split("\n\n");buffer=chunks.pop()||"";
        for(const frame of chunks){
          const line=frame.split("\n").find(x=>x.startsWith("data: "));if(!line)continue;
          const e=JSON.parse(line.slice(6));
          if(e.type==="phase"){setPhase(String(e.phase));setStatus(String(e.message));}
          if(e.type==="agent_start"){current=nextId++;setActive(String(e.name));setMessages(p=>[...p,{id:current,name:String(e.name),role:String(e.role),text:"",status:"working"}]);}
          if(e.type==="agent_chunk"){setMessages(p=>p.map(m=>m.id===current?{...m,text:m.text+String(e.text||"")}:m));}
          if(e.type==="agent_done"){setMessages(p=>p.map(m=>m.id===current?{...m,text:String(e.output||m.text),status:"done"}:m));setActive("");}
          if(e.type==="agent_failed"){setMessages(p=>p.map(m=>m.id===current?{...m,text:"BLOCKED: "+String(e.error||"Unknown error"),status:"failed"}:m));setActive("");}
          if(e.type==="fallback"||e.type==="retry")setStatus(String(e.message||"Retrying model…"));
          if(e.type==="code_progress")setStatus("Frontend and backend source files are being written…");
          if(e.type==="repair_progress")setStatus("Debugger is applying corrections…");
          if(e.type==="files_generated"){setStatus(`${e.count} project files generated. Starting review…`);}
          if(e.type==="repair_done"||e.type==="repair_skipped"||e.type==="auto_fix_done")setStatus(String(e.message));
          if(e.type==="terminal")setTerminal(p=>[...p,`[${String(e.stream||"log")}] ${String(e.text||"")}`].slice(-80));
          if(e.type==="build_start")setBuildStatus("Installing dependencies / building…");
          if(e.type==="build_result"){setBuildStatus(e.success?"BUILD PASSED":"BUILD FAILED");setTerminal(p=>[...p,String(e.output||"")].slice(-80));}
          if(e.type==="test_result"){setBuildStatus(p=>`${p} · TESTS ${e.success?"PASSED":"FAILED"}`);setTerminal(p=>[...p,String(e.output||"")].slice(-80));}
          if(e.type==="backend_failed")setTerminal(p=>[...p,`BACKEND WARNING: ${String(e.message||"Health check failed")}`].slice(-80));
          if(e.type==="sandbox_unavailable"||e.type==="sandbox_error")setBuildStatus(String(e.message||"Sandbox unavailable"));
          if(e.type==="preview_ready"){setPreviewUrl(String(e.url||""));setBackendUrl(String(e.backendUrl||""));setPreview(String(e.html||""));setTab("preview");}
          if(e.type==="build_failed")setBuildStatus("Build failed after auto-fix");
          if(e.type==="complete"){setFiles(Array.isArray(e.files)?e.files:[]);setSummary(String(e.summary||""));setStatus(String(e.message));setPhase("complete");setActive("");}
          if(e.type==="fatal"){setError(String(e.error));setStatus("Build stopped.");setPhase("error");}
        }
      }
    }catch(e){setError(e instanceof Error?e.message:"Unexpected error");setPhase("error");setStatus("Build stopped.");}
    finally{setBusy(false);setActive("");}
  }

  async function downloadZip(){
    if(!files.length||zipBusy)return;
    setZipBusy(true);
    try{
      const zip=new JSZip();
      for(const f of files)zip.file(`GB-AI-Generated-Project/${f.path}`,f.content);
      zip.file("GB-AI-Generated-Project/BUILD-NOTES.txt","Generated by GB AI Development Studio V3. Source was reviewed and, if E2B was configured, built and tested in a temporary isolated sandbox. Backend preview is temporary. Review all code before production use.\n");
      const blob=await zip.generateAsync({type:"blob"});
      const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="GB-AI-Generated-Project-V3.zip";a.click();URL.revokeObjectURL(url);
    }catch(e){setError(e instanceof Error?e.message:"Could not create ZIP.");}
    finally{setZipBusy(false);}
  }

  const currentFile=files.find(f=>f.path===selected);
  const progress=phase==="idle"?0:phase==="planning"?10:phase==="discussion"?22:phase==="coding"?38:phase==="debugging"?55:phase==="repair"?66:phase==="auto_fix"?78:phase==="complete"?100:0;

  return <main className="shell">
    <header className="topbar"><div className="brandMark">GB</div><div className="brandText"><strong>GB AI DEVELOPMENT STUDIO</strong><span>V3 · AUTONOMOUS CODE WORKSPACE</span></div><div className={`status ${busy?"statusLive":""}`}><i/>{busy?"BUILDING":"READY"}</div></header>
    <section className="hero"><div className="eyebrow">GEMINI MULTI-AGENT SOFTWARE TEAM</div><h1>From idea to<br/><em>working source code.</em></h1><p>Agents plan, discuss, generate source files, review and repair errors, run an isolated build/test cycle and launch a temporary live preview.</p></section>
    <section className="workspace">
      <div className="sectionHead"><div><span className="kicker">01 / NEW PROJECT</span><h2>What are we building?</h2></div><span className="pill">Automatic collaboration</span></div>
      <label className="fieldLabel" htmlFor="project">PROJECT INSTRUCTIONS</label>
      <textarea id="project" value={project} onChange={e=>setProject(e.target.value)} placeholder="Describe the website or app you want to build…"/>
      <div className="actions"><span className="hint">Planning → discussion → code → debug → QA → preview</span><button onClick={startBuild} disabled={busy||project.trim().length<10}>{busy?"AI team is building…":"Start development →"}</button></div>
      {error&&<div className="error">{error}</div>}
      <div className="progressBlock"><div className="progressLabel"><span>{status}</span><strong>{progress}%</strong></div><div className="progressTrack"><div style={{width:`${progress}%`}}/></div></div>
    </section>
    <section className="officeSection">
      <div className="sectionHead"><div><span className="kicker">02 / VIRTUAL OFFICE</span><h2>Inside the AI office</h2></div><span className={`pill ${busy?"livePill":""}`}>{busy?"● OFFICE ACTIVE":"● OFFICE IDLE"}</span></div>
      <p className="officeIntro">Watch the team move between workstations. The active character reflects the agent currently responding.</p>
      <div className={`officeScene ${busy?"officeBusy":""}`}>
        <div className="officeWindow"><span>GB DEVELOPMENT HQ</span><span>{busy?"TEAM IN SESSION":"AFTER HOURS"}</span></div>
        <div className="officePlant plantOne">🪴</div><div className="officePlant plantTwo">🌿</div>
        <div className="officeMeeting"><div className="meetingScreen">TEAM<br/>SYNC</div><div className="meetingSeats">🪑　🪑　🪑</div><small>COLLABORATION ROOM</small></div>
        {officePeople.map((person) => {
          const isActive = active === person.name;
          const isDone = messages.some(m => m.role === person.role && m.status === "done");
          const isFailed = messages.some(m => m.role === person.role && m.status === "failed");
          return <div key={person.role} className={`officeDesk desk-${person.role} ${isActive?"deskActive":""}`} style={{left:`${person.x}%`,top:`${person.y}%`}}>
            <div className="deskMonitor"><span>{isActive?"● LIVE":isDone?"✓ DONE":"GB"}</span><i/></div>
            <div className="deskSurface"/>
            <div className={`officeCharacter ${isActive?"characterWorking":""} ${busy&&!isActive?"characterIdle":""}`}><span className="characterEmoji">{person.avatar}</span>{isActive&&<span className="speechBubble">Working…</span>}</div>
            <div className="deskCaption"><strong>{person.name}</strong><small>{isFailed?"Needs attention":isActive?person.task:isDone?"Task completed":person.desk}</small></div>
          </div>;
        })}
        <div className="officeFloorLabel">OPEN OFFICE · 8 AI TEAM MEMBERS</div>
      </div>
      <div className="officeLegend"><span><i className="legendDot activeDot"/> Active agent</span><span><i className="legendDot doneDot"/> Completed task</span><span><i className="legendDot idleDot"/> Waiting</span></div>
    </section>
    <section className="teamSection"><div className="sectionHead"><div><span className="kicker">03 / YOUR SPECIALISTS</span><h2>Meet the team</h2></div><span className="muted">7 specialists + manager</span></div>
      <div className="agentGrid">{team.map(([name,role,icon,desc],i)=><article className={`agentCard ${active===name?"activeAgent":""}`} key={role}><div className="agentTop"><div className="agentIcon">{icon}</div><span className="agentNo">{role==="manager"?"LEAD":`AGENT 0${i+1}`}</span></div><h3>{name}</h3><p>{desc}</p><span className="agentState">{active===name?"● WORKING":messages.some(m=>m.role===role&&m.status==="done")?"● COMPLETED":"○ STANDBY"}</span></article>)}</div>
    </section>
    <section className="chatSection"><div className="sectionHead"><div><span className="kicker">04 / DEVELOPMENT WORKSPACE</span><h2>Watch your team work</h2></div><span className={`pill ${busy?"livePill":""}`}>{busy?"● LIVE":"WORKSPACE"}</span></div>
      <div className="tabs"><button className={tab==="chat"?"tab activeTab":"tab"} onClick={()=>setTab("chat")}>Team chat ({messages.length})</button><button className={tab==="preview"?"tab activeTab":"tab"} onClick={()=>setTab("preview")}>Live preview</button><button className={tab==="code"?"tab activeTab":"tab"} onClick={()=>setTab("code")}>Source files ({files.length})</button></div>
      {tab==="chat"&&<div className="chatFeed">{messages.length===0&&!busy?<div className="emptyChat"><div className="emptyIcon">✳</div><strong>Your development room is ready</strong><p>Start a project to watch each agent's work and review messages.</p></div>:messages.map(m=><article className="chatMessage" key={m.id}><div className="chatAvatar">{team.find(t=>t[1]===m.role)?.[2]||"✳"}</div><div className="chatBubble"><div className="chatMeta"><strong>{m.name}</strong><small>{m.status==="working"?"WORKING…":m.status==="failed"?"BLOCKED":"COMPLETED"}</small></div><div className="chatText">{m.text||<span className="typing">Preparing report…</span>}</div></div></article>)}</div>}
      {tab==="preview"&&<div className="previewWrap">{previewUrl?<><div className="previewNotice">Live preview hosted in a temporary isolated E2B sandbox. It expires automatically. Do not enter real customer data or secrets.</div><div className="buildMeta"><strong>{buildStatus}</strong><a href={previewUrl} target="_blank" rel="noreferrer">Open preview ↗</a></div>{backendUrl&&<div className="buildMeta"><span>Temporary backend endpoint</span><a href={backendUrl} target="_blank" rel="noreferrer">{backendUrl} ↗</a></div>}<iframe title="Generated website live preview" src={previewUrl} className="previewFrame"/></>:<div className="emptyChat"><div className="emptyIcon">▧</div><strong>Live preview will appear here</strong><p>V3 will create an isolated cloud workspace, install dependencies and run the frontend after the build passes.</p><p>Build status: {buildStatus}</p></div>}
        {terminal.length>0&&<div className="terminalBox"><div className="fileViewerHead"><strong>ISOLATED BUILD LOG</strong><span>{terminal.length} entries</span></div><pre>{terminal.join("\n")}</pre></div>}</div>}
      {tab==="code"&&<div className="codeWorkspace">{files.length===0?<div className="emptyChat"><strong>No generated files yet</strong><p>Start a project to create source files.</p></div>:<><div className="fileList">{files.map(f=><button className={selected===f.path?"fileButton selectedFile":"fileButton"} key={f.path} onClick={()=>setSelected(f.path)}>{f.path}</button>)}</div><div className="fileViewer"><div className="fileViewerHead"><strong>{currentFile?.path||"Select a file"}</strong><span>{currentFile?.content.length||0} characters</span></div><pre>{currentFile?.content||""}</pre></div></>}</div>}
    </section>
    {summary&&<section className="finalCard"><span className="kicker">PROJECT MANAGER / HANDOFF</span><h2>Development summary</h2><pre>{summary}</pre><button className="downloadButton" onClick={downloadZip} disabled={zipBusy}>{zipBusy?"Preparing ZIP…":"Download complete project ZIP ↓"}</button></section>}
    <footer><span>GB AI DEVELOPMENT STUDIO · V3.0</span><span>Gemini key stays server-side · Isolated build workspace · Temporary preview</span></footer>
  </main>;
}
