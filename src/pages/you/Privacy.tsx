// /privacy: what is stored, what never is, and the button that deletes it (SPEC §4).
// Every line here has to be true of the code. Change both together.

import { useState } from "react";
import { Link } from "react-router";
import { AI_READER } from "@shared/brand";
import { cx } from "../../components/stamp/style";
import { deleteMyData } from "../../lib/me";
import { useAccountsOn } from "../../lib/subjects";
import { PageTop } from "./PageTop";
import you from "./You.module.css";
import styles from "./Privacy.module.css";

/** Where the college list comes from. Its licence asks us to name the source and link to it. */
const COLLEGE_LIST = "https://aikosh.indiaai.gov.in/home/datasets/details/all_colleges_as_per_aishe_dashboard_3.html";

export default function Privacy() {
  const accountsOn = useAccountsOn();
  return (
    <main className={cx(you.page, styles.page)}>
      <PageTop back={{ to: "/", label: "home" }} />
      <h1 className={cx(you.title, styles.title)}>
        we barely know you<span>.</span>
      </h1>
      <p className={cx(you.lead, styles.lead)}>You can log in or stay anonymous. Nobody follows what you do, and there are no ads. This is all of it.</p>

      <div className={styles.panels}>
        <section className={styles.never}>
          <h2>never asked</h2>
          <ul>
            <li>
              <s>location</s>
            </li>
            <li>
              <s>contacts</s>
            </li>
            <li>
              <s>roll number</s>
            </li>
          </ul>
          <p>Other students only see your alias. Never your real name, unless you type it there yourself.</p>
        </section>

        <section className={styles.kept}>
          <h2>what we keep</h2>
          <dl>
            <div>
              <dt>your alias</dt>
              <dd>The name you picked, and whether you said it's your real one.</dd>
            </div>
            <div>
              <dt>your login, if you use it</dt>
              <dd>
                You log in with Google, and a service called Supabase keeps the login for us: the name, email and profile picture Google gives us.
                They stay there until you delete your account. We only use the id that comes with them to find your data again. Logging in also adds what you
                did in this browser to your account.
              </dd>
            </div>
            <div>
              <dt>what you study, if you log in</dt>
              <dd>
                Your college, who sets its papers, your course, branch and semester, to find papers from the same exam. Your phone number too, but
                only if you type it: it's for reaching you about your account. Other students see none of this. It is stored at Supabase.
              </dd>
            </div>
            <div>
              <dt>a random id</dt>
              <dd>A cookie tells the server it's the same browser. We only store a scrambled copy (a hash) of it. While you log in, a second cookie lives for up to 10 minutes.</dd>
            </div>
            <div>
              <dt>your practice, your list and your countdowns</dt>
              <dd>How you rated each question, when it comes back, which subjects you put on your list, and each exam countdown: the date and the topics you ticked. Only you see them.</dd>
            </div>
            <div>
              <dt>your focus time and aura</dt>
              <dd>
                When the timer ran, for which subject, your mock paper scores in %, and the aura, streaks and stamps they earned you.
              </dd>
            </div>
            <div>
              <dt>your squad</dt>
              <dd>
                Which squad you're in. Its members see your alias, what you're studying right now, your aura, streak and how many questions you
                solved. Nobody outside it sees any of that, and you can leave any time.
              </dd>
            </div>
            <div>
              <dt>things you flag</dt>
              <dd>What you reported and why, so a human can check it. The squad isn't told who reported an alias.</dd>
            </div>
            <div>
              <dt>your invites</dt>
              <dd>Whose link you opened, who opened yours, and what you unlocked. Nobody sees who it was, only how many.</dd>
            </div>
            <div>
              <dt>papers you add</dt>
              <dd>
                An AI service, {AI_READER}, reads the file, so it goes to them too. For your radar we keep the questions, the year and your topic
                picks. Only you see them, and the file is deleted once it's read. Papers in a subject you added yourself are shared, see below. An old paper you send for an unlock is kept until we've reviewed
                it, and stays if it's approved. Photos are redrawn on your device first, so the place they were taken isn't sent.
              </dd>
            </div>
            {accountsOn && (
              <div>
                <dt>subjects you add, and papers you share</dt>
                <dd>
                  The subject's name, its topics, and the papers in it. A paper is shared with students of the same university, course and branch who have
                  that subject, unless you tick "keep it private". They see pictures of its pages, the questions and the topics, never who added it.
                  You see every page first and can cover parts of it: what you cover is gone before it is sent. Of a private paper no picture is
                  kept. You can stop sharing one or delete it any time. We also keep who said a paper is real or reported it, and show only how many.
                  The syllabus you send goes to {AI_READER} and isn't kept. All of this is stored at Supabase.
                </dd>
              </div>
            )}
            <div>
              <dt>totals, not you</dt>
              <dd>
                We count how many visits, page views and taps on the main buttons there are, per hour, and whether it's a phone or a PC. Only
                totals like "14 opened a mock paper", never who. To count you once a day, this browser remembers the date and what you opened
                that day, and only tells us "first time today". If your browser asks sites not to track, you aren't counted.
              </dd>
              <dd>
                Also counted, the same way: where a visit came from as one word (like "whatsapp", "google" or "typed in", never the address),
                how long a page stayed open (under 10 seconds, under a minute, or longer), how fast the app showed up, and how often a page
                didn't load or our code broke (never the error itself). Links the app shares end in "?from=share" for this, and the app
                removes it from the address bar.
              </dd>
            </div>
            <div>
              <dt>your network, briefly</dt>
              <dd>
                When an invite counts, a scrambled version of part of your IP address stops the same wifi from being used over and over. It's
                deleted after about a week. The full address is never saved by us.
              </dd>
            </div>
          </dl>
          <p>
            Your mock papers, the marks for each answer, a copy of your exam countdowns, and copies of the open subjects and of the papers you added stay in this browser. Our host, Embarko, runs the server and handles the
            connection. We also download copies of the database and of the paper pages to our own computer as a backup, and keep the last 14.
            If you delete your data it is gone from the app at once, and from those copies once the older ones are replaced.
          </p>
        </section>

        <Delete />
      </div>

      <p className={styles.about}>
        déjà q is a student project, not affiliated with MSU Baroda or any other university. Papers are shared by students for revision.
        {accountsOn && (
          <>
            {" "}
            College names come from the{" "}
            <a className={you.inText} href={COLLEGE_LIST} target="_blank" rel="noreferrer">
              AISHE directory
            </a>{" "}
            of the Ministry of Education, under the Open Government License - India. Students add the ones it misses.
          </>
        )}
      </p>
    </main>
  );
}

