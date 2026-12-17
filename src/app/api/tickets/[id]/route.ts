import { z } from "zod";
import { parseId } from "@/conversation-id";
import { setTicketClosed } from "@/db/tickets";
import { problem } from "../../problems";

const input = z.object({ closed: z.boolean() });

/** Closes or reopens a ticket for the team. The person is sent nothing. */
export async function PATCH(
  request: Request,
  { params }: RouteContext<"/api/tickets/[id]">
) {
  const { data } = input.safeParse(await request.json().catch(() => null));
  if (!data) return problem("ticket_change_invalid");
  const id = parseId((await params).id);
  const found = id !== null && (await setTicketClosed(id, data.closed));
  return found
    ? Response.json({ closed: data.closed })
    : problem("ticket_not_found");
}
