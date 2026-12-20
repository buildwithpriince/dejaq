// "flag this": tells the admin that a question is wrong or an alias isn't okay.

import { useRef, useState, type FormEvent } from "react";
import { ALIAS_REASONS, QUESTION_REASONS, REPORT_NOTE_MAX, type ReportReason } from "@shared/squad";
import type { ReportRequest } from "@shared/types";
import { postMine } from "../../lib/session";
import styles from "./Report.module.css";

const LABEL: Record<ReportReason, string> = {
  "wrong-text": "the question text is wrong",
  "wrong-topic": "it's under the wrong topic",
  "wrong-points": "the key points are wrong",
  "not-in-syllabus": "it's not in the syllabus",
  offensive: "it's offensive",
  "real-person": "it names a real person",
  other: "something else",
};

type Props = { type: ReportRequest["targetType"]; id: string; className?: string | undefined; label?: string };

export function Report({ type, id, className, label }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent" | "failed">("idle");
  const what = type === "question" ? "flag this question" : "report this alias";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!reason || state === "busy") return;
    setState("busy");
    try {
      const body: ReportRequest = { targetType: type, targetId: id, reason, ...(note.trim() ? { note: note.trim() } : {}) };
      await postMine<void>("/api/reports", body);
      setState("sent");
    } catch {
      setState("failed");
    }
  };

  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={label}
        onClick={() => {
          setReason(null);
          setNote("");
          setState("idle");
          dialog.current?.showModal();
        }}
      >
        {type === "question" ? "flag this" : "report"}
      </button>
      <dialog ref={dialog} className={styles.sheet} aria-label={what}>
        {state === "sent" ? (
          <p className={styles.done}>got it. a human looks at every one.</p>
        ) : (
          <form id={`report-${id}`} onSubmit={(e) => void submit(e)}>
            <fieldset>
              <legend>{type === "question" ? "what's off?" : "what's wrong with it?"}</legend>
              {(type === "question" ? QUESTION_REASONS : ALIAS_REASONS).map((r) => (
                <label key={r}>
                  <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} />
                  {LABEL[r]}
                </label>
              ))}
            </fieldset>
            <label className={styles.note}>
              anything to add? (optional)
              <textarea value={note} maxLength={REPORT_NOTE_MAX} rows={2} onChange={(e) => setNote(e.target.value)} />
            </label>
            {state === "failed" && <p role="alert">that didn't send. try again.</p>}
          </form>
        )}
        <div className={styles.buttons}>
          {state !== "sent" && (
            <button type="submit" form={`report-${id}`} aria-disabled={!reason || state === "busy"}>
              send it
            </button>
          )}
          <button type="button" onClick={() => dialog.current?.close()}>
            {state === "sent" ? "back to it" : "never mind"}
          </button>
        </div>
      </dialog>
    </>
  );
}