type State = "idle" | "sure" | "busy" | "gone" | "nothing" | "failed";

const KEPT = " Papers you shared with your course stay there without any link to you. Don't want that? Delete them first, on their own page.";

function Delete() {
  const accountsOn = useAccountsOn();
  const [state, setState] = useState<State>("idle");
  const run = async () => {
    setState("busy");
    try {
      setState((await deleteMyData()) ? "gone" : "nothing");
    } catch {
      setState("failed");
    }
  };
  const over = state === "gone" || state === "nothing";
  return (
    <section className={styles.erase}>
      <h2>{over ? "gone." : "delete it all"}</h2>
      <p role="status">
        {state === "gone"
          ? "Everything is deleted, and so is your login if you had one. We don't know you anymore."
          : state === "nothing"
            ? "The server had nothing on you. This browser is clean now too."
            : state === "failed"
              ? "that didn't work, nothing was deleted. check your connection and try again."
              : state === "idle"
                ? `Login, course, phone number, alias, practice, countdowns, aura, stamps, squad, invites, unlocks and papers, in one go.${accountsOn ? KEPT : ""}`
                : `This can't be undone, and it counts for every device you're logged in on. Your alias becomes free for anyone, your aura, stamps and unlocks are gone, you leave your squad, and invites you counted for stop counting.${accountsOn ? KEPT : ""}`}
      </p>
      <div className={styles.choices}>
        {over ? (
          <Link to="/" className={you.primary}>
            back to home
          </Link>
        ) : state === "idle" ? (
          <button type="button" className={you.primary} onClick={() => setState("sure")}>
            delete my data
          </button>
        ) : (
          <>
            <button type="button" className={cx(you.primary, styles.yes)} aria-disabled={state === "busy"} onClick={() => state !== "busy" && void run()}>
              {state === "busy" ? "deleting…" : "yes, delete it all"}
            </button>
            <button type="button" className={you.quiet} onClick={() => setState("idle")}>
              keep it
            </button>
          </>
        )}
      </div>
    </section>
  );
}
