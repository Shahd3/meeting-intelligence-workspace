import { DeleteButton } from "../components/Icons";
import { MeetingRow } from "../components/MeetingRow";
import { ProjectAssistant } from "../components/ProjectAssistant";
import { WorkspaceTask } from "../components/WorkspaceTask";
import { MeetingTasks } from "../components/MeetingTasks";
import { meaningfulText } from "../data/intelligence";
import { useProcessing } from "../data/processing";
import type { ChatMessage, Completion, Meeting, Workspace } from "../data/types";

export function WorkspaceDetail({ workspace, meetings, completed, messages, onBack, onMeeting, onComplete, onAsk, onEdit, onDelete }: {
  workspace: Workspace; meetings: Meeting[]; completed: Completion; messages: ChatMessage[];
  onBack: () => void; onMeeting: (id: number) => void; onComplete: (key: string, value: boolean) => void; onAsk: (question: string) => void;
  onEdit: () => void; onDelete: () => void;
}) {
  const processing = useProcessing();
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
      <section className="panel"><span className="eyebrow">THE BIGGER PICTURE</span><h2 className="overview-title">Where things stand.</h2><p className="prose overview-text">{meaningfulText(workspace.description) ? workspace.description : workspace.overview}</p>
        <div className={`callout ${workspace.color}`}><span className="eyebrow">COLLECTIVE SUMMARY</span>{summaries.length ? summaries.map(n => <p className="prose" key={n.meeting.id}>{n.summary}</p>) : <p className="prose">{meetings.length ? "Summaries appear here once meeting notes are ready." : "Ready for your first conversation. Assign a meeting from your notebook to begin."}</p>}</div>
        <h3>Important decisions</h3>
        {decisions.length ? <ul className="decision-list">{decisions.map(n => <li key={n.meeting.id}><p className="prose">{n.decision}</p><button className="text" onClick={() => onMeeting(n.meeting.id)}>{n.meeting.title} ↗</button></li>)}</ul> : <p className="muted spaced">No decisions captured yet.</p>}
      </section>
      <section className="panel stacked-panel"><div className="section"><h2>Next steps</h2><span className="tag">Action items</span></div>
        {workspace.task && <WorkspaceTask workspace={workspace} checked={!!completed[`workspace-${workspace.id}`]} onChange={onComplete} />}
        {aiActions.map(a => <div className="task" key={a.id}><input type="checkbox" id={`workspace-ai-${a.id}`} checked={a.done} disabled={processing.busy} onChange={event => void processing.command("intelligence_request", { request: { kind: "complete_action", id: a.id, done: event.target.checked } })}/><label htmlFor={`workspace-ai-${a.id}`}>{a.text}<small>{a.owner ?? "Unassigned"}{a.deadline ? ` · ${a.deadline}` : ""} · {meetings.find(m => m.id === a.meetingId)?.title}</small></label><span className="tag">{a.done ? "Done" : "To do"}</span></div>)}
        {(sampleMeetings.some(m => m.actions.length) || (!workspace.task && !aiActions.length)) && <MeetingTasks meetings={sampleMeetings} workspaces={[workspace]} completed={completed} onComplete={onComplete} />}
      </section>
      <section className="panel stacked-panel"><div className="section"><h2>Meeting history</h2><small>{meetings.length} collected</small></div>{meetings.length ? meetings.map(meeting => <MeetingRow key={meeting.id} meeting={meeting} workspace={workspace} onOpen={onMeeting} />) : <p className="muted">No meetings assigned yet.</p>}</section>
    </div><ProjectAssistant key={workspace.id} workspace={workspace} meetings={meetings} messages={messages} onAsk={onAsk} onMeeting={onMeeting} /></div>
  </>;
}
