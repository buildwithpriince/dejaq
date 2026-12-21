// The six subjects (SPEC §2). "open" subjects are free for everyone; "locked"
// ones are declassified per device (Phase 4). An open subject with no data file
// yet is shown as "soon" (we ship DS first, then oopj and am3).

export type CatalogEntry = {
  code: string;
  name: string;
  shortName: string; // for stickers and small labels
  access: "open" | "locked";
};

export const CATALOG: readonly CatalogEntry[] = [
  { code: "ds", name: "Data Structures", shortName: "DS", access: "open" },
  { code: "oopj", name: "Object Oriented Programming with Java", shortName: "OOP with Java", access: "open" },
  { code: "am3", name: "Applied Maths III", shortName: "AM III", access: "open" },
  { code: "cm", name: "Combinatorial Methods", shortName: "CM", access: "locked" },
  { code: "elec", name: "Electronics", shortName: "Electronics", access: "locked" },
  { code: "comm", name: "Communication Skills", shortName: "Comm Skills", access: "locked" },
];

export const SUBJECT_CODE = /^[a-z0-9]{2,8}$/;

/** The subject that shows what déjà q does to someone who has no papers yet. */
export const EXAMPLE_CODE = "ds";
