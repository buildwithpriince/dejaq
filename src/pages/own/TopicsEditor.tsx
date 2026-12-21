// The topic list as one box of text: a topic per line. Typed, pasted, or made from a syllabus.

import { useState } from "react";
import { AI_READER } from "@shared/brand";
import { parseTopics, SYLLABUS_MAX, TOPICS_MAX, TOPICS_MIN, topicsAsText, type Topic } from "@shared/own";
import { UPLOAD_MIMES } from "@shared/upload";
import { cx } from "../../components/stamp/style";
import { plural } from "../../lib/format";
import { suggestTopics } from "../../lib/own";
import { UploadError } from "../../lib/uploads";
import field from "../you/Account.module.css";
import styles from "./Own.module.css";

/** What is wrong with a list, or "" when it can be saved. */
export const problemWith = (topics: readonly Topic[]) =>
  topics.length < TOPICS_MIN
    ? `at least ${TOPICS_MIN} topics, one per line.`
    : topics.length > TOPICS_MAX
      ? `that's ${topics.length} topics. ${TOPICS_MAX} is the most, so join some small ones.`
      : "";

export function TopicsEditor({ text, onText }: { text: string; onText: (text: string) => void }) {
  const [before, setBefore] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [problem, setProblem] = useState("");
  const topics = parseTopics(text);
  const units = new Set(topics.map((t) => t.unit)).size;
  const busy = state === "busy";

  const suggest = async (from: string | File) => {
    if (busy) return;
    if (typeof from === "string" && from.trim().length < 20) return setProblem("paste the syllabus into the box first.");
    setState("busy");
    setProblem("");
    try {
      const found = await suggestTopics(typeof from === "string" ? from.trim() : from);
      if (found.length === 0) throw new UploadError("we found no topics in that. type them yourself, one per line.");
      setBefore(text);
      onText(topicsAsText(found));
      setState("done");
    } catch (err) {
      setProblem(err instanceof UploadError ? err.message : "that didn't work. try again.");
      setState("idle");
    }
  };

  return (
    <div className={cx(field.field, styles.topics)}>
      <label className={field.label} htmlFor="topics">
        topics
      </label>
      <p className={field.hint} id="topics-how">
        One topic per line. A line that ends with a colon starts a unit, like “Unit 2: Trees:”. No list yet? Paste the syllabus and we sort it.
      </p>
      <textarea
        id="topics"
        aria-describedby="topics-how topics-count"
        value={text}
        maxLength={SYLLABUS_MAX}
        rows={12}
        spellCheck={false}
        readOnly={busy}
        onChange={(e) => {
          onText(e.target.value);
          setBefore(null);
          setState("idle");
        }}
      />
      <p className={field.hint} id="topics-count" role="status">
        {busy
          ? "reading it. this can take a minute."
          : state === "done"
            ? `${plural(topics.length, "topic")}, sorted by an AI. read them once and fix what's off.`
            : `${plural(topics.length, "topic")}${units > 1 ? ` in ${units} units` : ""}`}
      </p>
      <div className={styles.tools}>
        <button type="button" className={field.second} aria-disabled={busy} onClick={() => void suggest(text)}>
          sort my syllabus
        </button>
        <label className={cx(field.second, styles.file)}>
          <input
            type="file"
            accept={UPLOAD_MIMES.join(",")}
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void suggest(file);
            }}
          />
          use a PDF or photo
        </label>
        {before !== null && (
          <button
            type="button"
            className={field.second}
            onClick={() => {
              onText(before);
              setBefore(null);
              setState("idle");
            }}
          >
            undo
          </button>
        )}
      </div>
      <p role="alert" className={styles.problem}>
        {problem}
      </p>
      <p className={field.hint}>The sorting is done by an AI ({AI_READER}), so send only the syllabus. We don't keep the file.</p>
    </div>
  );
}
