import { redirect } from "next/navigation";
import { sampleChatId } from "@/db/conversations";

// Read the database on every visit.
export const dynamic = "force-dynamic";

/** Chats opens on the finished sample chat, the same for everyone. */
export default async function Home() {
  const id = await sampleChatId();
  redirect(id ? `/chat/${id}` : "/new");
}
