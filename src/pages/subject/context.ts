import { useOutletContext } from "react-router";
import type { CatalogEntry } from "@shared/catalog";
import type { SubjectView } from "../../lib/subjects";

export type SubjectContext = SubjectView & { entry: CatalogEntry };

export const useSubjectContext = () => useOutletContext<SubjectContext>();
