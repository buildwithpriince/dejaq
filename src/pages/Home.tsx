import { useOwnList } from "../lib/own";
import { useAccountsOn, useAlias, useAuraTotal, useSignedIn, useSubjects } from "../lib/subjects";
import { PC, useMedia } from "../lib/useMedia";
import DesktopHome from "./home/DesktopHome";
import { FirstVisit, Waiting, Wallet, type SubjectCard } from "./home/PhoneHome";

/** Gathers what home needs and picks the layout. No subject of ours leads: yours do. */
export default function Home() {
  const subjects = useSubjects();
  const alias = useAlias();
  const aura = useAuraTotal();
  const accountsOn = useAccountsOn();
  const signedIn = useSignedIn();
  const [own, reload] = useOwnList(signedIn);
  const desktop = useMedia(PC);

  // Your own subjects, then the ones of ours you have worked in.
  const cards: SubjectCard[] = [
    ...(own.state === "ready" ? own.data.mine : []).map(({ code, name, papers }) => ({ code, name, papers })),
    ...(subjects.state === "ready" ? subjects.data : [])
      .filter((s) => s.status === "open" && s.started)
      .map((s) => ({ code: s.code, name: s.name, papers: s.papers ?? 0, repeats: s.repeats ?? 0 })),
  ];
  const lost = signedIn && own.state === "error";
  // Without logins there are no own subjects: a paper can still be read for one of ours.
  const start = !accountsOn ? "/upload" : signedIn ? "/subjects" : "/account?next=/subjects";

  if (desktop) return <DesktopHome cards={cards} alias={alias} aura={aura} start={start} onRetry={lost ? reload : null} />;
  if (subjects.state === "loading" || (signedIn && own.state === "loading")) return <Waiting />;
  return cards.length > 0 || lost ? <Wallet cards={cards} onRetry={lost ? reload : null} /> : <FirstVisit start={start} />;
}
