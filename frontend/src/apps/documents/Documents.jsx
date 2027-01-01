import { useState } from "react";
import { FileText, ChevronRight, Search } from "lucide-react";
import { shortDate } from "../../api.js";
import { AppHeader } from "../../ui/AppHeader.jsx";
import { Empty } from "../../ui/Empty.jsx";

// The executive archive: every report, with who wrote it, searchable by title, author or type.
export function Documents({ state, onBack, onOpen }) {
  const [q, setQ] = useState(""),
    [kind, setKind] = useState("all");
  const authors = new Map(state.contacts.map((c) => [c.id, c.name]));
  const kinds = [
    ...new Set(state.documents.map((d) => d.kind).filter(Boolean)),
  ].sort();
  const term = q.trim().toLowerCase();
  const shown = state.documents.filter(
    (d) =>
      (kind === "all" || d.kind === kind) &&
      (!term ||
        [d.title, d.kind, authors.get(d.contact_id)].some((v) =>
          String(v || "")
            .toLowerCase()
            .includes(term),
        )),
  );
  return (
    <>
      <AppHeader title="Documents" back={onBack} />
      <div className="document-banner">
        <FileText size={30} />
        <div>
          <strong>Executive archive</strong>
          <p>
            {state.documents.length}{" "}
            {state.documents.length === 1 ? "document" : "documents"} · Private
            to your office
          </p>
        </div>
      </div>
      <div className="searchbox">
        <Search size={20} />
        <input
          placeholder="Search by title, author or type"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {kinds.length > 1 && (
        <div className="content-section">
          <label>
            Type{" "}
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="all">All types</option>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <div className="content-section">
        <h3>
          {term || kind !== "all" ? "Matching documents" : "Recent documents"}
        </h3>
        {shown.map((d) => (
          <button className="document-row" key={d.id} onClick={() => onOpen(d)}>
            <span>
              <FileText size={22} />
            </span>
            <div>
              <b>{d.title}</b>
              <small>
                {[authors.get(d.contact_id), d.kind, shortDate(d.created_at)]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </div>
            <ChevronRight size={18} />
          </button>
        ))}
        {!shown.length && (
          <Empty title="No matching documents" icon={FileText} />
        )}
      </div>
    </>
  );
}
