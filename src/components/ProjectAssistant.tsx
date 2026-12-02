import { useCallback, useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { useProcessing } from "../data/processing";
import { formatMeetingDate } from "../data/format";
import type { ChatMessage, Meeting, Workspace } from "../data/types";

const suggestions = [
  ["Decisions so far", "What decisions have we made so far?"], ["Open tasks", "Which action items are still open, and who owns them?"],
  ["What changed?", "What changed between our meetings?"], ["Open questions", "What questions are still unresolved?"],
];

type AssistantView = { messages: ChatMessage[]; overview: string | null };
export async function assistantRequest(request: Record<string, unknown>): Promise<AssistantView> {
  if (!isTauri()) throw new Error("The workspace assistant is available in the desktop app.");
  return invoke<AssistantView>("workspace_assistant", { request });
}
const message = (cause: unknown) => cause instanceof Error ? cause.message : String(cause);

export function ProjectAssistant({ workspace, meetings, onMeeting, onSettings }: {
  workspace: Workspace; meetings: Meeting[]; onMeeting: (id: number) => void; onSettings: () => void;
}) {
  const provider = useProcessing().view?.ai.summarization;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    assistantRequest({ kind: "history", workspace_id: workspace.id }).then(view => { if (live) setMessages(view.messages); }).catch(cause => { if (live) setError(message(cause)); });
    return () => { live = false; };
  }, [workspace.id]);
  useEffect(() => { if (container.current) container.current.scrollTop = container.current.scrollHeight; }, [messages, pending]);
  const ready = !!provider?.key_saved;
  const ask = useCallback(async (value: string) => {
    const text = value.trim();
    if (!text || pending) return;
    setPending(text); setError(null); setQuestion("");
    try { setMessages((await assistantRequest({ kind: "ask", workspace_id: workspace.id, question: text })).messages); }
    catch (cause) { setError(message(cause)); setQuestion(text); }
    finally { setPending(null); }
  }, [pending, workspace.id]);
  const clear = async () => {
    try { setMessages((await assistantRequest({ kind: "clear", workspace_id: workspace.id })).messages); setError(null); } catch (cause) { setError(message(cause)); }
  };

  return <section className="panel assistant"><div className="assistant-head"><div className="section flush"><h2>Connect the dots ✦</h2><span className={`tag ${workspace.color}`}>Workspace AI</span></div><small>Reads the notes from {meetings.length} {meetings.length === 1 ? "meeting" : "meetings"} in {workspace.name}{messages.length > 0 && <> · <button className="text assistant-clear" disabled={!!pending} onClick={() => void clear()}>Clear chat</button></>}</small></div>
    <div className="messages" ref={container} role="log" aria-label="Workspace assistant conversation" aria-relevant="additions">
      <div className="bubble"><span className="eyebrow">GATHER / YOUR PROJECT COMPANION</span><p className="spaced">Ask about decisions, open tasks, or what changed across <strong>{workspace.name}</strong>. Answers come from your saved meeting notes.</p></div>
      {!ready && <div className="bubble notice"><p>Connect an AI provider to start asking questions.</p><button className="pill" onClick={onSettings}>Open Settings</button></div>}
      {ready && !meetings.length && <div className="bubble notice"><p>Add a meeting to this workspace first — the assistant only answers from its notes.</p></div>}
      {messages.map(item => <div key={item.id} className={`bubble ${item.user ? "user" : ""}`}><span className="sr-only">{item.user ? "You: " : "Assistant: "}</span><span className="bubble-text">{item.text}</span>
        {!!item.meetingIds.length && <div className="references"><small>FROM YOUR MEETINGS</small>{item.meetingIds.map(id => {
          const meeting = meetings.find(m => m.id === id);
          return meeting && <button className="ref" key={id} onClick={() => onMeeting(id)}>{meeting.title} · {formatMeetingDate(meeting.date)} ↗</button>;
        })}</div>}
      </div>)}
      {pending && <><div className="bubble user"><span className="bubble-text">{pending}</span></div><div className="bubble thinking" role="status"><span className="dots" aria-hidden="true"><i/><i/><i/></span> Reading your notes…</div></>}
      {error && <div className="bubble error" role="alert">{error}{/Settings/.test(error) && <button className="pill" onClick={onSettings}>Open Settings</button>}</div>}
    </div>
    <div className="suggestions">{suggestions.map(([label, value]) => <button key={value} disabled={!ready || !meetings.length || !!pending} onClick={() => void ask(value)}>{label} ↗</button>)}</div>
    <form className="chat" onSubmit={event => { event.preventDefault(); void ask(question); }}><input placeholder={ready ? "Ask about this workspace…" : "Connect an AI provider in Settings"} aria-label="Workspace question" value={question} onChange={event => setQuestion(event.target.value)} maxLength={1000} disabled={!ready || !!pending} required /><button className="dark send" aria-label="Send question" disabled={!ready || !!pending}>↑</button></form>
    <small className="assistant-disclaimer">{ready && provider?.remote ? `Your question and this workspace's meeting notes are sent to ${provider.remote.model}. Transcripts and audio stay on this device.` : "Nothing is sent until an AI provider is connected."}</small>
  </section>;
}
