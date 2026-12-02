-- Workspace assistant conversation history, scoped to one workspace.
CREATE TABLE workspace_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('user','assistant')),
  text TEXT NOT NULL CHECK(length(text) BETWEEN 1 AND 20000),
  meeting_ids TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(meeting_ids)),
  created_at INTEGER NOT NULL
);
CREATE INDEX workspace_messages_by_workspace ON workspace_messages(workspace_id, id);
PRAGMA user_version=10;
