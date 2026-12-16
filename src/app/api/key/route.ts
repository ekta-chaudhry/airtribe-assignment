import { NextResponse } from "next/server";
import { z } from "zod";
import { KEY_COOKIE, KEY_COOKIE_OPTIONS, sealKey } from "@/key-cookie";
import { checkKey } from "@/llm";
import { problem } from "../problems";

const input = z.object({
  key: z
    .string()
    .trim()
    .regex(/^[\x21-\x7e]{1,200}$/),
});

/** Checks a key with OpenRouter, then keeps it in an encrypted cookie. */
export async function POST(request: Request) {
  const { data } = input.safeParse(await request.json().catch(() => null));
  if (!data) return problem("key_invalid");
  const result = await checkKey(data.key);
  if (result === "unavailable") return problem("key_not_checked");
  if (result !== "ok") return problem(result);

  const response = NextResponse.json({ status: "saved" });
  response.cookies.set(KEY_COOKIE, sealKey(data.key), KEY_COOKIE_OPTIONS);
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ status: "removed" });
  response.cookies.set(KEY_COOKIE, "", { ...KEY_COOKIE_OPTIONS, maxAge: 0 });
  return response;
}
