import { describe, expect, it } from "vitest";
import { alsoKnownAs, parseCsv, readLists, siteWords, tidy } from "../scripts/load-colleges.js";

describe("the government college list", () => {
  it("reads quoted commas, quotes and line breaks", () => {
    expect(parseCsv('\uFEFFa,"b, ""c""",d\r\n"two\nlines",,x\n\n')).toEqual([["a", 'b, "c"', "d"], ["two\nlines", "", "x"]]);
  });

  it("tidies names written in capitals and leaves the others", () => {
    expect(tidy("GOVERNMENT COLLEGE OF ARTS  (Id: C-123)")).toBe("Government College of Arts");
    expect(tidy("SRM INSTITUTE,CHENNAI")).toBe("SRM Institute, Chennai");
    expect(tidy("DR. K.N.S. COLLEGE OF ST. MARY")).toBe("Dr. K.N.S. College of St. Mary");
    expect(tidy("BADLA VIVEKANANDA B.Ed COLLEGE")).toBe("Badla Vivekananda B.Ed College");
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

  it("reads the columns AIKosh uses, and trusts the university's code over its name", () => {
    const { rows, noUniversity } = readLists(
      "Aishe Code,Name,State,District,Website,Year Of Establishment,Location\nU-1,Dr. A.P.J. Abdul Kalam Technical University,Uttar Pradesh,Lucknow,https://aktu.ac.in/,2000,Urban\n",
      "Aishe Code,Name,State,District,Website,College Type,University Aishe Code,University Name\nC-1,Hill College,Uttar Pradesh,Agra,-,Affiliated College,U-1,APJAKTU\n",
    );
    expect(rows.map((r) => [r.code, r.name, r.university_code])).toEqual([["U-1", "Dr. A.P.J. Abdul Kalam Technical University", null], ["C-1", "Hill College", "U-1"]]);
    expect(rows[0]!.search.split(" ")).toContain("aktu");
    expect(noUniversity).toBe(0);
  });

  it("takes the short name out of a website, and nothing out of a missing one", () => {
    expect(siteWords("WWW.du.ac.in ")).toEqual(["du"]);
    expect(siteWords("http://ims.svnit.ac.in/x?y=1")).toEqual(["ims", "svnit"]);
    for (const none of ["", "-", "NA", "not available"]) expect(siteWords(none)).toEqual([]);
  });

  it("knows the short names and old city names students type", () => {
    expect(alsoKnownAs("Indian Institute of Technology, Mumbai", "Mumbai")).toEqual(["iit", "bombay"]);
    expect(alsoKnownAs("Sardar Vallabhbhai National Institute of Technology", "Surat")).toEqual(["nit"]);
    expect(alsoKnownAs("Hill College", "Nashik")).toEqual([]);
  });

  it("says which columns it looked for when the file is another one", () => {
    expect(() => readLists("a,b\n1,2\n", "")).toThrow(/no header row with: name, code, city, state/);
  });
});
