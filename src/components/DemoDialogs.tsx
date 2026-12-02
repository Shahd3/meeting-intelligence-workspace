import { useState } from "react";
import { formatTime } from "../data/simulation";
import type { Color, Workspace } from "../data/types";

export function CreateWorkspaceForm({ onSave, onClose, initial }: { onSave: (name: string, description: string, color: Color) => void; onClose: () => void; initial?: Workspace }) {
  const [name, setName] = useState(initial?.name || "");
  const [description, setDescription] = useState(initial?.description || "");
  const [color, setColor] = useState<Color>(initial?.color || "pink");
  return <><p className="muted">Give your project a home. The context will follow.</p><form onSubmit={event => { event.preventDefault(); if (name.trim()) onSave(name.trim(), description.trim(), color); }}>
    <label className="field">Workspace name<input placeholder="e.g. Website redesign" value={name} onChange={event => setName(event.target.value)} required maxLength={50} /></label>
    <label className="field">A little about this project<textarea rows={3} placeholder="What are you working toward?" value={description} onChange={event => setDescription(event.target.value)} maxLength={180} /></label>
    <label className="field">Color identity<select value={color} onChange={event => setColor(event.target.value as Color)}><option value="pink">Soft pink</option><option value="sage">Sage green</option><option value="lav">Lavender</option><option value="yellow">Butter yellow</option><option value="peach">Peach</option></select></label>
    <div className="actions"><button type="button" className="pill" onClick={onClose}>Cancel</button><button className="dark" disabled={!name.trim()}>{initial ? "Save workspace ↗" : "Create workspace ↗"}</button></div>
  </form></>;
}

export function SaveMeetingForm({ seconds, workspaces, onSave, onClose, initialTitle, initialProject }: {
  initialTitle: string; initialProject: number; seconds: number; workspaces: Workspace[]; onSave: (title: string, project: number) => void; onClose: () => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [project, setProject] = useState(initialProject);
  return <><div className="callout recording-result"><span className="tip-symbol">✓</span><h2>Your conversation is ready.</h2><p className="muted">{formatTime(seconds)} captured · WAV saved locally · AI processing not started</p></div>
    <form onSubmit={event => { event.preventDefault(); if (title.trim()) onSave(title.trim(), project); }}>
      <label className="field">Meeting title<input value={title} onChange={event => setTitle(event.target.value)} required maxLength={90} /></label>
      <label className="field">Workspace (optional)<select value={project} onChange={event => setProject(Number(event.target.value))}><option value="0">Unassigned</option>{workspaces.map(workspace => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}</select></label>
      <div className="actions"><button type="button" className="pill" onClick={onClose}>Keep for later</button><button className="dark" disabled={!title.trim()}>Save & review ↗</button></div>
    </form>
  </>;
}

export function AboutDemo({ onClose }: { onClose: () => void }) {
  return <><p className="prose">Record meetings in Note Taker, get transcripts and evidence-linked notes, and gather related conversations in Workspaces.</p>
    <ul className="about-list prose">
      <li><strong>Stored on this computer.</strong> Meetings, audio, transcripts and notes are kept locally.</li>
      <li><strong>AI you choose.</strong> Transcription and meeting notes use the providers you set up in Settings. Nothing is sent to a remote provider until you authorize it.</li>
      <li><strong>Workspace assistant is a preview.</strong> Its answers are simulated and last for this session only.</li>
    </ul>
    <button className="dark" onClick={onClose}>Let’s explore ↗</button></>;
}
