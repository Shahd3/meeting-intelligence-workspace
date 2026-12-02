import { useState, type ReactNode } from "react";
import { useProcessing } from "../data/processing";
import { direction, friendlyIntelligenceError, meaningfulText, meaningfulPoints, type Evidence, type Point } from "../data/intelligence";
import type { Meeting, MeetingTab } from "../data/types";

const ACTIVE = ["queued", "processing", "retryable"];

function AiCard({ tone, icon, title, children }: { tone: "attention" | "working" | "idle"; icon: ReactNode; title: string; children: ReactNode }) {
 return <section className={`ai-card ${tone}`} role={tone === "attention" ? "alert" : "status"}><span className="ai-card-icon" aria-hidden="true">{icon}</span><div className="ai-card-body"><h3>{title}</h3>{children}</div></section>;
}

/** Status and controls for a recorded meeting's AI notes: one clear card per state. */
export function IntelligenceControls({ meetingId, onTranscript, onSettings }: { meetingId: number; onTranscript?: () => void; onSettings?: () => void }) {
 const data = useProcessing(); const view = data.view?.intelligence; const provider = data.view?.ai.summarization;
 const [approved, setApproved] = useState(false); const [selected, setSelected] = useState(""); const [confirming, setConfirming] = useState(false);
 if (!view || data.view?.transcript_meeting_id !== meetingId) return <p className="muted ai-loading" role="status">Loading meeting notes…</p>;
 const choices = view.transcripts; const transcript = choices.find(t => t.id === selected) || choices.find(t => t.id === view.result?.transcript_id) || choices[0];
 const jobs = view.jobs.filter(j => j.meeting_id === meetingId); const active = jobs.some(j => ACTIVE.includes(j.state));
 const latest = jobs[jobs.length - 1];
 const failed = !active && latest?.state === "failed";
 const canRetry = failed && latest.attempts < 5 && latest.requests < 64;
 const needsConsent = !!provider && !provider.automatic_generation;
 const generate = () => void data.command("intelligence_request", { request: { kind: "generate", transcript_id: transcript?.id, revision: provider?.revision, authorized: approved, regenerate: !!view.result || latest?.state === "failed" } }).then(ok => { if (ok) { setApproved(false); setConfirming(false); } });
 const retry = () => void data.command("intelligence_request", { request: { kind: "retry", id: latest.id } });

 const consent = needsConsent && provider && <label className="ai-consent"><input type="checkbox" checked={approved} onChange={event => setApproved(event.target.checked)} />Send this transcript to {provider.remote?.model} at {provider.remote?.base_url}. Charges from your provider may apply.</label>;
 const source = choices.length > 1 && <label className="ai-source">Transcript to analyze<select className="select" value={transcript?.id || ""} onChange={event => setSelected(event.target.value)}>{choices.map((t, i) => <option key={t.id} value={t.id}>Recording {i + 1} · {t.segment_count} segments</option>)}</select></label>;
 const generateButton = (label: string, cls = "dark") => <button className={cls} disabled={data.busy || !provider?.key_saved || (needsConsent && !approved)} onClick={generate}>{label}</button>;
 const errors = <>{view.worker_error && <p className="ai-card-error" role="alert">{view.worker_error}</p>}{data.error && <p className="ai-card-error" role="alert">{data.error}</p>}</>;

 if (!choices.length) return <AiCard tone="working" icon="◌" title="Waiting for the transcript"><p>Meeting notes are written once transcription finishes.</p>{errors}</AiCard>;

 if (active) {
  const stage = latest.state === "processing" ? latest.stage.replaceAll("_", " ") : latest.state === "retryable" ? "Retrying shortly" : "Queued";
  return <AiCard tone="working" icon={<span className="ai-spinner"/>} title={view.result ? "Refreshing your meeting notes…" : "Writing your meeting notes…"}>
   <p>{stage}{latest.state === "retryable" && latest.next_attempt_at ? ` · next attempt at ${new Date(latest.next_attempt_at * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : ""}. You can leave this screen — the notes will be here when you come back.</p>
   {latest.error && latest.state === "retryable" && <p className="ai-card-detail">{friendlyIntelligenceError(latest.error)}</p>}{errors}
  </AiCard>;
 }

 if (!provider) return <AiCard tone="idle" icon="✦" title="Turn this transcript into meeting notes"><p>Connect an AI provider under Settings → AI processing to generate a summary, decisions and action items. Your transcript is already saved.</p><div className="ai-card-actions">{onSettings && <button className="dark" onClick={onSettings}>Open Settings</button>}{onTranscript && <button className="text" onClick={onTranscript}>Read the transcript</button>}</div>{errors}</AiCard>;

 if (failed) return <AiCard tone="attention" icon="!" title={view.result ? "We couldn't refresh these notes" : "We couldn't create notes for this meeting"}>
  <p>{friendlyIntelligenceError(latest.error)}</p>
  <p className="ai-card-detail">{view.result ? "Your previous notes are still shown below." : "Your recording and transcript are safe."}</p>
  {!canRetry && <>{source}{consent}</>}
  <div className="ai-card-actions">
   {canRetry ? <button className="dark" disabled={data.busy} onClick={retry}>Try again</button> : generateButton("Start over")}
   {!view.result && onTranscript && <button className="pill" onClick={onTranscript}>Read the transcript</button>}
  </div>
  {latest.error && <details className="ai-card-tech"><summary>Technical details</summary><p>{latest.error}</p><small>Attempts: {latest.attempts} · Requests: {latest.requests}</small></details>}
  {errors}
 </AiCard>;

 if (!view.result) return <AiCard tone="idle" icon="✦" title="Turn this transcript into meeting notes"><p>Get a summary, decisions and action items, each linked back to what was said.</p>{source}{consent}<div className="ai-card-actions">{generateButton("Generate meeting notes")}</div>{!provider.key_saved && <p className="ai-card-detail">Save an API key under Settings → AI processing first.</p>}{errors}</AiCard>;

 return <div className="ai-strip"><span><span aria-hidden="true">✦</span> AI-generated draft — click “Source” on any item to see where it came from.</span>
  {!confirming ? <button className="text" disabled={data.busy} onClick={() => setConfirming(true)}>Regenerate</button> : <div className="ai-strip-confirm">{source}{consent}<div className="ai-card-actions">{generateButton("Regenerate notes", "pill")}<button className="text" onClick={() => { setConfirming(false); setApproved(false); }}>Cancel</button></div></div>}
  {errors}
 </div>;
}

export function EvidenceLinks({ evidence, onEvidence }: { evidence: Evidence[]; onEvidence: (id: string) => void }) {
 const unique = evidence.filter((e, i, all) => all.findIndex(other => other.segment_id === e.segment_id) === i);
 if (!unique.length) return null;
 return <span className="evidence-links">{unique.map((e, i) => <button className="text" title={`“${e.quote}”`} key={e.segment_id} onClick={() => onEvidence(e.segment_id)}>Source{unique.length > 1 ? ` ${i + 1}` : ""}</button>)}</span>;
}
function Facts({ points, onEvidence }: { points: Point[]; onEvidence: (id: string) => void }) {
 return <ul className="fact-list">{points.map((p, i) => <li key={i}><span>{p.text}</span><EvidenceLinks evidence={p.evidence} onEvidence={onEvidence}/></li>)}</ul>;
}

export function IntelligenceContent({ meeting, tab, onEvidence, onTranscript }: { meeting: Meeting; tab: MeetingTab; onEvidence: (id: string) => void; onTranscript?: () => void }) {
 const data = useProcessing(); const view = data.view?.intelligence; const result = view?.result;
 const [editing, setEditing] = useState(false); const [names, setNames] = useState("");
 if (!view || data.view?.transcript_meeting_id !== meeting.id) return <p className="muted" role="status">Loading saved meeting notes…</p>;
 const jobs = view.jobs.filter(j => j.meeting_id === meeting.id);
 if (!result) {
  const working = jobs.some(j => ACTIVE.includes(j.state));
  return <div className="notes-empty"><span aria-hidden="true">{working ? "✎" : "✦"}</span><h3>{working ? "Notes are on their way" : "No notes yet"}</h3><p className="muted">{working ? "They'll appear here as soon as the analysis finishes." : "Once AI notes are generated, the summary, decisions and action items show up here."}</p>{onTranscript && <button className="pill" onClick={onTranscript}>Read the transcript</button>}</div>;
 }
 const n = result.notes;
 const attendees = (view.attendees_override ?? n.attendees.filter(a => meaningfulText(a.name)).map(a => a.role ? `${a.name} (${a.role})` : a.name)).filter(meaningfulText);
 const topics = n.topics.map(t => ({ ...t, points: meaningfulPoints(t.points) })).filter(t => t.points.length);
 const decisions = meaningfulPoints(n.decisions), questions = meaningfulPoints(n.open_questions), followups = meaningfulPoints(n.follow_ups);
 const actions = n.action_items.map((action, ordinal) => ({ action, ordinal })).filter(({ action }) => meaningfulText(action.description.text));
 const dir = direction(n.executive_summary.text + n.topics.map(t => t.heading).join(" "));
 const hasSummary = meaningfulText(n.executive_summary.text);
 const side = [["Decisions", decisions, "decided"], ["Open questions", questions, "open"], ["Follow-ups", followups, "follow"]] as const;
 const filled = side.filter(([, points]) => points.length);

 return <div className="meeting-intelligence" dir={dir}>
  {jobs.some(j => ACTIVE.includes(j.state)) && <p className="inline-notice" role="status">Showing your previous notes while new ones are prepared.</p>}
  {result.coverage.source_warning && <p className="recording-warning">{result.coverage.source_warning}</p>}
  {tab === "Summary" && <>
   <div className="summary-lead">{hasSummary ? <><p className="prose">{n.executive_summary.text}</p><EvidenceLinks evidence={n.executive_summary.evidence} onEvidence={onEvidence}/></> : <p className="muted">No overall summary was identified for this conversation.</p>}</div>
   <div className="attendee-row">
    <span className="eyebrow">IN THE ROOM</span>
    {!editing && <div className="participants">{attendees.length ? attendees.map(name => <span className="pill" key={name}>{name}</span>) : <span className="muted">Not identified from the recording</span>}</div>}
    {!editing && <button className="text" onClick={() => { setEditing(true); setNames(attendees.join("\n")); }}>{attendees.length ? "Edit" : "Add attendees"}</button>}
    {!editing && view.attendees_override !== null && <button className="text" disabled={data.busy} onClick={() => void data.command("intelligence_request", { request: { kind: "attendees", meeting_id: meeting.id, names: null } })}>Reset to detected</button>}
    {editing && <form className="attendee-form" onSubmit={event => { event.preventDefault(); void data.command("intelligence_request", { request: { kind: "attendees", meeting_id: meeting.id, names: names.split("\n").map(s => s.trim()).filter(Boolean) } }).then(ok => { if (ok) setEditing(false); }); }}><label className="field">One name per line<textarea value={names} onChange={event => setNames(event.target.value)} rows={4}/></label><div className="ai-card-actions"><button className="dark" disabled={data.busy}>Save attendees</button><button type="button" className="text" onClick={() => setEditing(false)}>Cancel</button></div></form>}
   </div>
   <div className={`notes-grid ${filled.length ? "" : "single"}`}>
    <div className="notes-main">
     <h3>Discussion</h3>
     {topics.length ? topics.map((t, i) => <article className="topic-card" key={i}><h4>{meaningfulText(t.heading) ? t.heading : "Discussion points"}</h4><Facts points={t.points} onEvidence={onEvidence}/></article>) : <p className="muted">No discussion points were documented.</p>}
     {!filled.length && <p className="muted notes-none">No decisions, open questions or follow-ups were captured in this conversation.</p>}
    </div>
    {filled.length > 0 && <div className="notes-side">
     {filled.map(([title, points, cls]) => <section className={`side-card ${cls}`} key={title}><h3>{title}<small>{points.length}</small></h3><Facts points={points} onEvidence={onEvidence}/></section>)}
    </div>}
   </div>
  </>}
  {tab === "Action items" && (actions.length ? actions.map(({ action: a, ordinal: i }) => { const state = result.actions.find(s => s.ordinal === i); return <div className="task intelligence-action" key={state?.id || i}><input type="checkbox" id={`intelligence-action-${state?.id}`} checked={state?.done || false} disabled={data.busy || !state} onChange={event => void data.command("intelligence_request", { request: { kind: "complete_action", id: state?.id, done: event.target.checked } })}/><div><label htmlFor={`intelligence-action-${state?.id}`}>{a.description.text}</label><small>{meaningfulText(a.owner) ? a.owner : "Unassigned"}{meaningfulText(a.deadline) ? ` · ${a.deadline}` : ""}</small><EvidenceLinks evidence={[...a.description.evidence, ...a.owner_evidence, ...a.deadline_evidence]} onEvidence={onEvidence}/></div><span className="tag">{state?.done ? "Done" : "To do"}</span></div>; }) : <div className="notes-empty"><span aria-hidden="true">✓</span><h3>No action items</h3><p className="muted">Nothing in this conversation was assigned as a task.</p></div>)}
 </div>;
}
