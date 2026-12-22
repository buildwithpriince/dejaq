// The /s/<word> part of a subject's address. Ours use their code (/s/ds). One a student added shows a
// word made from its name (/s/oopj) instead of its code (/s/myoxi2y4ldj6): an address with the code
// still works and is swapped for the word, and pages ask useSubjectCode() for the code itself.

import { createContext, useContext, useEffect, useState } from "react";
import { Navigate, Outlet, useLocation, useParams } from "react-router";
import { CATALOG } from "@shared/catalog";
import { OWN_CODE, ownSlugs, type OwnSubjectsResponse } from "@shared/own";

import NotFound from "../pages/NotFound";
import { send } from "./session";

type Where = { code: string | undefined; base: string };
const Ctx = createContext<Where | null>(null);
const TAKEN = CATALOG.map((c) => c.code);

/** The subject's code on any /s/... page, whichever form the address has. */
export function useSubjectCode(): string | undefined {
  const where = useContext(Ctx);
  const { code } = useParams();
  return where ? where.code : code;
}

/** "/s/oopj" or "/s/ds": where links to this subject's other pages start. */
export function useSubjectBase(): string {
  const where = useContext(Ctx);
  const { code } = useParams();
  return where?.base ?? `/s/${code ?? ""}`;
}

type Known = { slugs: Map<string, string>; at: string };

/** Parent of every /s/:code route. */
export function SubjectCode() {
  const { code: param = "" } = useParams();
  const { pathname, search, hash } = useLocation();
  const ours = TAKEN.includes(param);
  const isCode = OWN_CODE.test(param);
  const [known, setKnown] = useState<Known | null>(null);
  // Read the lists once on the way in, and again for each code (after an edit the name may be new).
  const ask = ours ? null : isCode ? param : "word";
  useEffect(() => {
    if (!ask) return;
    let live = true;
    // send(), not getMine(): looking at this logged out must not create a device session.
    send<OwnSubjectsResponse>("GET", "/api/my/subjects").then(
      (data) => live && setKnown({ slugs: ownSlugs([...data.mine, ...data.course], TAKEN), at: param }),
      () => live && setKnown({ slugs: new Map(), at: param }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask]);

  if (ours) return <Here code={param} base={`/s/${param}`} />;
  if (isCode) {
    const slug = known?.at === param ? known.slugs.get(param) : undefined;
    if (slug) return <Navigate replace to={`/s/${slug}${pathname.slice(`/s/${param}`.length)}${search}${hash}`} />;
    // Not on this student's lists, or not known yet: the pages handle the code as before.
    return <Here code={param} base={`/s/${param}`} />;
  }
  if (!known) return null;
  const code = [...known.slugs].find(([, s]) => s === param)?.[0];
  return code ? <Here code={code} base={`/s/${param}`} /> : <NotFound />;
}

function Here(where: Where) {
  return (
    <Ctx.Provider value={where}>
      <Outlet />
    </Ctx.Provider>
  );
}
