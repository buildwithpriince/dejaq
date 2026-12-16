import { createBrowserRouter, RouterProvider } from "react-router";
import { InkFilter } from "./components/stamp";
import Home from "./pages/Home";
import NotFound from "./pages/NotFound";
import Receipt from "./pages/Receipt";
import SubjectLayout from "./pages/subject/SubjectLayout";
import RadarTab from "./pages/subject/RadarTab";
import RepeatsTab from "./pages/subject/RepeatsTab";
import MockTab from "./pages/subject/MockTab";
import PracticeTab from "./pages/subject/PracticeTab";
import Admin from "./pages/upload/Admin";
import Upload from "./pages/upload/Upload";
import UploadResult from "./pages/upload/UploadResult";
import Wrapped from "./pages/Wrapped";
import Invited from "./pages/you/Invited";
import Privacy from "./pages/you/Privacy";
import Start from "./pages/you/Start";
import Unlock from "./pages/you/Unlock";

const router = createBrowserRouter([
  { path: "/", element: <Home /> },
  {
    path: "/s/:code",
    element: <SubjectLayout />,
    children: [
      { index: true, element: <RadarTab /> },
      { path: "repeats", element: <RepeatsTab /> },
      { path: "mock", element: <MockTab /> },
      { path: "practice", element: <PracticeTab /> },
    ],
  },
  { path: "/s/:code/wrapped", element: <Wrapped /> },
  { path: "/s/:code/receipt", element: <Receipt /> },
  { path: "/start", element: <Start /> },
  { path: "/i/:code", element: <Invited /> },
  { path: "/unlock", element: <Unlock /> },
  { path: "/upload", element: <Upload /> },
  { path: "/upload/:id", element: <UploadResult /> },
  { path: "/admin", element: <Admin /> },
  { path: "/privacy", element: <Privacy /> },
  { path: "*", element: <NotFound /> },
]);

export default function App() {
  return (
    <>
      <InkFilter />
      <RouterProvider router={router} />
    </>
  );
}
