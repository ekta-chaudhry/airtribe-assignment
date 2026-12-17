import { PROBLEMS, type ProblemCode } from "@/problem-messages";

/** The answer to a request that can't be carried out, in words for the page. */
export function problem(code: ProblemCode) {
  const [status, message] = PROBLEMS[code];
  return Response.json({ error: { code, message } }, { status });
}
