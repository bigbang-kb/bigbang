import type { FreshnessDto } from "../../../src/shared/api";

/** "Knowledge built 13 Dec 2026 from storefront@1a2b3c4, catalog-api@…" */
export function Freshness({ freshness }: { freshness: FreshnessDto }) {
  const built = formatDate(freshness.generated);
  const sources = freshness.sources.filter((s) => s.revision);
  const shown = sources.slice(0, 3);
  const more = sources.length - shown.length;

  return (
    <p className="text-xs text-zinc-500" title={sources.map((s) => `${s.id}@${s.revision}`).join("\n")}>
      Knowledge built {built}
      {shown.length > 0 && (
        <>
          {" from "}
          {shown.map((s, i) => (
            <span key={s.id}>
              {i > 0 && ", "}
              <span className="font-mono">
                {s.id}@{shortRevision(s.revision!)}
              </span>
            </span>
          ))}
          {more > 0 && ` and ${more} more`}
        </>
      )}
      {freshness.hubDirty && " · published with uncommitted changes"}
    </p>
  );
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** Git hashes are shortened; other revisions (dates, versions) are kept. */
function shortRevision(revision: string): string {
  return /^[0-9a-f]{12,}$/i.test(revision) ? revision.slice(0, 7) : revision;
}
