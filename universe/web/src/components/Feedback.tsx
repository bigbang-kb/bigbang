import { useState } from "react";
import type { FeedbackDto } from "../../../src/shared/api";

interface Props {
  current: FeedbackDto | undefined;
  /** 0 takes the rating back. */
  onRate: (rating: 1 | -1 | 0, comment?: string) => Promise<void>;
}

/** Thumbs up or down on an answer, with an optional note on what was wrong. */
export function Feedback({ current, onRate }: Props) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState(false);

  const rate = (rating: 1 | -1 | 0, comment?: string) => {
    setFailed(false);
    onRate(rating, comment).catch(() => setFailed(true));
  };
  const click = (rating: 1 | -1) => {
    if (current?.rating === rating) {
      setAsking(false);
      rate(0);
      return;
    }
    rate(rating);
    setAsking(rating === -1);
  };

  const button = (rating: 1 | -1, label: string, icon: string) => (
    <button
      type="button"
      onClick={() => click(rating)}
      aria-label={label}
      aria-pressed={current?.rating === rating}
      title={current?.rating === rating ? "Take back" : label}
      className={`rounded px-1.5 py-0.5 hover:bg-zinc-100 ${current?.rating === rating ? "text-indigo-700" : "text-zinc-400"}`}
    >
      {icon}
    </button>
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1 text-sm">
        {button(1, "Good answer", "👍")}
        {button(-1, "Bad answer", "👎")}
        {current?.rating === -1 && current.comment && !asking && <span className="text-xs text-zinc-400">Thanks, noted.</span>}
        {failed && <span className="text-xs text-red-700">Couldn't save that. Try again.</span>}
      </div>
      {asking && (
        <form
          className="flex max-w-xl gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (note.trim()) rate(-1, note.trim());
            setAsking(false);
          }}
        >
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={2000}
            placeholder="What was wrong? (optional)"
            aria-label="What was wrong with the answer"
            className="min-w-0 flex-1 rounded-md border border-zinc-300 px-2 py-1 text-sm focus:border-indigo-500 focus:outline-none"
            autoFocus
          />
          <button type="submit" className="rounded-md bg-zinc-800 px-3 py-1 text-sm text-white hover:bg-zinc-700">
            {note.trim() ? "Send" : "Skip"}
          </button>
        </form>
      )}
    </div>
  );
}
