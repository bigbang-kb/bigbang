import { chipLabel, UNVERIFIED_REASONS, type ChipCitation } from "../chat/answer";

interface Props {
  citation: ChipCitation;
  onOpenPage: (path: string, section?: string) => void;
}

/** A citation in an answer: green when checked against what the agent read, grey otherwise. */
export function CitationChip({ citation, onOpenPage }: Props) {
  const label = chipLabel(citation);
  const base = "mx-0.5 inline-flex max-w-[16rem] items-center gap-1 truncate rounded-full border px-2 py-px align-baseline text-xs no-underline";

  if ("pending" in citation) {
    return (
      <span className={`${base} border-zinc-200 bg-zinc-50 text-zinc-400`} title="Checking…">
        {label}
      </span>
    );
  }
  if (!citation.verified) {
    const why = citation.reason ? UNVERIFIED_REASONS[citation.reason] : "Not verified.";
    return (
      <span className={`${base} border-dashed border-zinc-300 bg-white text-zinc-400 line-through decoration-zinc-300`} title={`Not verified. ${why}`}>
        {label}
      </span>
    );
  }
  if (citation.page) {
    const { path, section } = citation.page;
    return (
      <button
        type="button"
        onClick={() => onOpenPage(path, section ?? undefined)}
        className={`${base} cursor-pointer border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100`}
        title={`Verified: the agent read ${path}${section ? ` › ${section}` : ""}. Click to open it.`}
      >
        <span aria-hidden>✓</span>
        {label}
      </button>
    );
  }
  const source = citation.source;
  const read = `Verified: the agent read ${source ? `${source.id}: ${source.path}` : citation.raw} at the revision the knowledge base describes.`;
  // Only http(s) links from universe's own URL builder; opened without access to this page.
  if (source?.url && /^https?:\/\//.test(source.url)) {
    return (
      <a
        href={source.url}
        target="_blank"
        rel="noopener noreferrer"
        className={`${base} border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100`}
        title={`${read} Opens the code on its git host.`}
      >
        <span aria-hidden>✓</span>
        {label}
        <span aria-hidden className="text-emerald-600">↗</span>
      </a>
    );
  }
  return (
    <span className={`${base} border-emerald-200 bg-emerald-50 text-emerald-800`} title={read}>
      <span aria-hidden>✓</span>
      {label}
    </span>
  );
}
