import { useState } from "react";
import { DeleteButton } from "../components/Icons";
import { MeetingRow } from "../components/MeetingRow";
import { ProjectAssistant, assistantRequest } from "../components/ProjectAssistant";
import { WorkspaceTask } from "../components/WorkspaceTask";
import { MeetingTasks } from "../components/MeetingTasks";
import { meaningfulText } from "../data/intelligence";
import { useProcessing } from "../data/processing";
import type { Completion, Meeting, Workspace } from "../data/types";

const LEGACY_OVERVIEW = "A new space to collect conversations and build shared understanding.";

export function WorkspaceDetail({ workspace, meetings, unassigned, completed, onBack, onMeeting, onComplete, onAddMeeting, onRefresh, onSettings, onEdit, onDelete }: {
  workspace: Workspace; meetings: Meeting[]; unassigned: Meeting[]; completed: Completion;
  onBack: () => void; onMeeting: (id: number) => void; onComplete: (key: string, value: boolean) => void;
  onAddMeeting: (id: number) => void; onRefresh: () => void; onSettings: () => void; onEdit: () => void; onDelete: () => void;
}) {
  const processing = useProcessing();
  const aiReady = !!processing.view?.ai.summarization?.key_saved;
  const [overviewBusy, setOverviewBusy] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const overview = meaningfulText(workspace.overview) && workspace.overview !== LEGACY_OVERVIEW ? workspace.overview : "";
  const refreshOverview = async () => {
    setOverviewBusy(true); setOverviewError(null);
    try { await assistantRequest({ kind: "overview", workspace_id: workspace.id }); onRefresh(); }
    catch (cause) { setOverviewError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setOverviewBusy(false); }
  };
  const previews = processing.view?.intelligence.previews || [];
  // Recorded meetings carry their notes in AI results; sample meetings carry them inline.
  const notes = meetings.map(meeting => {
    const preview = previews.find(p => p.meeting_id === meeting.id);
    return { meeting, summary: meeting.recorded ? preview?.summary : meeting.summary, decision: meeting.recorded ? preview?.decision : meeting.decision };
  });
  const summaries = notes.filter(n => meaningfulText(n.summary));
  const decisions = notes.filter(n => meaningfulText(n.decision));
  const aiActions = previews.filter(p => meetings.some(m => m.id === p.meeting_id)).flatMap(p => p.actions.filter(a => meaningfulText(a.text)).map(a => ({ ...a, meetingId: p.meeting_id })));
  const sampleMeetings = meetings.filter(m => !m.recorded);
  return <>
    <div className="detail-heading"><button className="circle" onClick={onBack} aria-label="Back to workspaces">←</button><span className={`badge workspace-badge ${workspace.color}`} aria-hidden="true">{workspace.symbol}</span><div><span className="eyebrow">PROJECT WORKSPACE / {meetings.length} {meetings.length === 1 ? "CONVERSATION" : "CONVERSATIONS"}</span><h1>{workspace.name}</h1></div><div className="detail-actions"><button className="pill" onClick={onEdit}>Edit workspace</button><DeleteButton label="Delete workspace" onClick={onDelete}/></div></div>
    <div className="project-layout"><div>
      <section className="panel"><div className="overview-head"><div><span className="eyebrow">THE BIGGER PICTURE</span><h2 className="overview-title">Where things stand.</h2></div>{meetings.length > 0 && <button className="pill" disabled={overviewBusy || !aiReady} title={aiReady ? "Write a fresh status overview from this workspace's meeting notes" : "Connect an AI provider in Settings first"} onClick={() => void refreshOverview()}>{overviewBusy ? "Writing…" : overview ? "✦ Refresh" : "✦ Write with AI"}</button>}</div>
        {meaningfulText(workspace.description) && <p className="muted workspace-purpose">{workspace.description}</p>}
        <p className={`prose overview-text ${overview ? "" : "muted"}`}>{overview || (meetings.length ? aiReady ? "No overview yet. Let AI write one from this workspace's meeting notes." : "No overview yet. Connect an AI provider in Settings to write one from your meeting notes." : "Add a meeting to start building the bigger picture.")}</p>
        {overviewError && <p className="inline-notice error" role="alert">{overviewError}</p>}
        <div className={`callout ${workspace.color}`}><span className="eyebrow">COLLECTIVE SUMMARY</span>{summaries.length ? summaries.map(n => <p className="prose" key={n.meeting.id}>{n.summary}</p>) : <p className="prose">{meetings.length ? "Summaries appear here once meeting notes are ready." : "Ready for your first conversation. Assign a meeting from your notebook to begin."}</p>}</div>
        <h3>Important decisions</h3>
        {decisions.length ? <ul className="decision-list">{decisions.map(n => <li key={n.meeting.id}><p className="prose">{n.decision}</p><button className="text" onClick={() => onMeeting(n.meeting.id)}>{n.meeting.title} ↗</button></li>)}</ul> : <p className="muted spaced">No decisions captured yet.</p>}
      </section>
      <section className="panel stacked-panel"><div className="section"><h2>Next steps</h2><span className="tag">Action items</span></div>
        {workspace.task && <WorkspaceTask workspace={workspace} checked={!!completed[`workspace-${workspace.id}`]} onChange={onComplete} />}
        {aiActions.map(a => <div className="task" key={a.id}><input type="checkbox" id={`workspace-ai-${a.id}`} checked={a.done} disabled={processing.busy} onChange={event => void processing.command("intelligence_request", { request: { kind: "complete_action", id: a.id, done: event.target.checked } })}/><label htmlFor={`workspace-ai-${a.id}`}>{a.text}<small>{a.owner ?? "Unassigned"}{a.deadline ? ` · ${a.deadline}` : ""} · {meetings.find(m => m.id === a.meetingId)?.title}</small></label><span className="tag">{a.done ? "Done" : "To do"}</span></div>)}
        {(sampleMeetings.some(m => m.actions.length) || (!workspace.task && !aiActions.length)) && <MeetingTasks meetings={sampleMeetings} workspaces={[workspace]} completed={completed} onComplete={onComplete} />}
      </section>
      <section className="panel stacked-panel"><div className="section"><h2>Meeting history</h2><small>{meetings.length} collected</small></div>
        {unassigned.length > 0 && <label className="add-meeting"><span>Add a meeting</span><select className="select" value="" onChange={event => { if (event.target.value) onAddMeeting(Number(event.target.value)); }}><option value="">Choose an unassigned meeting…</option>{unassigned.map(m => <option key={m.id} value={m.id}>{m.title} · {m.date}</option>)}</select></label>}{meetings.length ? meetings.map(meeting => <MeetingRow key={meeting.id} meeting={meeting} workspace={workspace} onOpen={onMeeting} />) : <p className="muted">No meetings here yet. {unassigned.length ? "Pick one above, or assign one from its meeting page." : "Record a meeting, then assign it from its meeting page."}</p>}</section>
    </div><ProjectAssistant key={workspace.id} workspace={workspace} meetings={meetings} onMeeting={onMeeting} onSettings={onSettings} /></div>
  </>;
}
