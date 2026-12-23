import type { Asked } from "@/bot/decide";
import type { Done } from "@/bot/save";
import type { Understanding } from "@/bot/understand";
import type { LlmOutcome } from "@/llm";

/** A recorded chat, with positions in place of database ids. */
export type SampleChat = {
  person: {
    name: string | null;
    email: string | null;
    yearsOfExperience: number | null;
    currentRole: string | null;
  };
  /** The program they want to join. */
  program: string | null;
  callTime: string | null;
  asked: Asked[];
  decisions: {
    understood: Understanding | null;
    done: Done | null;
    outcome: "working" | "replied" | "failed";
    error: string | null;
    createdAt: string;
    calls: {
      purpose: string;
      attempt: number;
      model: string;
      inputTokens: number | null;
      outputTokens: number | null;
      costUsd: number | null;
      durationMs: number;
      outcome: LlmOutcome;
      error: string | null;
      prompt: unknown;
      answer: string | null;
      createdAt: string;
    }[];
  }[];
  messages: {
    sender: "contact" | "bot" | "team";
    text: string;
    choices: string[] | null;
    /** Which decision answered or wrote it. */
    decision: number | null;
    createdAt: string;
  }[];
  leads: { program: string; message: number; callTime: string | null }[];
};
