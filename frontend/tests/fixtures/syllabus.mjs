// Synthetic curriculum and posting references for isolated browser tests and screenshots.
const lessons = [
  ["Read a relational table", "Identify the columns and rows that answer a business question."],
  ["Select columns with intent", "Choose only the fields needed for an analysis."],
  ["Filter a result set", "Use predicates to select relevant records."],
  ["Sort and limit results", "Return a reproducible sample in a defined order."],
  ["Work with missing values", "Explain how nulls affect comparisons."],
  ["Join related tables", "Choose join keys and check row cardinality."],
  ["Aggregate observations", "Summarize a cohort with counts and averages."],
  ["Group and compare cohorts", "Use grouping keys to compare segments."],
  ["Build a reusable query", "Organize intermediate results with a common table expression."],
  ["Check an analytical result", "Validate a result against a small example."],
];
export function syllabusFor(request) {
  return {
    schema_version: 1,
    course: { ...request, skill_key: request.skill_name.trim().toLowerCase().replace(/\s+/g, " ") },
    topics: lessons.map(([title, learning_objective], index) => ({
      id: `topic-${String(index + 1).padStart(2, "0")}`, sequence: index + 1, title, learning_objective,
      youtube_search_query: `${request.skill_name} ${title} & examples`,
      takeaways: ["Identify the grain of each row before combining tables.", "Check a small sample against the expected result."],
      evidence_ids: ["E1"],
    })),
    checkpoint_quiz: [
      ["Which clause limits the columns returned?", ["SELECT", "WHERE", "ORDER BY", "LIMIT"], 0, "SELECT specifies the output columns."],
      ["Which clause filters rows before grouping?", ["ORDER BY", "WHERE", "HAVING", "LIMIT"], 1, "WHERE filters rows before aggregation."],
      ["Which function counts rows?", ["MAX", "AVG", "COUNT", "MIN"], 2, "COUNT(*) counts every row in the result."],
    ].map(([question, options, correct_option_index, explanation], i) => ({
      id: `question-${i + 1}`, question, options, correct_option_index, explanation,
    })),
    evidence: [{ evidence_id: "E1", job_link: "https://example.org/jobs/test-posting", chunk_index: 0 }],
  };
}
