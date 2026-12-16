import { cookies } from "next/headers";
import { KEY_COOKIE, unsealKey } from "@/key-cookie";

/** Whether this browser has a key. Only yes or no ever reaches the page. */
export async function hasKey() {
  return unsealKey((await cookies()).get(KEY_COOKIE)?.value) !== null;
}
