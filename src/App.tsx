import { createBrowserRouter, RouterProvider } from "react-router";
import { InkFilter } from "./components/stamp";
import Home from "./pages/Home";
import NotFound from "./pages/NotFound";
import Receipt from "./pages/Receipt";
import Soon from "./pages/Soon";
import SubjectLayout from "./pages/subject/SubjectLayout";
import RadarTab from "./pages/subject/RadarTab";
import RepeatsTab from "./pages/subject/RepeatsTab";
import SoonTab from "./pages/subject/SoonTab";
import Wrapped from "./pages/Wrapped";

const router = createBrowserRouter([
  { path: "/", element: <Home /> },
  {
    path: "/s/:code",
    element: <SubjectLayout />,
    children: [
      { index: true, element: <RadarTab /> },
      { path: "repeats", element: <RepeatsTab /> },
      { path: "mock", element: <SoonTab kind="mock" /> },
      { path: "practice", element: <SoonTab kind="practice" /> },
    ],
  },
  { path: "/s/:code/wrapped", element: <Wrapped /> },
  { path: "/s/:code/receipt", element: <Receipt /> },
  {
    path: "/unlock",
    element: <Soon title="declassify drops soon" note="Invite 2 friends or drop a pre-2023 paper to unlock a subject. Opening in the next update." />,
  },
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
