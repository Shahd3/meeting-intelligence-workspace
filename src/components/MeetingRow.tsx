import { intelligenceLabel, meetingNotesReady } from "../data/intelligence";
import { formatMeetingDate } from "../data/format";
import { processingLabel, useProcessing } from "../data/processing";
import type { Meeting, Workspace } from "../data/types";

/** One status per meeting: transcription first, then AI analysis. Shared by rows and cards. */
export function useMeetingStatus(meeting: Meeting): { label: string; tone: string } | null {
  const { view } = useProcessing();
  if (!meeting.recorded) return { label: "Sample notes", tone: "" };
  if (!view) return null;
  const transcription = processingLabel(view.jobs.find(job => job.meeting_id === meeting.id));
  if (transcription) return { label: transcription, tone: "sage" };
  if (meetingNotesReady(meeting.id, view.jobs, view.intelligence.jobs)) return { label: "Notes ready", tone: "notes-ready" };
  const latest = view.intelligence.jobs.filter(job => job.meeting_id === meeting.id).at(-1);
  if (!latest) return null;
  return { label: intelligenceLabel(latest.state), tone: latest.state === "failed" ? "attention" : "lav" };
}

export function MeetingStatus({ meeting }: { meeting: Meeting }) {
  const status = useMeetingStatus(meeting);
  return status ? <span className={`tag meeting-status ${status.tone}`}>{status.label}</span> : null;
}

export function MeetingRow({ meeting, workspace, onOpen }: { meeting: Meeting; workspace?: Workspace; onOpen: (id: number) => void }) {
  return <button className="row" onClick={() => onOpen(meeting.id)}>
    <span className={`badge ${workspace?.color || "sage"}`} aria-hidden="true">▤</span>
    <span className="row-body"><span className="row-title">{meeting.title}</span><small>{workspace?.name || "Unassigned"} · {formatMeetingDate(meeting.date)} · {meeting.duration}</small></span>
    <MeetingStatus meeting={meeting} />
    <span aria-hidden="true">↗</span>
  </button>;
}
