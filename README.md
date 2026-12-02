# Meeting Intelligence Workspace

[![CI](https://github.com/Shahd3/meeting-intelligence-workspace/actions/workflows/ci.yml/badge.svg)](https://github.com/Shahd3/meeting-intelligence-workspace/actions/workflows/ci.yml)
![Platform](https://img.shields.io/badge/platform-Windows-0078D6)
![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB)
![Rust](https://img.shields.io/badge/Rust-backend-B7410E)
![React](https://img.shields.io/badge/React_19-TypeScript-3178C6)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

A local-first Windows desktop app that **records your meetings, transcribes them, and turns them into evidence-linked notes, action items and minutes**, then organizes everything into project workspaces.

Your audio and data stay on your machine. AI providers are bring-your-own (local Whisper or any OpenAI-compatible API), and nothing is sent anywhere unless you explicitly authorize it.

<!-- Screenshot: add docs/screenshots/meeting-detail.png and uncomment.
<p align="center"><img src="docs/screenshots/meeting-detail.png" alt="Meeting details with summary, action items and transcript" width="820"></p>
-->

## Features

- **Dual-track recording**: captures microphone and system audio (WASAPI loopback) as separate tracks, with pause/resume and a floating always-on-top control widget.
- **Crash-safe by design**: audio is written progressively. Interrupted recordings are detected and recovered on restart, and the window can't be closed mid-capture by accident.
- **Meeting detection (opt-in)**: suggests recording when a likely Teams, Zoom or Google Meet call starts. It reads window identity and mic-session metadata only, never audio, and always asks before recording.
- **Transcription your way**: fully local with `whisper.cpp`, or any OpenAI-compatible transcription API.
- **Structured meeting intelligence**: summary, decisions, action items (owners and deadlines only when stated verbatim), open questions and attendees. **Every claim cites an exact quote from the transcript**, and output that cites text not in the transcript is rejected.
- **Long meetings**: transcripts are split into chunks, extracted separately, then merged, with a checkpoint after every stage.
- **Minutes export**: deterministic Markdown meeting minutes saved to Downloads, with no extra AI call.
- **Workspaces**: group meetings by project and track tasks across them.
- **English, Arabic or auto-detected** output language.

## Engineering highlights

| Area | What's done |
| --- | --- |
| **Durable job pipeline** | Transcription and generation run as backend-owned SQLite job queues with ownership claims, bounded retries with backoff, `Retry-After` handling, per-stage checkpoints and restart reconciliation. Closing the UI never cancels work, and finished work is not repeated after a retry. |
| **Strict UI/backend boundary** | React never touches SQL, file paths or secrets. It calls a small set of typed Tauri commands. Sensitive ones (AI settings, upload approval, exports) only accept calls from the main window. |
| **Secrets handling** | API keys live in Windows Credential Manager (no plaintext fallback), are zeroized after use, and are never logged or serialized. Provider responses that echo the key are rejected. |
| **Provider safety** | HTTP redirects are refused so credentials and audio can't be forwarded. Responses are size-capped. Each upload needs approval, which is tied to the exact provider configuration that was approved. |
| **LLM output contract** | A versioned JSON schema plus server-side validation checks every cited segment ID and quote against the stored transcript before anything is saved. |
| **Data model** | 9 versioned SQLite migrations. Audio is stored as files, never as database blobs. Deleting a meeting never deletes recordings. |
| **Process** | Architecture Decision Records in [`docs/adr`](docs/adr), feature-branch PRs, and CI running typecheck, build, `rustfmt`, `clippy -D warnings`, and 70+ Rust tests plus frontend tests. |

## Architecture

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
    STT --> DB
    Gen --> DB
    STT -.-> Vault
    Gen -.-> Vault
```

See [Architecture](docs/ARCHITECTURE.md) and the [ADRs](docs/adr) for the reasoning behind these choices.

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

If PowerShell blocks `npm.ps1`, use `npm.cmd` instead of changing the execution policy. `npm run dev` renders the frontend in a browser only; persistence requires the desktop host.

### First use

1. Create a workspace.
2. Click **New Recording**, choose audio sources (Windows defaults are recommended), then **Start** and **Stop & Save**.
3. Open **Recording preferences → AI Processing** to configure transcription (local Whisper or a remote API) and summarization (any chat-completions endpoint). Keys are stored in Windows Credential Manager.
4. Open the meeting to see the summary, action items and transcript, assign it to a workspace, or **Generate MoM** to export minutes.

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
src/            React app: pages, components, data adapters, styles
src-tauri/src/  Rust core: storage, recording, detection, processing (STT), intelligence (LLM)
src-tauri/migrations/  Versioned SQLite schema
docs/           Architecture, ADRs, feature docs
tests/          Frontend unit tests
```

## Data & privacy

| Data | Location |
| --- | --- |
| Database | `%APPDATA%\dev.meetingintelligence.workspace\workspace.sqlite3` |
| Audio | `%LOCALAPPDATA%\dev.meetingintelligence.workspace\recordings\` |
| API keys | Windows Credential Manager |

- Recording always requires an explicit user action. Make sure everyone in the meeting has agreed to be recorded.
- Remote transcription and summarization are separately authorized, and older recordings are never uploaded automatically.
- Audio is kept indefinitely and is not encrypted at rest. See [Local data](docs/LOCAL_DATA.md).

## Status & roadmap

This is an actively developed personal project, not a released product.

- [x] Recording, recovery, playback, floating widget, meeting detection
- [x] Durable local/remote transcription
- [x] Structured, evidence-linked meeting intelligence and minutes export
- [ ] **Workspace Q&A across meetings**: the assistant on the workspace page is currently a placeholder simulation
- [ ] Speaker diarization
- [ ] Retention policies and encryption at rest
- [ ] Signed installer

## License

[MIT](LICENSE)
