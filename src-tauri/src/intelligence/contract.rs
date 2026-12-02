use crate::processing::{provider::Failure, Segment};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Evidence {
    pub segment_id: String,
    pub quote: String,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Point {
    pub text: String,
    pub evidence: Vec<Evidence>,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Topic {
    pub heading: String,
    pub points: Vec<Point>,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Action {
    pub description: Point,
    pub owner: Option<String>,
    pub owner_evidence: Vec<Evidence>,
    pub deadline: Option<String>,
    pub deadline_evidence: Vec<Evidence>,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Attendee {
    pub name: String,
    pub role: Option<String>,
    pub evidence: Vec<Evidence>,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Notes {
    pub schema_version: u32,
    pub suggested_title: Point,
    pub executive_summary: Point,
    pub topics: Vec<Topic>,
    pub decisions: Vec<Point>,
    pub action_items: Vec<Action>,
    pub follow_ups: Vec<Point>,
    pub open_questions: Vec<Point>,
    pub attendees: Vec<Attendee>,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct EvidenceSegment {
    pub id: String,
    #[serde(flatten)]
    pub segment: Segment,
}
pub fn evidence_segments(id: &str, segments: Vec<Segment>) -> Vec<EvidenceSegment> {
    segments
        .into_iter()
        .enumerate()
        .map(|(i, segment)| EvidenceSegment {
            id: format!("{id}:{i}"),
            segment,
        })
        .collect()
}
fn invalid() -> Failure {
    Failure::input("AI output failed structured evidence validation. Transcript and previous results were retained.")
}
/// Comparison form for quotes and transcript text: case, whitespace and
/// typographic quote/dash differences are not meaningful for evidence.
fn normalize(text: &str) -> String {
    let mapped: String = text
        .chars()
        .map(|c| match c {
            '\u{2018}' | '\u{2019}' | '\u{201B}' | '`' => '\'',
            '\u{201C}' | '\u{201D}' | '\u{201F}' => '"',
            '\u{2013}' | '\u{2014}' => '-',
            '\u{2026}' => '.',
            c => c,
        })
        .flat_map(char::to_lowercase)
        .collect();
    mapped.split_whitespace().collect::<Vec<_>>().join(" ")
}
fn normalize_quote(quote: &str) -> String {
    normalize(quote)
        .trim_matches(|c: char| c.is_ascii_punctuation() || c.is_whitespace())
        .to_string()
}
/// Verifies quotes against the transcript. A quote must appear verbatim (after
/// normalization) in its cited segment, optionally continuing into an adjacent
/// segment, because speech recognizers split sentences at arbitrary points.
pub struct Matcher {
    index: HashMap<String, usize>,
    texts: Vec<String>,
}
impl Matcher {
    pub fn new(source: &[EvidenceSegment]) -> Self {
        Matcher {
            index: source
                .iter()
                .enumerate()
                .map(|(i, s)| (s.id.clone(), i))
                .collect(),
            texts: source.iter().map(|s| normalize(&s.segment.text)).collect(),
        }
    }
    pub fn supports(&self, e: &Evidence) -> bool {
        let Some(&i) = self.index.get(e.segment_id.as_str()) else {
            return false;
        };
        let quote = normalize_quote(&e.quote);
        if quote.is_empty() || e.quote.len() > 2000 {
            return false;
        }
        let window = self.texts[i.saturating_sub(1)..=(i + 1).min(self.texts.len() - 1)].join(" ");
        window.contains(&quote)
    }
}
fn substantive(notes: &Notes) -> bool {
    !notes.executive_summary.text.trim().is_empty()
        || notes.topics.iter().any(|t| !t.points.is_empty())
        || !notes.decisions.is_empty()
        || !notes.action_items.is_empty()
}
fn quoted_in(value: &str, evidence: &[Evidence]) -> bool {
    let value = normalize_quote(value);
    !value.is_empty()
        && evidence
            .iter()
            .any(|e| normalize(&e.quote).contains(&value))
}
/// Removes citations that cannot be verified and any claim left without
/// evidence, instead of rejecting a whole result for one imprecise quote.
/// Owners, deadlines, attendees and roles survive only when a verified quote
/// contains them.
/// A genuinely empty result ("nothing substantive was said") is kept; the call
/// fails only when the model made claims and none of them survived.
pub fn sanitize(mut notes: Notes, source: &[EvidenceSegment]) -> Result<Notes, Failure> {
    let claimed = substantive(&notes);
    let matcher = Matcher::new(source);
    let keep = |items: &mut Vec<Evidence>| items.retain(|e| matcher.supports(e));
    let verified = |p: &mut Point| -> bool {
        keep(&mut p.evidence);
        p.text.trim().is_empty() || !p.evidence.is_empty()
    };
    let blank = Point {
        text: String::new(),
        evidence: vec![],
    };
    if !verified(&mut notes.suggested_title) || notes.suggested_title.text.chars().count() > 90 {
        notes.suggested_title = blank.clone();
    }
    if !verified(&mut notes.executive_summary) {
        notes.executive_summary = blank;
    }
    for topic in &mut notes.topics {
        topic.points.retain_mut(|p| verified(p));
    }
    notes
        .topics
        .retain(|t| !t.heading.trim().is_empty() && !t.points.is_empty());
    for list in [
        &mut notes.decisions,
        &mut notes.follow_ups,
        &mut notes.open_questions,
    ] {
        list.retain_mut(|p| !p.text.trim().is_empty() && verified(p));
    }
    notes.action_items.retain_mut(|a| {
        if a.description.text.trim().is_empty() || !verified(&mut a.description) {
            return false;
        }
        for (value, evidence) in [
            (&mut a.owner, &mut a.owner_evidence),
            (&mut a.deadline, &mut a.deadline_evidence),
        ] {
            keep(evidence);
            if !value.as_deref().is_some_and(|v| quoted_in(v, evidence)) {
                *value = None;
                evidence.clear();
            }
        }
        true
    });
    notes.attendees.retain_mut(|a| {
        keep(&mut a.evidence);
        if a.role
            .as_deref()
            .is_some_and(|r| !quoted_in(r, &a.evidence))
        {
            a.role = None;
        }
        quoted_in(&a.name, &a.evidence)
    });
    if claimed && !substantive(&notes) {
        return Err(Failure::input("The AI response could not be matched to the transcript, so no notes were saved. Regenerate to try again; the transcript is unchanged."));
    }
    Ok(notes)
}
pub fn validate(notes: &Notes, source: &[EvidenceSegment]) -> Result<(), Failure> {
    if notes.schema_version != 1
        || notes.topics.len() > 100
        || notes.action_items.len() > 200
        || notes.attendees.len() > 100
    {
        return Err(invalid());
    }
    let matcher = Matcher::new(source);
    let evidence = |items: &[Evidence]| -> Result<(), Failure> {
        if items.len() > 100 {
            return Err(invalid());
        }
        for e in items {
            if e.quote.trim().is_empty() || !matcher.supports(e) {
                return Err(invalid());
            }
        }
        Ok(())
    };
    let point = |p: &Point| -> Result<(), Failure> {
        if p.text.len() > 8000 || (!p.text.trim().is_empty() && p.evidence.is_empty()) {
            return Err(invalid());
        }
        evidence(&p.evidence)
    };
    point(&notes.suggested_title)?;
    if notes.suggested_title.text.chars().count() > 90 {
        return Err(invalid());
    }
    point(&notes.executive_summary)?;
    for t in &notes.topics {
        if t.heading.trim().is_empty() || t.heading.len() > 300 || t.points.len() > 200 {
            return Err(invalid());
        }
        for p in &t.points {
            point(p)?
        }
    }
    for p in notes
        .decisions
        .iter()
        .chain(&notes.follow_ups)
        .chain(&notes.open_questions)
    {
        point(p)?
    }
    for a in &notes.action_items {
        point(&a.description)?;
        evidence(&a.owner_evidence)?;
        evidence(&a.deadline_evidence)?;
        for (value, ev) in [
            (&a.owner, &a.owner_evidence),
            (&a.deadline, &a.deadline_evidence),
        ] {
            if let Some(v) = value {
                if v.trim().is_empty() || v.len() > 300 || ev.is_empty() || !quoted_in(v, ev) {
                    return Err(invalid());
                }
            } else if !ev.is_empty() {
                return Err(invalid());
            }
        }
    }
    for a in &notes.attendees {
        if a.name.trim().is_empty()
            || a.name.len() > 150
            || a.evidence.is_empty()
            || !quoted_in(&a.name, &a.evidence)
        {
            return Err(invalid());
        }
        evidence(&a.evidence)?;
        if let Some(role) = &a.role {
            if role.is_empty() || !quoted_in(role, &a.evidence) {
                return Err(invalid());
            }
        }
    }
    Ok(())
}
pub fn schema() -> serde_json::Value {
    use serde_json::json;
    let ev = json!({"type":"array","items":{"type":"object","additionalProperties":false,"required":["segment_id","quote"],"properties":{"segment_id":{"type":"string"},"quote":{"type":"string"}}}});
    let point = json!({"type":"object","additionalProperties":false,"required":["text","evidence"],"properties":{"text":{"type":"string"},"evidence":ev}});
    let points = json!({"type":"array","items":point});
    json!({"type":"object","additionalProperties":false,"required":["schema_version","suggested_title","executive_summary","topics","decisions","action_items","follow_ups","open_questions","attendees"],"properties":{
    "schema_version":{"type":"integer","enum":[1]},"suggested_title":point,"executive_summary":point,
    "topics":{"type":"array","items":{"type":"object","additionalProperties":false,"required":["heading","points"],"properties":{"heading":{"type":"string"},"points":points}}},
    "decisions":points,"follow_ups":points,"open_questions":points,
    "action_items":{"type":"array","items":{"type":"object","additionalProperties":false,"required":["description","owner","owner_evidence","deadline","deadline_evidence"],"properties":{"description":point,"owner":{"type":["string","null"]},"owner_evidence":ev,"deadline":{"type":["string","null"]},"deadline_evidence":ev}}},
    "attendees":{"type":"array","items":{"type":"object","additionalProperties":false,"required":["name","role","evidence"],"properties":{"name":{"type":"string"},"role":{"type":["string","null"]},"evidence":ev}}}
    }})
}
#[cfg(test)]
mod evidence_tests {
    use super::*;
    fn source(texts: &[&str]) -> Vec<EvidenceSegment> {
        texts
            .iter()
            .enumerate()
            .map(|(i, t)| EvidenceSegment {
                id: format!("t:{i}"),
                segment: Segment {
                    text: (*t).into(),
                    start_ms: None,
                    end_ms: None,
                    sources: vec![],
                },
            })
            .collect()
    }
    fn ev(id: &str, quote: &str) -> Evidence {
        Evidence {
            segment_id: id.into(),
            quote: quote.into(),
        }
    }
    fn point(text: &str, evidence: Vec<Evidence>) -> Point {
        Point {
            text: text.into(),
            evidence,
        }
    }
    fn notes(summary: Point) -> Notes {
        Notes {
            schema_version: 1,
            suggested_title: point("", vec![]),
            executive_summary: summary,
            topics: vec![],
            decisions: vec![],
            action_items: vec![],
            follow_ups: vec![],
            open_questions: vec![],
            attendees: vec![],
        }
    }
    const SPLIT: [&str; 2] = [
        "Hello, this is Shahad. I'm testing if the microphone is",
        "actually working and the notes are “being taken”. That's it.",
    ];

    #[test]
    fn quotes_may_cross_a_segment_boundary_and_ignore_typography() {
        let src = source(&SPLIT);
        let m = Matcher::new(&src);
        assert!(m.supports(&ev("t:0", "the microphone is actually working")));
        assert!(m.supports(&ev("t:1", "Notes are \"being taken\"")));
        assert!(m.supports(&ev("t:0", "  HELLO, this   is Shahad...")));
        assert!(!m.supports(&ev("t:0", "the camera is working")));
        assert!(!m.supports(&ev("t:9", "Hello")));
        let n = notes(point(
            "Shahad tested the microphone.",
            vec![ev("t:0", "the microphone is actually working")],
        ));
        validate(&sanitize(n, &src).unwrap(), &src).unwrap();
    }

    #[test]
    fn sanitize_drops_unsupported_claims_but_keeps_verified_ones() {
        let src = source(&SPLIT);
        let mut n = notes(point(
            "Shahad tested the note taker.",
            vec![ev("t:0", "Not in the source"), ev("t:0", "this is Shahad")],
        ));
        n.decisions
            .push(point("Invented decision", vec![ev("t:1", "we will ship")]));
        n.action_items.push(Action {
            description: point("Check the notes", vec![ev("t:1", "the notes are")]),
            owner: Some("Invented owner".into()),
            owner_evidence: vec![ev("t:1", "the notes are")],
            deadline: None,
            deadline_evidence: vec![],
        });
        n.attendees.push(Attendee {
            name: "Shahad".into(),
            role: Some("Engineer".into()),
            evidence: vec![ev("t:0", "this is Shahad")],
        });
        n.attendees.push(Attendee {
            name: "Someone else".into(),
            role: None,
            evidence: vec![ev("t:0", "this is Shahad")],
        });
        let clean = sanitize(n, &src).unwrap();
        validate(&clean, &src).unwrap();
        assert_eq!(clean.executive_summary.evidence.len(), 1);
        assert!(clean.decisions.is_empty());
        assert_eq!(clean.action_items.len(), 1);
        assert!(
            clean.action_items[0].owner.is_none()
                && clean.action_items[0].owner_evidence.is_empty()
        );
        assert_eq!(clean.attendees.len(), 1);
        assert!(clean.attendees[0].role.is_none());
    }

    #[test]
    fn sanitize_fails_when_nothing_verifiable_remains() {
        let src = source(&SPLIT);
        let n = notes(point("Invented", vec![ev("t:0", "never said")]));
        assert!(sanitize(n, &src).is_err());
    }
}
