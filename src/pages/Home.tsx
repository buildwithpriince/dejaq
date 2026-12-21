import { useMySubjects } from "../lib/mine";
import { useAccountsOn, useAlias, useAuraTotal, useSignedIn } from "../lib/subjects";
import { PC, useMedia } from "../lib/useMedia";
import DesktopHome from "./home/DesktopHome";
import { FirstVisit, Waiting, Wallet } from "./home/PhoneHome";

/** Gathers what home needs and picks the layout. No subject of ours leads: yours do. */
export default function Home() {
  const { list, loading, retry } = useMySubjects();
  const alias = useAlias();
  const aura = useAuraTotal();
  const accountsOn = useAccountsOn();
  const signedIn = useSignedIn();
  const desktop = useMedia(PC);
  // Without logins there are no own subjects: a paper can still be read for one of ours.
  const start = !accountsOn ? "/upload" : signedIn ? "/subjects" : "/account?next=/subjects";

  if (desktop) return <DesktopHome cards={list} alias={alias} aura={aura} start={start} onRetry={retry} />;
  if (loading) return <Waiting />;
  return list.length > 0 || retry ? <Wallet cards={list} onRetry={retry} /> : <FirstVisit start={start} />;
}
