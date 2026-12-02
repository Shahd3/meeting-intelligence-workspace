//! Deterministic, self-contained HTML Minutes from persisted intelligence.
//! No provider call, no frontend document payload, no external resources.
use super::{
    contract::{Notes, Point},
    db_error,
};
use rusqlite::{Connection, OptionalExtension};
use std::{fs::OpenOptions, io::Write, path::Path};

/// Escapes text for HTML element and attribute content.
fn esc(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            c => out.push(c),
        }
    }
    out
}
/// "2026-12-02" → "December 2, 2026"; anything else is shown as stored.
fn long_date(date: &str) -> String {
    const MONTHS: [&str; 12] = [
        "January",
        "February",
        "March",
        "April",
        "May",
        "June",
        "July",
        "August",
        "September",
        "October",
        "November",
        "December",
    ];
    let parts: Vec<&str> = date.trim().split('-').collect();
    if let [y, m, d] = parts.as_slice() {
        if let (Ok(y), Ok(m), Ok(d)) = (y.parse::<u32>(), m.parse::<usize>(), d.parse::<u32>()) {
            if (1..=12).contains(&m) && (1..=31).contains(&d) {
                return format!("{} {d}, {y}", MONTHS[m - 1]);
            }
        }
    }
    date.to_string()
}
fn list(items: &[Point], empty: &str) -> String {
    let items: Vec<_> = items.iter().filter(|p| !p.text.trim().is_empty()).collect();
    if items.is_empty() {
        return format!("<p class=\"empty\">{}</p>", esc(empty));
    }
    format!(
        "<ul>{}</ul>",
        items
            .iter()
            .map(|p| format!("<li dir=\"auto\">{}</li>", esc(&p.text)))
            .collect::<String>()
    )
}
fn section(title: &str, body: String) -> String {
    format!("<section><h2>{}</h2>{body}</section>", esc(title))
}

pub struct MinutesMeta<'a> {
    pub title: &'a str,
    pub date: &'a str,
    pub duration: &'a str,
    pub workspace: Option<&'a str>,
}

