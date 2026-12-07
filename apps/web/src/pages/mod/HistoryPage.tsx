import { useState } from "react";
import { RequireRole } from "../../auth";
import { HistoryList } from "../../mod/HistoryList";

const TYPES = ["all", "star", "record", "player", "hack", "submission", "claim", "user"] as const;
const LABEL: Record<(typeof TYPES)[number], string> = {
  all: "everything",
  star: "stars",
  record: "clears",
  player: "players",
  hack: "hacks",
  submission: "submissions",
  claim: "claims",
  user: "accounts",
};

export function HistoryPage() {
  return (
    <RequireRole role="mod">
      <History />
    </RequireRole>
  );
}

function History() {
  const [type, setType] = useState<(typeof TYPES)[number]>("all");
  return (
    <>
      <h1>History</h1>
      <p className="muted">Every change, newest first. Simple edits can be reverted; a revert is refused if the thing was changed again since.</p>
      <div className="tabs">
        {TYPES.map((t) => (
          <button key={t} className={`tab${t === type ? " active" : ""}`} onClick={() => setType(t)}>
            {LABEL[t]}
          </button>
        ))}
      </div>
      <HistoryList key={type} filter={type === "all" ? {} : { entityType: type }} showEntity />
    </>
  );
}
