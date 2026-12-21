// What the PC landing shows while it explains itself. All of it is made up, and the page says
// so: no college's papers and no years, so it never has to change when time passes or subjects are added.

/** A question everyone gets, asked three times. The middle part is what the askings share. */
export const EXAMPLE = {
  papers: [1, 2, 3, 4],
  topic: "Demand and supply",
  askings: [
    { paper: 1, q: 2, text: ["State", "the law of demand", "and draw its curve."] },
    { paper: 2, q: 5, text: ["Explain", "the law of demand", "with an example."] },
    { paper: 4, q: 1, text: ["What is", "the law of demand", "? List its exceptions."] },
  ],
  /** Marks per topic and paper, most marks first. */
  topics: [
    { topic: "Demand and supply", marks: [12, 14, 7, 14] },
    { topic: "Elasticity", marks: [10, 7, 10, 10] },
    { topic: "Costs of a firm", marks: [7, 10, 10, 5] },
    { topic: "Consumer choice", marks: [7, 7, 0, 10] },
    { topic: "Monopoly", marks: [5, 0, 10, 7] },
    { topic: "Perfect competition", marks: [7, 5, 7, 0] },
    { topic: "Market failure", marks: [0, 5, 0, 5] },
  ],
} as const;

/** The number a question of the wall has in its paper. */
export const nr = (row: number, i: number) => ((row * 3 + i * 2) % 7) + 1;

/** Rows of questions from everywhere. */
export const WALL: readonly (readonly string[])[] = [
  [
    "Explain the law of demand with an example.",
    "Compare aerobic and anaerobic respiration.",
    "Derive the lens maker's formula.",
    "What makes a contract void?",
    "Explain the stages of mitosis with diagrams.",
    "Prepare a bank reconciliation statement.",
  ],
  [
    "State and prove Bernoulli's theorem.",
    "What is a balanced binary tree? Insert 8 keys.",
    "Discuss the causes of the French Revolution.",
    "Find the eigenvalues of the matrix.",
    "Explain SN1 and SN2 reactions.",
    "What is price elasticity? List its types.",
  ],
  [
    "Describe the structure of a nephron.",
    "Draw the shear force and bending moment diagrams.",
    "What is a fundamental right?",
    "Explain the working of a transformer.",
    "Write a note on Maslow's hierarchy of needs.",
    "Differentiate between a process and a thread.",
  ],
  [
    "State the second law of thermodynamics.",
    "Explain the marketing mix with examples.",
    "Solve the differential equation.",
    "What is offer and acceptance?",
    "Describe the cardiac cycle.",
    "Explain normalisation up to 3NF.",
  ],
  [
    "Prove that the square root of 2 is irrational.",
    "Explain the Nernst equation.",
    "What are the functions of a central bank?",
    "Discuss the theme of justice in the play.",
    "Draw a labelled diagram of the human eye.",
    "Explain deadlock and how to avoid it.",
  ],
  [
    "Calculate the net present value of the project.",
    "State Kirchhoff's laws and solve the circuit.",
    "Explain the double helix model of DNA.",
    "What is a standard deviation?",
    "Explain natural justice with two cases.",
    "Write a short note on green chemistry.",
  ],
];
