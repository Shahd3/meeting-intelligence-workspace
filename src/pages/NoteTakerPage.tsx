import { useState } from "react";
import { MeetingStatus } from "../components/MeetingRow";
import { formatMeetingDate } from "../data/format";
import { useProcessing } from "../data/processing";
import type { Meeting, Workspace } from "../data/types";

export function NoteTakerPage({ meetings, workspaces, query, filter, onQuery, onFilter, onRecord, onMeeting }: {
  meetings: Meeting[]; workspaces: Workspace[]; query: string; filter: string;
  onQuery: (value: string) => void; onFilter: (value: string) => void; onRecord: () => void; onMeeting: (id: number) => void;
}) {
  const processing = useProcessing();
  const [newestFirst, setNewestFirst] = useState(true);
  const previews = processing.view?.intelligence.previews || [];
  const matches = meetings.filter(meeting => {
    const preview = previews.find(p => p.meeting_id === meeting.id);
    const workspace = workspaces.find(item => item.id === meeting.project)?.name || "Unassigned";
    const haystack = `${meeting.title} ${meeting.summary} ${preview?.summary || ""} ${preview?.topics || ""} ${workspace}`;
    return (filter === "all" || meeting.project === Number(filter)) && haystack.toLowerCase().includes(query.toLowerCase());
  }).sort((a, b) => newestFirst ? b.id - a.id : a.id - b.id);
  return <>
    <div className="heading"><div><span className="eyebrow">EVERY CONVERSATION, CONSIDERED</span><h1 className="heading-title">Your meeting notebook.</h1><p>The details you need. The headspace you deserve.</p></div><button className="dark" onClick={onRecord}>＋ New recording</button></div>
    <div className="toolbar"><input className="search" placeholder="Search conversations, topics, or workspaces…" aria-label="Search meetings" value={query} onChange={event => onQuery(event.target.value)} />
      <select className="select" aria-label="Workspace filter" value={filter} onChange={event => onFilter(event.target.value)}><option value="all">All workspaces</option><option value="0">Unassigned</option>{workspaces.map(workspace => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}</select>
      <button type="button" className="pill" aria-label={`Sort: ${newestFirst ? "newest" : "oldest"} first`} onClick={() => setNewestFirst(value => !value)}>{newestFirst ? "Newest first ↓" : "Oldest first ↑"}</button>
    </div>
    <div className="section"><small aria-live="polite">{matches.length} {matches.length === 1 ? "conversation" : "conversations"} · Your thinking, collected</small><span className="eyebrow">LIBRARY</span></div>
    <div className="library">{matches.map(meeting => {
      const workspace = workspaces.find(item => item.id === meeting.project);
      return <button className="card" key={meeting.id} onClick={() => onMeeting(meeting.id)}>
        <span className="card-top"><span className={`badge ${workspace?.color || "sage"}`} aria-hidden="true">▤</span><MeetingStatus meeting={meeting} /></span>
        <span className="card-title">{meeting.title}</span>
        <small>{formatMeetingDate(meeting.date)} · {meeting.duration}</small>
        <span className="card-bottom"><span className={`tag ${workspace?.color || ""}`}>{workspace?.name || "Unassigned"}</span><span aria-hidden="true">↗</span></span>
      </button>;
    })}</div>
    {!matches.length && <div className="empty">{meetings.length ? "No matching conversations. Try another search or workspace." : "No conversations yet. Start a recording to save your first meeting."}</div>}
  </>;
}
