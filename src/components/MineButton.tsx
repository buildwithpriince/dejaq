// Puts one of our ready-made subjects on the student's own list, or takes it off again.

import { useState } from "react";
import { setMine } from "../lib/subjects";

export function MineButton({ code, name, mine, className }: { code: string; name: string; mine: boolean; className?: string }) {
  const [state, setState] = useState<"" | "busy" | "failed">("");
  const tap = async () => {
    if (state === "busy") return;
    setState("busy");
    try {
      await setMine(code, !mine);
      setState("");
    } catch {
      setState("failed");
    }
  };
  return (
    <button type="button" className={className} data-on={mine ? "" : undefined} aria-disabled={state === "busy"} onClick={() => void tap()}>
      {state === "failed" ? "try again" : mine ? "take off list" : "add to mine"}
      <span className="dq-sr">: {name}</span>
    </button>
  );
}
