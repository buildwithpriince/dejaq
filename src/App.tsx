import type { ComponentType } from "react";
import { createBrowserRouter, RouterProvider, type RouteObject } from "react-router";
import { Aura } from "./components/aura/Aura";
import { Shell } from "./components/nav/Nav";
import { InkFilter } from "./components/stamp";
import { SubjectCode } from "./lib/subjectCode";
import Home from "./pages/Home";
import LoadFailed from "./pages/LoadFailed";
import NotFound from "./pages/NotFound";

declare global {
  interface Window {
    /** public/recover.js. True when a fresh load is on its way. */
    dqRecover?: (to?: string) => boolean;
  }
}

/**
 * Every page except home downloads when it is first opened, so the first visit carries only what
 * home needs. The pages of one area share a file (parts.ts), so moving between them waits for nothing.
 * The service worker keeps all of them for offline.
 */
const page = <M,>(load: () => Promise<M>, pick: (m: M) => ComponentType): Pick<RouteObject, "lazy"> => ({
  lazy: async () => {
    try {
      return { Component: pick(await load()) };
    } catch (err) {
      // The file is gone after a deploy: load the page fresh, at the place that was tapped. While that
      // is on its way this never answers, so the current page stays instead of an error.
      const to = router.state.navigation.location;
      if (window.dqRecover?.(to && to.pathname + to.search + to.hash)) return new Promise<never>(() => undefined);
      throw err;
    }
  },
});
const subject = () => import("./pages/subject/parts");
const own = () => import("./pages/own/parts");
const you = () => import("./pages/you/parts");
const focus = () => import("./pages/focus/Focus");
const squad = () => import("./pages/squad/Squad");
const judge = () => import("./pages/judge/parts");
const passport = () => import("./pages/passport/Passport");

/**
 * The places a first-time visitor taps next are fetched while the phone is idle, one at a time,
 * so the first tap there doesn't wait for a download. Not on Data Saver, and never before home has loaded.
 */
function warmUp() {
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const queue = [subject, focus, squad, passport];
  const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 1500));
  const next = () => {
    const load = queue.shift();
    if (load) void load().catch(() => undefined).then(() => idle(next, { timeout: 8000 }));
  };
  idle(next, { timeout: 8000 });
}
if (document.readyState === "complete") warmUp();
else window.addEventListener("load", warmUp, { once: true });

const router = createBrowserRouter([
  {
    element: <Shell />,
    errorElement: <LoadFailed />,
    children: [
      { path: "/", element: <Home /> },
      {
        // Every page of one subject: the address has its code, or a word made from its name (subjectCode.tsx).
        path: "/s/:code",
        element: <SubjectCode />,
        children: [
          {
            ...page(subject, (m) => m.SubjectLayout),
            children: [
              { index: true, ...page(subject, (m) => m.RadarTab) },
              { path: "repeats", ...page(subject, (m) => m.RepeatsTab) },
              { path: "mock", ...page(subject, (m) => m.MockTab) },
              { path: "practice", ...page(subject, (m) => m.PracticeTab) },
              { path: "papers", ...page(own, (m) => m.PapersTab) },
            ],
          },
          { path: "wrapped", ...page(() => import("./pages/Wrapped"), (m) => m.default) },
          { path: "receipt", ...page(() => import("./pages/Receipt"), (m) => m.default) },
          { path: "plan", ...page(() => import("./pages/plan/Plan"), (m) => m.default) },
          { path: "papers/:id", ...page(own, (m) => m.OwnPaperPage) },
          { path: "add", ...page(own, (m) => m.AddPaper) },
          { path: "topics", ...page(own, (m) => m.EditTopics) },
        ],
      },
      { path: "/subjects", ...page(own, (m) => m.Subjects) },
      { path: "/subjects/new", ...page(own, (m) => m.NewSubject) },
      { path: "/focus", ...page(focus, (m) => m.default) },
      { path: "/break", ...page(() => import("./pages/break/Break"), (m) => m.default) },
      { path: "/squad", ...page(squad, (m) => m.default) },
      { path: "/squad/join/:code", ...page(() => import("./pages/squad/Join"), (m) => m.default) },
      { path: "/passport", ...page(passport, (m) => m.default) },
      { path: "/passport/stamps", ...page(() => import("./pages/passport/Stamps"), (m) => m.default) },
      { path: "/start", ...page(you, (m) => m.Start) },
      { path: "/account", ...page(you, (m) => m.Account) },
      { path: "/i/:code", ...page(you, (m) => m.Invited) },
      { path: "/unlock", ...page(you, (m) => m.Unlock) },
      { path: "/upload", ...page(() => import("./pages/upload/Upload"), (m) => m.default) },
      { path: "/upload/:id", ...page(() => import("./pages/upload/UploadResult"), (m) => m.default) },
      { path: "/admin", ...page(() => import("./pages/upload/Admin"), (m) => m.default) },
      { path: "/judge", ...page(judge, (m) => m.Judge) },
      { path: "/judge/upload", ...page(judge, (m) => m.JudgeUpload) },
      { path: "/judge/squad", ...page(judge, (m) => m.JudgeSquad) },
      { path: "/judge/passport", ...page(judge, (m) => m.JudgePassport) },
      { path: "/judge/stamps", ...page(judge, (m) => m.JudgeStamps) },
      { path: "/privacy", ...page(you, (m) => m.Privacy) },
      { path: "*", element: <NotFound /> },
    ],
  },
]);

export default function App() {
  return (
    <>
      <InkFilter />
      <RouterProvider router={router} />
      <Aura />
    </>
  );
}
