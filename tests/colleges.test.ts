import { describe, expect, it } from "vitest";
import { parseCsv, readLists, tidy } from "../scripts/load-colleges.js";

describe("the government college list", () => {
  it("reads quoted commas, quotes and line breaks", () => {
    expect(parseCsv('\uFEFFa,"b, ""c""",d\r\n"two\nlines",,x\n\n')).toEqual([["a", 'b, "c"', "d"], ["two\nlines", "", "x"]]);
  });

  it("tidies names written in capitals and leaves the others", () => {
    expect(tidy("GOVERNMENT COLLEGE OF ARTS  (Id: C-123)")).toBe("Government College of Arts");
    expect(tidy("The M.S. University of Baroda")).toBe("The M.S. University of Baroda");
  });

  it("links colleges to their university by name, under a title row and in any column order", () => {
    const { rows, skipped, noUniversity } = readLists(
      "All Universities,,,\nAISHE Code,Name,State,District\nU-0146,\"Gujarat University, Ahmedabad\",GUJARAT,AHMEDABAD\n",
      [
        "State,AISHE Code,Name,District,Year Of Establishment,Affiliated University Name",
        'Gujarat,C-1,ARTS COLLEGE (Id: C-1),Anand,1990,"GUJARAT UNIVERSITY, AHMEDABAD (Id: U-0146)"',
        "Gujarat,C-2,Lone College,Surat,1991,Somewhere Else",
        "Gujarat,,No Code,Surat,1991,",
      ].join("\n"),
    );
    expect(rows.map((r) => [r.code, r.kind, r.name, r.city, r.university_code])).toEqual([
      ["U-0146", "university", "Gujarat University, Ahmedabad", "Ahmedabad", null],
      ["C-1", "college", "Arts College", "Anand", "U-0146"],
      ["C-2", "college", "Lone College", "Surat", null],
    ]);
    expect([skipped, noUniversity]).toEqual([1, 2]);
  });

  it("says which columns it looked for when the file is another one", () => {
    expect(() => readLists("a,b\n1,2\n", "")).toThrow(/no header row with: name, code, city, state/);
  });
});
