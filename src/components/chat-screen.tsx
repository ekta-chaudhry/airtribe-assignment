"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { formatPhone } from "@/phone";
import type { ScreenChat } from "./chat-data";
import { Composer } from "./composer";
import { MESSAGE_BOX_ID } from "./ids";
import { Icon } from "./icons";
import { focusKeyBox } from "./key-button";
import { Messages } from "./messages";
import { ReplyPanel, WholeChat } from "./reply-panel";
import { TakeoverBar, TakeoverButton, useTakeover } from "./takeover";
import { TeamPanel, teamHeadline } from "./team-panel";
import { cn } from "./ui/cn";
import { useLatest } from "./use-latest";
import { useReading } from "./use-reading";
import { useSending, type Sender } from "./use-sending";
import { readAlongStatus } from "./words";

/** Under 800 px, one part shows at a time. */
type View = "list" | "chat" | "panel";
const isNarrow = () => window.matchMedia("(max-width: 799px)").matches;

/**
 * Chats in three parts: every chat on the left, this one in the middle, and on
 * the right what the team gets and how the chosen reply was made.
 */
export function ChatScreen({
  chat,
  list,
  hasKey,
  openAt,
  draft,
  focusKey,
}: {
  chat: ScreenChat;
  /** The chat list, drawn on the server. */
  list: ReactNode;
  hasKey: boolean;
  /** A message to open the chat at, such as the one behind a lead. */
  openAt: string | null;
  /** A first message written for them, from "Try a case". */
  draft: string | null;
  focusKey: boolean;
}) {
  const [view, setView] = useState<View>("chat");
  const [text, setText] = useState(draft ?? "");
  const opened = chat.messages.find(({ id }) => id === openAt);
  // The one that read it made the lead or ticket, also when the team answered.
  const openedDecision = opened?.readBy ?? opened?.decisionId ?? null;
  const [chosen, setChosen] = useState<number | null>(openedDecision);
  // The newest reply or reading, unless they chose another one.
  const selected = chosen ?? chat.decisions.at(-1)?.id ?? null;
  const waitingId =
    chat.messages.findLast(
      ({ sender, decisionId }) => sender === "contact" && !decisionId
    )?.id ?? null;
  const canAsk = hasKey && !chat.isSample && !chat.withTeam;
  const sending = useSending({
    conversationId: chat.id,
    canReply: canAsk,
    waitingId,
  });
  const takeover = useTakeover(chat.id);
  const reading = useReading(chat, hasKey);
  const readAlong = readAlongStatus({
    withTeam: chat.withTeam,
    isToRead: chat.toReadId !== null,
    hasKey: hasKey || chat.isSample,
    isReading: reading.isReading,
    problem: reading.problem,
  });
  const [addsKey, setAddsKey] = useState(false);
  useLatest({
    conversationId: chat.id,
    version: chat.version,
    withTeam: chat.withTeam,
    secondsLeft: chat.secondsLeft,
    isSample: chat.isSample,
  });

  // Whoever opens a chat the team has most likely came to answer in it.
  const [sender, setSender] = useState<Sender>(
    chat.withTeam ? "team" : "contact"
  );
  // Once the bot has the chat, the box is the person's again. A text written
  // for the team stays the team's until it is sent or cleared, so it can't go
  // out as the person's. Right after a click on Take over, `chat` is still the
  // one from before it.
  const botHasIt = !chat.withTeam && !takeover.changing;
  if (botHasIt && sender === "team" && !text.trim()) setSender("contact");
  const canWrite =
    (hasKey || chat.withTeam) &&
    sender === "contact" &&
    !chat.isSample &&
    !sending.saving;
  const replying = sending.replying && !chat.withTeam;

  async function changeTakeover(takenOver: boolean) {
    if (!(await takeover.change(takenOver))) return;
    sending.clearNotice();
    // A text already in the box stays with whoever it was written for.
    if (takenOver && !text.trim()) setSender("team");
  }

  function choose(decisionId: number) {
    setChosen(decisionId);
    if (isNarrow()) setView("panel");
  }

  // The key box is in the middle part, which a phone doesn't show with the panel.
  function addKey() {
    setView("chat");
    setAddsKey(true);
    focusKeyBox();
  }

  /** Brings a reply, or the last message a reading read, into view. */
  function showInChat(decisionId: number | null) {
    const isReading = chat.decisions.some(
      ({ id, isRecording }) => isRecording && id === decisionId
    );
    const message = chat.messages
      .filter((m) =>
        isReading
          ? m.readBy === decisionId
          : m.sender !== "contact" && m.decisionId === decisionId
      )
      .at(-1);
    const target = message && document.getElementById(`message-${message.id}`);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target?.scrollIntoView({
      block: "nearest",
      behavior: still ? "auto" : "smooth",
    });
  }

  // Stepping through replies in the panel moves the chat along with it.
  function chooseInPanel(decisionId: number) {
    setChosen(decisionId);
    showInChat(decisionId);
  }

  function backToChat() {
    setView("chat");
    // Once the chat is shown again, at the reply they last looked at.
    requestAnimationFrame(() => showInChat(selected));
  }

  async function sendNow(message: string) {
    if (!canWrite) return;
    // In the box until it is saved, so a failed one can be sent again.
    setText(message);
    sending.edited();
    if (await sending.send(message, "contact")) setText("");
    document.getElementById(MESSAGE_BOX_ID)?.focus();
  }

  return (
    <div className="flex min-h-0 flex-1">
      <div
        className={cn(
          "w-full flex-col border-r border-line split:flex split:w-56 wide:w-64",
          view === "list" ? "flex" : "hidden"
        )}
      >
        {list}
      </div>

      <main
        className={cn(
          "min-w-0 flex-1 flex-col split:flex",
          view === "chat" ? "flex" : "hidden"
        )}
      >
        <div className="flex items-center gap-2 border-b border-line px-2 py-2.5 split:px-6">
          <button
            type="button"
            aria-label="All chats"
            onClick={() => setView("list")}
            className="flex h-11 w-10 shrink-0 items-center justify-center rounded-control hover:bg-bubble split:hidden"
          >
            <Icon name="back" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[17px] font-bold split:text-[22px]">
              {chat.name ??
                (chat.messages.length
                  ? formatPhone(chat.phone)
                  : "New visitor")}
            </h1>
            <p className="truncate text-sm text-grey">
              {formatPhone(chat.phone)} ·{" "}
              {chat.enrolledProgram
                ? `${chat.enrolledProgram}, Cohort ${chat.cohort}`
                : "Not enrolled"}
            </p>
          </div>
          {chat.isSample ? (
            <Link
              href="/new"
              className="inline-flex min-h-10 shrink-0 items-center rounded-control border border-control px-3 text-[15px] font-semibold hover:bg-bubble"
            >
              Start your own chat
            </Link>
          ) : (
            <TakeoverButton
              withTeam={chat.withTeam}
              changing={takeover.changing}
              onChange={(takenOver) => void changeTakeover(takenOver)}
            />
          )}
        </div>
        <TakeoverBar
          withTeam={chat.withTeam}
          secondsLeft={chat.secondsLeft}
          version={chat.version}
          error={takeover.error}
        />
        <button
          type="button"
          onClick={() => setView("panel")}
          className="flex min-h-11 items-center justify-between border-b border-line bg-plum-tint/60 px-4 text-[15px] font-semibold text-plum split:hidden"
        >
          <span>
            {teamHeadline(chat)}
            {readAlong?.isProblem ? (
              <span className="text-red"> · Not reading along</span>
            ) : null}
          </span>
          <Icon name="next" size={16} />
        </button>
        <Messages
          chat={chat}
          pending={sending.sent}
          replying={replying}
          selected={selected}
          onSelect={choose}
          onSend={(message) => void sendNow(message)}
          canWrite={canWrite}
          asTeam={sender === "team"}
          onAskAgain={
            canAsk && !sending.saving ? () => void sending.askForReply() : null
          }
          openAt={openAt}
        />
        <Composer
          sending={sending}
          text={text}
          setText={setText}
          hasKey={hasKey}
          isSample={chat.isSample}
          focusKey={focusKey}
          addsKey={addsKey}
          who={chat.name}
          withTeam={chat.withTeam}
          botHasIt={botHasIt}
          sender={sender}
          setSender={(next) => {
            setSender(next);
            // From someone else, so it is another message.
            sending.edited();
          }}
          onTakeOver={() => void changeTakeover(true)}
        />
      </main>

      <aside
        aria-label="What the team gets, and how the reply was made"
        className={cn(
          "w-full flex-col border-l border-line split:flex split:w-80 wide:w-[22rem]",
          view === "panel" ? "flex" : "hidden"
        )}
      >
        <div className="flex items-center border-b border-line px-2 py-1 split:hidden">
          {view === "panel" ? (
            <h1 className="sr-only">
              {chat.name ?? formatPhone(chat.phone)}: what the team gets
            </h1>
          ) : null}
          <button
            type="button"
            onClick={backToChat}
            className="flex h-11 items-center gap-1 rounded-control px-2 font-semibold hover:bg-bubble"
          >
            <Icon name="back" /> Back to the chat
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <TeamPanel
            chat={chat}
            readAlong={readAlong}
            onAddKey={addKey}
            onReadAgain={reading.readAgain}
          />
          <ReplyPanel
            chat={chat}
            selected={selected}
            onSelect={chooseInPanel}
          />
        </div>
        <WholeChat chat={chat} />
      </aside>
    </div>
  );
}
