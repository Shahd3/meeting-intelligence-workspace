<div align="center">

<img src="docs/logo.png" alt="gather app icon" width="96">

# gather · Meeting Intelligence Workspace

**Record a meeting. Get notes you can trust.**<br>
A local-first Windows desktop app that records your meetings, transcribes them, and turns them into evidence-linked notes, action items and minutes, organized into project workspaces you can ask questions about.

[![CI](https://github.com/Shahd3/meeting-intelligence-workspace/actions/workflows/ci.yml/badge.svg)](https://github.com/Shahd3/meeting-intelligence-workspace/actions/workflows/ci.yml)
![Platform](https://img.shields.io/badge/platform-Windows-0078D6)
![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB)
![Rust](https://img.shields.io/badge/Rust-backend-B7410E)
![React](https://img.shields.io/badge/React_19-TypeScript-3178C6)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

[Features](#features) · [Screenshots](#screenshots) · [How it works](#how-it-works) · [Getting started](#getting-started) · [Privacy](#data--privacy) · [Roadmap](#status--roadmap)

<img src="docs/screenshots/home.jpg" alt="gather home screen with recent conversations, open action items and workspaces" width="880">

</div>

## Why

Meeting notes written by AI are only useful if you can trust them. gather keeps your audio on your machine, uses the AI provider *you* choose, and makes every summary point, decision and action item **cite the exact words from the transcript** it came from, so you can check it with one click.

## Features

**Capture**
- **Dual-track recording**: microphone and system audio (WASAPI loopback) as separate tracks, with pause/resume and a floating always-on-top control widget.
- **Crash-safe**: audio is written progressively. Interrupted recordings are detected and recovered on restart.
- **Meeting detection (opt-in)**: suggests recording when a Teams, Zoom or Google Meet call starts. It reads window and mic-session metadata only, never audio, and always asks first.

**Understand**
- **Transcription your way**: fully local with `whisper.cpp`, or any OpenAI-compatible transcription API (Groq, OpenAI, …).
- **Evidence-linked meeting notes**: summary, discussion topics, decisions, action items, open questions, follow-ups and attendees. Every item links to its source quote in the transcript, and items that can't be matched to the transcript are dropped rather than shown.
- **Long meetings**: transcripts are chunked, extracted, then merged, with a checkpoint after every stage.
- **English, Arabic or auto-detected** output, with right-to-left layout for Arabic.

**Share and organize**
- **Minutes of Meeting**: one click saves a clean, printable HTML document (summary, discussion, decisions, an action-item table with completion state) to Downloads. No extra AI call.
- **Project workspaces**: group meetings by project and track action items across them.
- **Workspace assistant**: ask "What did we decide?", "Which tasks are still open?" or "What changed?" and get answers drawn from the workspace's meeting notes, with links back to the meetings they came from. It can also write a "Where things stand" overview for you.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/meeting.jpg" alt="Meeting notes with summary, source links and discussion topics"><br><sub><b>Meeting notes</b>: every point links to its source in the transcript.</sub></td>
    <td width="50%"><img src="docs/screenshots/workspace.jpg" alt="Workspace page with collective summary and the workspace assistant"><br><sub><b>Workspaces</b>: a shared summary plus an assistant that answers from your notes.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/minutes.png" alt="Exported Minutes of Meeting HTML document"><br><sub><b>Minutes of Meeting</b>: a self-contained HTML file, ready to print or send.</sub></td>
    <td width="50%"><img src="docs/screenshots/settings.jpg" alt="Settings with recording and AI processing options"><br><sub><b>Settings</b>: bring your own provider. Keys live in Windows Credential Manager.</sub></td>
  </tr>
</table>

## How it works

```mermaid
flowchart LR
    A[🎙️ Record<br>mic + system audio] --> B[📝 Transcribe<br>Whisper local or API]
    B --> C[🧠 Extract notes<br>LLM, JSON schema]
    C --> D{Every quote<br>found in transcript?}
    D -- yes --> E[✅ Saved notes<br>with source links]
    D -- no --> F[Dropped]
    E --> G[📄 HTML minutes]
    E --> H[🗂️ Workspace<br>assistant & overview]
```

Each step runs as a durable background job in the Rust core, so closing the window never loses work and a failed step can be retried without redoing the ones that finished.

### Engineering highlights

| Area | What's done |
| --- | --- |
| **Durable job pipeline** | Transcription and generation run as backend-owned SQLite job queues with ownership claims, bounded retries with backoff, `Retry-After` handling, per-stage checkpoints and restart reconciliation. |
| **LLM output contract** | A versioned JSON schema plus server-side checks that every cited segment and quote exists in the stored transcript. The check tolerates segment boundaries and typography, drops points it can't verify, and never invents owners or deadlines. |
| **Strict UI/backend boundary** | React never touches SQL, file paths or secrets. It calls a small set of typed Tauri commands, and sensitive ones only accept calls from the main window. |
| **Secrets handling** | API keys live in Windows Credential Manager (no plaintext fallback), are zeroized after use, and are never logged or serialized. Provider responses that echo the key are rejected. |
| **Provider safety** | HTTP redirects are refused so credentials and audio can't be forwarded, responses are size-capped, and uploads are tied to the exact provider configuration the user approved. |
| **Data model** | 10 versioned SQLite migrations. Audio is stored as files, never as database blobs. Deleting a meeting never deletes its recordings. |
| **Process** | [Architecture Decision Records](docs/adr), feature-branch PRs, and CI running typecheck, build, `rustfmt`, `clippy -D warnings`, 80+ Rust tests and frontend tests. |

<details>
<summary><b>Architecture diagram</b></summary>

```mermaid
flowchart LR
    subgraph UI["React + TypeScript (WebView2)"]
        Pages[Pages & components]
        Adapter[Repository adapter]
    end
    subgraph Core["Rust core (Tauri 2)"]
        Cmd[Tauri commands]
        Rec[WASAPI recorder]
        Det[Meeting detection]
        STT[Transcription queue]
        Gen[Intelligence queue]
        Asst[Workspace assistant]
        Vault[Credential Manager vault]
    end
    DB[(SQLite)]
    WAV[/WAV tracks/]
    Whisper[[whisper.cpp]]
    API[[OpenAI-compatible APIs]]

    Pages --> Adapter -->|invoke| Cmd
    Cmd --> Rec --> WAV
    Rec --> DB
    Cmd --> DB
    STT --> Whisper
    STT --> API
    Gen --> API
    Asst --> API
    STT --> DB
    Gen --> DB
    Asst --> DB
    STT -.-> Vault
    Gen -.-> Vault
    Asst -.-> Vault
```

See [Architecture](docs/ARCHITECTURE.md) and the [ADRs](docs/adr) for the reasoning behind these choices.
</details>

## Getting started

### Prerequisites

- Windows 10/11
- Node.js 22.12+
- Rust (stable, MSVC toolchain)
- Microsoft C++ Build Tools ("Desktop development with C++" plus a Windows SDK)
- Microsoft Edge WebView2

See the official [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

### Run

```powershell
npm ci
npm run desktop:dev
```

If PowerShell blocks `npm.ps1`, use `npm.cmd` instead. `npm run dev` renders the frontend in a browser only; saving data requires the desktop app.

### First use

1. Open **Settings** (the gear icon) → **AI processing** and set up **Transcription** (local Whisper or an API such as Groq's `whisper-large-v3`) and **Meeting notes** (any chat-completions endpoint). Keys are stored in Windows Credential Manager.
2. Click **Start recording**, pick your audio sources, then **Stop & Save**.
3. Open the meeting from **Note Taker** to read the summary, action items and transcript, and click **Download MoM** to save the minutes.
4. Create a **workspace**, add your meetings to it, and ask the assistant about them.

Setup guides: [Transcription](docs/TRANSCRIPTION.md) · [AI providers](docs/AI_PROVIDERS.md) · [Meeting intelligence](docs/AI_MEETING_INTELLIGENCE.md) · [Recording](docs/WINDOWS_RECORDING.md) · [Desktop widget & detection](docs/DESKTOP_WIDGET.md)

## Development

```powershell
npm run build                                        # typecheck + frontend build
npm test                                             # frontend tests
cargo fmt   --manifest-path src-tauri/Cargo.toml -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test  --manifest-path src-tauri/Cargo.toml --lib
npm run desktop:build                                # release executable (no installer)
```

Rust tests that exercise the credential vault use real, randomly named Windows Credential Manager entries and delete them afterwards.

```text
src/                   React app: pages, components, data adapters, styles
src-tauri/src/         Rust core: storage, recording, detection, processing (speech-to-text), intelligence (LLM)
src-tauri/migrations/  Versioned SQLite schema
docs/                  Architecture, ADRs, feature guides, screenshots
tests/                 Frontend unit tests
```

## Data & privacy

| Data | Location |
| --- | --- |
| Database | `%APPDATA%\dev.meetingintelligence.workspace\workspace.sqlite3` |
| Audio | `%LOCALAPPDATA%\dev.meetingintelligence.workspace\recordings\` |
| API keys | Windows Credential Manager |

- Recording always starts with an explicit user action. Make sure everyone in the meeting has agreed to be recorded.
- Transcription and meeting notes are authorized separately, and older recordings are never uploaded automatically.
- The workspace assistant sends only saved meeting notes (never transcripts or audio), and only when you ask a question.
- Audio is kept until you delete it and is not encrypted at rest. See [Local data](docs/LOCAL_DATA.md).

## Status & roadmap

An actively developed personal project, not a released product.

- [x] Recording, recovery, playback, floating widget, meeting detection
- [x] Durable local and remote transcription
- [x] Evidence-linked meeting notes and HTML minutes
- [x] Workspace assistant and AI status overviews
- [ ] Speaker diarization
- [ ] Retention policies and encryption at rest
- [ ] Signed installer

## License

[MIT](LICENSE) © 2026 Shahd
