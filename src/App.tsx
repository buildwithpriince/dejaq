import { createBrowserRouter, RouterProvider } from "react-router";
import { Aura } from "./components/aura/Aura";
import { Shell } from "./components/nav/Nav";
import { InkFilter } from "./components/stamp";
import Break from "./pages/break/Break";
import Focus from "./pages/focus/Focus";
import Home from "./pages/Home";
import NotFound from "./pages/NotFound";
import AddPaper from "./pages/own/AddPaper";
import { EditTopics, NewSubject } from "./pages/own/EditSubject";
import OwnPaperPage from "./pages/own/OwnPaperPage";
import PapersTab from "./pages/own/PapersTab";
import Subjects from "./pages/own/Subjects";
import Passport from "./pages/passport/Passport";
import Stamps from "./pages/passport/Stamps";
import Receipt from "./pages/Receipt";
import Join from "./pages/squad/Join";
import Squad from "./pages/squad/Squad";
import SubjectLayout from "./pages/subject/SubjectLayout";
import RadarTab from "./pages/subject/RadarTab";
import RepeatsTab from "./pages/subject/RepeatsTab";
import MockTab from "./pages/subject/MockTab";
import PracticeTab from "./pages/subject/PracticeTab";
import Admin from "./pages/upload/Admin";
import Upload from "./pages/upload/Upload";
import UploadResult from "./pages/upload/UploadResult";
import Wrapped from "./pages/Wrapped";
import Account from "./pages/you/Account";
import Invited from "./pages/you/Invited";
import Privacy from "./pages/you/Privacy";
import Start from "./pages/you/Start";
import Unlock from "./pages/you/Unlock";

const router = createBrowserRouter([
  {
    element: <Shell />,
    children: [
      { path: "/", element: <Home /> },
      {
        path: "/s/:code",
        element: <SubjectLayout />,
        children: [
          { index: true, element: <RadarTab /> },
          { path: "repeats", element: <RepeatsTab /> },
          { path: "mock", element: <MockTab /> },
          { path: "practice", element: <PracticeTab /> },
          { path: "papers", element: <PapersTab /> },
        ],
      },
      { path: "/s/:code/wrapped", element: <Wrapped /> },
      { path: "/s/:code/receipt", element: <Receipt /> },
      { path: "/s/:code/papers/:id", element: <OwnPaperPage /> },
      { path: "/s/:code/add", element: <AddPaper /> },
      { path: "/s/:code/topics", element: <EditTopics /> },
      { path: "/subjects", element: <Subjects /> },
      { path: "/subjects/new", element: <NewSubject /> },
      { path: "/focus", element: <Focus /> },
      { path: "/break", element: <Break /> },
      { path: "/squad", element: <Squad /> },
      { path: "/squad/join/:code", element: <Join /> },
      { path: "/passport", element: <Passport /> },
      { path: "/passport/stamps", element: <Stamps /> },
      { path: "/start", element: <Start /> },
      { path: "/account", element: <Account /> },
      { path: "/i/:code", element: <Invited /> },
      { path: "/unlock", element: <Unlock /> },
      { path: "/upload", element: <Upload /> },
      { path: "/upload/:id", element: <UploadResult /> },
      { path: "/admin", element: <Admin /> },
      { path: "/privacy", element: <Privacy /> },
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