pub(super) fn render(
    meta: &MinutesMeta,
    n: &Notes,
    attendees: Option<Vec<String>>,
    done: &[bool],
) -> String {
    let names = attendees.unwrap_or_else(|| {
        n.attendees
            .iter()
            .map(|a| {
                a.role
                    .as_ref()
                    .map(|r| format!("{} ({r})", a.name))
                    .unwrap_or_else(|| a.name.clone())
            })
            .collect()
    });
    let mut facts = vec![
        format!(
            "<div><dt>Date</dt><dd>{}</dd></div>",
            esc(&long_date(meta.date))
        ),
        format!(
            "<div><dt>Duration</dt><dd>{}</dd></div>",
            esc(meta.duration)
        ),
    ];
    if let Some(workspace) = meta.workspace {
        facts.push(format!(
            "<div><dt>Workspace</dt><dd>{}</dd></div>",
            esc(workspace)
        ));
    }
    facts.push(format!(
        "<div><dt>Attendees</dt><dd>{}</dd></div>",
        if names.is_empty() {
            "<span class=\"muted\">Not established</span>".to_string()
        } else {
            names
                .iter()
                .map(|s| format!("<span class=\"chip\" dir=\"auto\">{}</span>", esc(s)))
                .collect::<String>()
        }
    ));

    let summary = if n.executive_summary.text.trim().is_empty() {
        "<p class=\"empty\">No substantive summary was identified.</p>".to_string()
    } else {
        format!(
            "<p class=\"lead\" dir=\"auto\">{}</p>",
            esc(&n.executive_summary.text)
        )
    };
    let topics: Vec<_> = n
        .topics
        .iter()
        .filter(|t| t.points.iter().any(|p| !p.text.trim().is_empty()))
        .collect();
    let discussion = if topics.is_empty() {
        "<p class=\"empty\">No discussion points documented.</p>".to_string()
    } else {
        topics
            .iter()
            .map(|t| {
                format!(
                    "<div class=\"topic\"><h3 dir=\"auto\">{}</h3>{}</div>",
                    esc(&t.heading),
                    list(&t.points, "")
                )
            })
            .collect()
    };
    let actions: Vec<_> = n
        .action_items
        .iter()
        .enumerate()
        .filter(|(_, a)| !a.description.text.trim().is_empty())
        .collect();
    let action_table = if actions.is_empty() {
        "<p class=\"empty\">No action items documented.</p>".to_string()
    } else {
        format!(
            "<table><thead><tr><th class=\"status\"></th><th>Action</th><th>Owner</th><th>Deadline</th></tr></thead><tbody>{}</tbody></table>",
            actions
                .iter()
                .map(|(i, a)| {
                    let is_done = done.get(*i).copied().unwrap_or(false);
                    format!(
                        "<tr class=\"{}\"><td class=\"status\"><span class=\"box\" aria-label=\"{}\">{}</span></td><td dir=\"auto\">{}</td><td dir=\"auto\">{}</td><td dir=\"auto\">{}</td></tr>",
                        if is_done { "done" } else { "" },
                        if is_done { "Done" } else { "To do" },
                        if is_done { "✓" } else { "" },
                        esc(&a.description.text),
                        a.owner.as_deref().map(esc).unwrap_or_else(|| "<span class=\"muted\">Unassigned</span>".into()),
                        a.deadline.as_deref().map(esc).unwrap_or_else(|| "<span class=\"muted\">Not stated</span>".into()),
                    )
                })
                .collect::<String>()
        )
    };

    let mut body = vec![
        section("Summary", summary),
        section("Discussion", discussion),
        section("Decisions", list(&n.decisions, "No decisions documented.")),
        section("Action items", action_table),
    ];
    if n.follow_ups.iter().any(|p| !p.text.trim().is_empty()) {
        body.push(section("Follow-ups", list(&n.follow_ups, "")));
    }
    if n.open_questions.iter().any(|p| !p.text.trim().is_empty()) {
        body.push(section("Open questions", list(&n.open_questions, "")));
    }

    format!(
        r#"<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} · Minutes of Meeting</title>
<style>
  :root {{ --ink:#23261f; --muted:#6f7368; --line:#e2e3d8; --paper:#fdfcf8; --accent:#5f6d50; --soft:#eef2e6; }}
  * {{ box-sizing:border-box; }}
  body {{ margin:0; background:#eceee4; color:var(--ink); font:15px/1.65 "Segoe UI", system-ui, -apple-system, Arial, sans-serif; }}
  main {{ max-width:860px; margin:40px auto; background:var(--paper); border:1px solid var(--line); border-radius:20px; padding:48px 56px; box-shadow:0 12px 40px #0000000d; }}
  header {{ border-bottom:2px solid var(--ink); padding-bottom:24px; margin-bottom:8px; }}
  .kicker {{ text-transform:uppercase; letter-spacing:.16em; font-size:11px; color:var(--accent); font-weight:600; }}
  h1 {{ font-size:34px; line-height:1.2; font-weight:600; letter-spacing:-.02em; margin:8px 0 20px; }}
  dl {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:14px 28px; margin:0; }}
  dl div:last-child {{ grid-column:1/-1; }}
  dt {{ font-size:11px; text-transform:uppercase; letter-spacing:.1em; color:var(--muted); }}
  dd {{ margin:2px 0 0; font-weight:500; }}
  .chip {{ display:inline-block; background:var(--soft); border-radius:999px; padding:2px 12px; margin:4px 6px 0 0; font-weight:500; }}
  section {{ padding:26px 0 6px; border-bottom:1px solid var(--line); }}
  section:last-of-type {{ border-bottom:0; }}
  h2 {{ font-size:13px; text-transform:uppercase; letter-spacing:.14em; color:var(--accent); margin:0 0 12px; }}
  h3 {{ font-size:16px; margin:16px 0 4px; }}
  .lead {{ font-size:16.5px; margin:0 0 14px; }}
  ul {{ margin:0 0 14px; padding-inline-start:22px; }}
  li {{ margin:6px 0; }}
  li::marker {{ color:var(--accent); }}
  .topic + .topic {{ margin-top:6px; }}
  table {{ width:100%; border-collapse:collapse; margin:4px 0 18px; font-size:14px; }}
  th {{ text-align:start; font-size:11px; text-transform:uppercase; letter-spacing:.08em; color:var(--muted); font-weight:600; border-bottom:1px solid var(--line); padding:8px 10px; }}
  td {{ padding:11px 10px; border-bottom:1px solid var(--line); vertical-align:top; }}
  th.status, td.status {{ width:34px; }}
  .box {{ display:inline-grid; place-items:center; width:18px; height:18px; border:1.5px solid #b9bdae; border-radius:5px; font-size:12px; color:#fff; }}
  tr.done .box {{ background:var(--accent); border-color:var(--accent); }}
  tr.done td:nth-child(2) {{ text-decoration:line-through; color:var(--muted); }}
  .muted, .empty {{ color:var(--muted); }}
  .empty {{ font-style:italic; margin:0 0 14px; }}
  footer {{ margin-top:28px; padding-top:16px; border-top:1px solid var(--line); font-size:12px; color:var(--muted); }}
  @media print {{
    body {{ background:#fff; }}
    main {{ margin:0; max-width:none; border:0; border-radius:0; box-shadow:none; padding:0; }}
    section, tr {{ break-inside:avoid; }}
  }}
  @media (max-width:640px) {{ main {{ margin:0; border-radius:0; padding:28px 20px; }} h1 {{ font-size:26px; }} }}
</style>
</head>
<body>
<main>
<header>
  <div class="kicker">Minutes of Meeting</div>
  <h1 dir="auto">{title}</h1>
  <dl>{facts}</dl>
</header>
{body}
<footer>AI-generated draft from the meeting transcript. Every point was checked against a quote from the recording; review before sharing.</footer>
</main>
</body>
</html>
"#,
        title = esc(meta.title),
        facts = facts.join(""),
        body = body.join("\n"),
    )
}
pub(super) fn save(
    directory: &Path,
    title: &str,
    date: &str,
    contents: &str,
) -> Result<String, String> {
    let slug: String = title
        .chars()
        .take(60)
        .map(|c| {
            if c.is_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '-'
            }
        })
        .collect();
    let date: String = date
        .chars()
        .take(20)
        .filter(|c| c.is_ascii_digit() || *c == '-')
        .collect();
    let base = format!(
        "meeting-{}-{}-minutes",
        if slug.trim_matches('-').is_empty() {
            "notes"
        } else {
            slug.trim_matches('-')
        },
        if date.is_empty() { "undated" } else { &date }
    );
    for i in 0..10000 {
        let name = if i == 0 {
            format!("{base}.html")
        } else {
            format!("{base}-{}.html", i + 1)
        };
        let path = directory.join(&name);
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                if file
                    .write_all(contents.as_bytes())
                    .and_then(|_| file.sync_all())
                    .is_err()
                {
                    drop(file);
                    let _ = std::fs::remove_file(&path);
                    return Err("Unable to save Minutes to Downloads.".into());
                }
                return Ok(name);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(_) => {
                return Err("Unable to access Downloads. No existing file was overwritten.".into())
            }
        }
    }
    Err("Too many duplicate Minutes filenames in Downloads.".into())
}
pub fn meeting(db: &mut Connection, id: i64, directory: &Path) -> Result<String, String> {
    let tx = db.transaction().map_err(db_error)?;
    let latest:Option<(String,bool)>=tx.query_row("SELECT j.state,EXISTS(SELECT 1 FROM meeting_intelligence r JOIN meeting_intelligence_selection s ON s.result_id=r.id WHERE r.id=j.id AND s.meeting_id=j.meeting_id) FROM intelligence_jobs j WHERE j.meeting_id=?1 ORDER BY j.rowid DESC LIMIT 1",[id],|r|Ok((r.get(0)?,r.get(1)?))).optional().map_err(db_error)?;
    let pending:bool=tx.query_row("SELECT EXISTS(SELECT 1 FROM processing_jobs WHERE meeting_id=?1 AND state!='completed') OR EXISTS(SELECT 1 FROM intelligence_jobs WHERE meeting_id=?1 AND state IN ('queued','processing','retryable'))",[id],|r|r.get(0)).map_err(db_error)?;
    if pending || !matches!(latest,Some((ref state,true)) if state=="completed") {
        return Err("Meeting notes are not ready. Wait for processing to complete.".into());
    }
    let (title, date, duration, workspace, result_id, json): (
        String,
        String,
        String,
        Option<String>,
        String,
        String,
    ) = tx
        .query_row(
            "SELECT m.title,m.date,m.duration,w.name,i.id,i.result FROM meetings m \
             JOIN meeting_intelligence_selection s ON s.meeting_id=m.id \
             JOIN meeting_intelligence i ON i.id=s.result_id \
             LEFT JOIN workspaces w ON w.id=m.workspace_id WHERE m.id=?1",
            [id],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                ))
            },
        )
        .map_err(db_error)?;
    let notes: Notes =
        serde_json::from_str(&json).map_err(|_| "Saved meeting intelligence is invalid.")?;
    let names: Option<String> = tx
        .query_row(
            "SELECT names FROM intelligence_attendee_overrides WHERE meeting_id=?1",
            [id],
            |r| r.get(0),
        )
        .optional()
        .map_err(db_error)?;
    let names = names
        .map(|n| {
            serde_json::from_str::<Vec<String>>(&n).map_err(|_| "Saved attendees are invalid.")
        })
        .transpose()?;
    let mut done = vec![false; notes.action_items.len()];
    {
        let mut q = tx
            .prepare("SELECT ordinal,done FROM intelligence_actions WHERE result_id=?1")
            .map_err(db_error)?;
        let rows = q
            .query_map([&result_id], |r| {
                Ok((r.get::<_, i64>(0)?, r.get::<_, bool>(1)?))
            })
            .map_err(db_error)?;
        for row in rows {
            let (ordinal, is_done) = row.map_err(db_error)?;
            if let Some(slot) = usize::try_from(ordinal).ok().and_then(|i| done.get_mut(i)) {
                *slot = is_done;
            }
        }
    }
    let meta = MinutesMeta {
        title: &title,
        date: &date,
        duration: &duration,
        workspace: workspace.as_deref(),
    };
    let content = render(&meta, &notes, names, &done);
    tx.commit().map_err(db_error)?;
    save(directory, &title, &date, &content)
}

#[cfg(test)]
mod html_tests {
    use super::*;
    use crate::intelligence::contract::{Action, Evidence, Topic};
    fn p(text: &str) -> Point {
        Point {
            text: text.into(),
            evidence: vec![Evidence {
                segment_id: "t:0".into(),
                quote: "x".into(),
            }],
        }
    }
    #[test]
    fn minutes_html_escapes_content_and_marks_done_actions() {
        let notes = Notes {
            schema_version: 1,
            suggested_title: p(""),
            executive_summary: p("We <b>agreed</b> & moved on."),
            topics: vec![Topic {
                heading: "Launch".into(),
                points: vec![p("Ship it")],
            }],
            decisions: vec![p("Use plan B")],
            action_items: vec![
                Action {
                    description: p("Send the deck"),
                    owner: Some("Sara".into()),
                    owner_evidence: vec![],
                    deadline: None,
                    deadline_evidence: vec![],
                },
                Action {
                    description: p("Book room"),
                    owner: None,
                    owner_evidence: vec![],
                    deadline: Some("Friday".into()),
                    deadline_evidence: vec![],
                },
            ],
            follow_ups: vec![],
            open_questions: vec![],
            attendees: vec![],
        };
        let meta = MinutesMeta {
            title: "Q4 <script>",
            date: "2026-12-02",
            duration: "00:22",
            workspace: Some("gather"),
        };
        let html = render(&meta, &notes, Some(vec!["Sara".into()]), &[true, false]);
        assert!(html.starts_with("<!doctype html>"));
        assert!(html.contains("Q4 &lt;script&gt;") && !html.contains("<script>"));
        assert!(html.contains("We &lt;b&gt;agreed&lt;/b&gt; &amp; moved on."));
        assert!(html.contains("December 2, 2026"));
        assert!(html.contains("<tr class=\"done\">") && html.contains("Send the deck"));
        assert!(html.contains("Friday") && html.contains("Unassigned"));
        assert!(!html.contains("Follow-ups"));
    }
}
