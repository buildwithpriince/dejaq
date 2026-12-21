// /admin: the review queue for contributed papers, and the owner's numbers. Not linked from anywhere. The
// token stays in this component's memory: never in storage, never in a URL.

import { useState, type FormEvent } from "react";
import type { AdminCollegesResponse, College } from "@shared/account";
import { CATALOG } from "@shared/catalog";
import { SESSION_NAMES, type AdminPapersResponse } from "@shared/own";
import { istDay } from "@shared/time";
import type { NumbersResponse, TrendResponse } from "@shared/numbers";
import type { AdminQueueResponse } from "@shared/types";
import { cx } from "../../components/stamp/style";
import { dontCountMe } from "../../lib/count";
import { plural } from "../../lib/format";
import { PageTop } from "../you/PageTop";
import you from "../you/You.module.css";
import styles from "./Admin.module.css";
import { Numbers } from "./Numbers";

const nameOf = (code: string) => CATALOG.find((c) => c.code === code)?.name ?? "another subject";

const megabytes = (bytes: number) => Math.ceil(bytes / 1024 / 1024);

async function call(token: string, path: string, body?: unknown): Promise<Response> {
  const res = await fetch(`/api/admin/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "x-admin-token": token, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    credentials: "same-origin",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!res.ok) {
    throw new Error(res.status === 401 ? "wrong token." : res.status === 429 ? "too many tries. wait 15 minutes." : "that didn't work. try again.");
  }
  return res;
}

export default function Admin() {
  const [token, setToken] = useState("");
  const [queue, setQueue] = useState<AdminQueueResponse | null>(null);
  const [colleges, setColleges] = useState<AdminCollegesResponse["colleges"] | null>(null);
  const [papers, setPapers] = useState<AdminPapersResponse | null>(null);
  const [looking, setLooking] = useState<{ id: string; urls: string[] } | null>(null);
  const [tab, setTab] = useState<"desk" | "numbers">("desk");
  const [said, setSaid] = useState("");

  const run = async (work: () => Promise<string>) => {
    setSaid("…");
    try {
      setSaid(await work());
    } catch (err) {
      setSaid(err instanceof TypeError ? "no connection." : err instanceof Error ? err.message : "that didn't work.");
    }
  };
  const load = async () => {
    setQueue((await (await call(token, "queue")).json()) as AdminQueueResponse);
    dontCountMe(); // the token was right, so this is the owner
    // On its own, so the queue still opens when Supabase is down.
    const res = await call(token, "colleges").catch(() => null);
    const list = res && ((await res.json()) as AdminCollegesResponse);
    setColleges(list ? list.colleges : null);
    const shared = await call(token, "papers").catch(() => null);
    setPapers(shared && ((await shared.json()) as AdminPapersResponse));
    look(null);
    return "";
  };
  const save = async (path: string, name: string) => {
    const url = URL.createObjectURL(await (await call(token, path)).blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return "downloaded.";
  };
  const settle = async (id: string, decision: "dismiss" | "reset-alias") => {
    await call(token, `reports/${id}`, { decision });
    await load();
    return decision === "dismiss" ? "closed." : "alias gone. they'll be asked for a new one.";
  };
  const settleCollege = async (c: College, sameAs: string | null) => {
    await call(token, `colleges/${c.id}`, { sameAs });
    await load();
    return sameAs ? "moved. the copy is gone." : "on the list.";
  };
  const look = (next: typeof looking) => {
    looking?.urls.forEach((u) => URL.revokeObjectURL(u));
    setLooking(next);
  };
  const lookAt = async (id: string, pages: number) => {
    const urls: string[] = [];
    for (let n = 1; n <= pages; n++) urls.push(URL.createObjectURL(await (await call(token, `papers/${id}/pages/${n}`)).blob()));
    look({ id, urls });
    return "";
  };
  const settlePaper = async (id: string, decision: "keep" | "take-down") => {
    await call(token, `papers/${id}`, { decision });
    await load();
    return decision === "keep" ? "it's back." : "taken down, pictures deleted.";
  };
  const decide = async (id: string, decision: "approve" | "reject") => {
    await call(token, `uploads/${id}`, { decision });
    await load();
    return decision === "approve" ? "approved. they got their unlock." : "rejected, file deleted.";
  };

  return (
    <main className={cx(you.page, styles.page)}>
      <PageTop />
      <h1 className={you.title}>
        {tab === "desk" ? "review desk" : "numbers"}
        <span>.</span>
      </h1>
      {queue && (
        <div className={styles.tabs} role="group" aria-label="Show">
          <button type="button" aria-pressed={tab === "desk"} onClick={() => setTab("desk")}>
            review desk
          </button>
          <button type="button" aria-pressed={tab === "numbers"} onClick={() => setTab("numbers")}>
            numbers
          </button>
        </div>
      )}
      {!queue ? (
        <form
          className={styles.login}
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void run(load);
          }}
        >
          <label htmlFor="token">admin token</label>
          <input id="token" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
          <button type="submit" className={you.primary}>
            open
          </button>
        </form>
      ) : tab === "numbers" ? (
        <Numbers
          read={async (days) => (await (await call(token, `numbers?days=${days}`)).json()) as NumbersResponse}
          trend={async (what, days) => (await (await call(token, `numbers/trend?what=${encodeURIComponent(what)}&days=${days}`)).json()) as TrendResponse}
        />
      ) : (
        <>
          <p className={you.lead}>
            {plural(queue.papers.length, "paper")} waiting. AI reader {queue.ai.on ? `on: ${queue.ai.callsToday} of ${queue.ai.dailyCap} calls used today` : "off"}.
          </p>
          <ul className={styles.queue}>
            {queue.papers.map((p) => (
              <li key={p.id}>
                <h2>
                  {nameOf(p.subject)} {p.year}
                </h2>
                <p>
                  Sent {istDay(p.createdAt)}.{" "}
                  {!p.heading
                    ? "The AI didn't read the heading."
                    : !p.heading.isQuestionPaper
                      ? "The AI doesn't think this is a question paper."
                      : `The AI read: ${nameOf(p.heading.subject)}, ${p.heading.year || "no year"}.`}
                  {p.heading && (p.heading.subject !== p.subject || p.heading.year !== p.year) && <b> Doesn't match, look closely.</b>}
                </p>
                <div>
                  <button type="button" onClick={() => void run(() => save(`uploads/${p.id}/file`, `${p.subject}-${p.year}.${p.mime.split("/")[1]}`))}>
                    download
                  </button>
                  <button type="button" onClick={() => window.confirm("Approve? The student gets an unlock.") && void run(() => decide(p.id, "approve"))}>
                    approve
                  </button>
                  <button type="button" onClick={() => window.confirm("Reject? The file is deleted.") && void run(() => decide(p.id, "reject"))}>
                    reject
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <h2 className={styles.part}>{plural(queue.reports.length, "report")}</h2>
          <ul className={styles.queue}>
            {queue.reports.map((r) => (
              <li key={r.id}>
                <h3>{r.reason.replaceAll("-", " ")}</h3>
                <p>
                  {r.targetType === "alias" ? "Alias" : "Question"} <b className={styles.target}>{r.target}</b>
                  <br />
                  Sent {istDay(r.createdAt)}. {r.note && `They wrote: “${r.note}”`}
                </p>
                <div>
                  <button type="button" onClick={() => void run(() => settle(r.id, "dismiss"))}>
                    {r.targetType === "alias" ? "it's fine" : "done"}
                  </button>
                  {r.targetType === "alias" && (
                    <button type="button" onClick={() => window.confirm("Take this alias away?") && void run(() => settle(r.id, "reset-alias"))}>
                      reset alias
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <h2 className={styles.part}>{papers ? plural(papers.papers.length, "reported paper") : "reported papers didn't load"}</h2>
          {papers?.on && (
            <p>
              Pictures of shared papers: {megabytes(papers.bytes)} of {megabytes(papers.maxBytes)} MB used.
            </p>
          )}
          <ul className={styles.queue}>
            {(papers?.papers ?? []).map((p) => (
              <li key={p.id}>
                <h3>
                  {p.subject}, {SESSION_NAMES[p.session]} {p.year}
                </h3>
                <p>
                  Reported for: {p.reasons.map((r) => r.replaceAll("-", " ")).join(", ")}. {p.hidden ? "Hidden until you decide." : "Still shown."}
                </p>
                <div>
                  <button type="button" onClick={() => void run(() => lookAt(p.id, p.pages))}>
                    look at it
                  </button>
                  <button type="button" onClick={() => void run(() => settlePaper(p.id, "keep"))}>
                    it's fine
                  </button>
                  <button type="button" onClick={() => window.confirm("Take it down? Its pictures are deleted for good.") && void run(() => settlePaper(p.id, "take-down"))}>
                    take it down
                  </button>
                </div>
                {looking?.id === p.id && looking.urls.map((u, i) => <img key={u} src={u} alt={`Page ${i + 1}`} />)}
              </li>
            ))}
          </ul>
          <h2 className={styles.part}>{colleges ? `${plural(colleges.length, "college")} to check` : "colleges didn't load"}</h2>
          <ul className={styles.queue}>
            {(colleges ?? []).map((c) => (
              <li key={c.id}>
                <h3>{c.name}</h3>
                <p>
                  {[c.university?.name ?? "no university given", c.city].join(" · ")}. {plural(c.students, "student")}.
                </p>
                <div>
                  <button type="button" onClick={() => void run(() => settleCollege(c, null))}>
                    put it on the list
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const id = window.prompt("The id of the listed college it is the same as (Supabase, table colleges):")?.trim();
                      if (id) void run(() => settleCollege(c, id));
                    }}
                  >
                    it's a copy of…
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <p className={styles.tools}>
            <button type="button" onClick={() => void run(load)}>
              refresh
            </button>
            <button type="button" onClick={() => void run(() => save("backup", `dejaq-${istDay()}.db`))}>
              download a backup
            </button>
          </p>
        </>
      )}
      <p role="status" className={you.problem}>
        {said}
      </p>
    </main>
  );
}
