// What the PC landing shows while it explains itself. All of it is made up, and the page says
// so: no college's papers, and it never has to change when subjects are added.

/** A question everyone gets, asked three times. The middle part is what the askings share. */
export const EXAMPLE = {
  years: [2023, 2024, 2025, 2026],
  topic: "Demand and supply",
  askings: [
    { year: 2023, text: ["State", "the law of demand", "and draw its curve."] },
    { year: 2024, text: ["Explain", "the law of demand", "with an example."] },
    { year: 2026, text: ["What is", "the law of demand", "? List its exceptions."] },
  ],
  /** Marks per topic and year, most marks first. */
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

/** Rows of questions from everywhere: [year, question]. */
export const WALL: readonly (readonly [number, string])[][] = [
  [
    [2023, "Explain the law of demand with an example."],
    [2025, "Compare aerobic and anaerobic respiration."],
    [2024, "Derive the lens maker's formula."],
    [2026, "What makes a contract void?"],
    [2023, "Explain the stages of mitosis with diagrams."],
    [2024, "Prepare a bank reconciliation statement."],
  ],
  [
    [2024, "State and prove Bernoulli's theorem."],
    [2023, "What is a balanced binary tree? Insert 8 keys."],
    [2026, "Discuss the causes of the French Revolution."],
    [2025, "Find the eigenvalues of the matrix."],
    [2024, "Explain SN1 and SN2 reactions."],
    [2025, "What is price elasticity? List its types."],
  ],
  [
    [2025, "Describe the structure of a nephron."],
    [2026, "Draw the shear force and bending moment diagrams."],
    [2023, "What is a fundamental right?"],
    [2024, "Explain the working of a transformer."],
    [2026, "Write a note on Maslow's hierarchy of needs."],
    [2023, "Differentiate between a process and a thread."],
  ],
  [
    [2026, "State the second law of thermodynamics."],
    [2024, "Explain the marketing mix with examples."],
    [2025, "Solve the differential equation."],
    [2023, "What is offer and acceptance?"],
    [2025, "Describe the cardiac cycle."],
    [2024, "Explain normalisation up to 3NF."],
  ],
  [
    [2023, "Prove that the square root of 2 is irrational."],
    [2026, "Explain the Nernst equation."],
    [2024, "What are the functions of a central bank?"],
    [2025, "Discuss the theme of justice in the play."],
    [2023, "Draw a labelled diagram of the human eye."],
    [2026, "Explain deadlock and how to avoid it."],
  ],
  [
    [2024, "Calculate the net present value of the project."],
    [2025, "State Kirchhoff's laws and solve the circuit."],
    [2026, "Explain the double helix model of DNA."],
    [2023, "What is a standard deviation?"],
    [2024, "Explain natural justice with two cases."],
    [2025, "Write a short note on green chemistry."],
  ],
];
