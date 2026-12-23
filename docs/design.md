# How the app looks and works

Agreed on a clickable mockup with recorded chats (#7), built in #8. None of the mockup's code goes into the app.

## One idea

The chat is the product. Beside it, the app shows what the team gets and how each reply was made, so a reviewer can check the bot without asking. Colour is used for one thing only: what the bot did, or what reading along saved.

## Screens

**Top bar, on every page.** Name, Chats, Leads, Tickets, "This demo is open to everyone. Don't enter real details.", and Add key or Remove key. Leads and Tickets show a count in a small badge; the Leads count leaves out unfinished people, and the Tickets count counts open tickets only. Below 1120 px the warning moves to New chat and to an empty chat.

**Chats** opens on a finished sample chat, in three parts:

- **Left:** New chat, then every chat, the one with the latest message first, with its name or phone number, "Lead" or ticket numbers, and the last message. A chat the team has shows "Team" in white on near-black, because someone may be waiting there. Each person has one chat (ADR 0006).
- **Middle:** who it is, the messages, the message box. The visitor is on the right in near-black, the bot on the left in grey, each with a small pointer on the last bubble of a run. Each bubble has its time in India at the bottom right ("2:45 pm"), and a centred chip ("Today", "Yesterday", "Mon, 15 Dec") starts each day. Answer buttons sit under the bot's message. The sample has "Start your own chat"; every other chat has Take over in the same place.
- **Right:** "What the team gets" (the lead or ticket, with "Not given yet" for what is missing, and "Closed 17 Dec" or "Reopened" beside a ticket's category), then "How this reply was made" for the chosen reply: What they wrote, What the bot understood, What the bot did, time and cost, and the LLM calls with their Prompt and Answer. The whole chat's cost and calls stay at the bottom.

Choosing a bot message shows how that reply was made.

The sample chat is read-only, so everyone sees the same example. In place of the message box it says "This is a finished example. Start your own chat to try the bot.", with a "Start your own chat" button. It looks the same with or without a key.

**Taking over a chat** (ADR 0007). Take over turns into Hand back, and a grey bar under the name says "The team has this chat. The bot stays quiet.", then "They are waiting. The bot takes the chat back in 9:41." or "Nobody is waiting for an answer." The bar is grey because taking over is something the team did.

- One page can write for both sides, so "Write as" above the message box switches between The team and the person. It starts on The team, for whoever takes the chat over or opens one the team has. The switch is there only while the team has the chat, and neither side needs a key then.
- Team messages look like the bot's, as both are our side of the chat, with "The team" above the first of a run. How this reply was made says the team answered, with no LLM call.
- If the bot gets the chat back while someone is still writing as the team, their text and the switch stay, and a notice says "The bot has this chat again, so this wasn't sent. Take over to send it." A text for the team can never go out as the person's.
- An open chat looks for news every 3 seconds while the team has it and every 10 otherwise, only while its tab is visible.

**Reading along** (ADR 0008). While the team has the chat, a small box at the top of "What the team gets" says what the LLM is doing with the person's messages:

| When                         | What it says                                                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| All is read                  | "The LLM reads along and saves what they tell you. It can misread, so check it here."                                     |
| New messages                 | "New messages. They are read once it's quiet for 5 seconds.", then "Reading their latest messages…"                       |
| No key                       | "Nothing they write is read or saved: that needs your OpenRouter key." Add key                                            |
| The reading failed           | "Couldn't read their latest messages." and the reason. Try again                                                          |
| Handed back with some unread | The same lines. Without a key: "Some of what they told the team isn't read or saved yet: that needs your OpenRouter key." |

- A missing key and a failure have a red outline. On a phone, the bar under the name then adds "Not reading along", because the box is out of sight there.
- Add key opens the key box above the message box, so the team can keep writing.
- A reading has its own steps in the lower half, "How the LLM read along": What they wrote, What the LLM understood, What was saved. It says "Nothing to save" when there is nothing, "Made no ticket: what's wrong isn't clear yet" for a vague problem, and "Didn't save the email “asha@gmial”: it isn't valid" for a wrong detail. Nothing appears in the chat itself.

**Cards in the chat** are for the visitor, so they never use the team's words:

- **Call request**, "With the sales team", then the six details.
- **Payment problem** (or Login, Recording; "Support request" for Other), "With the support team", and the ticket number. Never the ticket's summary: it is written for the support team and calls the visitor "they".

**Leads, Tickets and New chat share one list.** The group sits in the left margin with a near-black icon and stays in view while its rows scroll. The rows sit in one bordered box, all the same height. A whole row is the link.

| Page              | Groups                                                                                  | Row                                                                                      |
| ----------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Leads             | Each picked call time, Ready to call ("No time picked"), Unfinished ("Details missing") | Initials, name, role and experience, program, phone and email                            |
| Leads, unfinished |                                                                                         | A ring for how many of the six details we have, name, phone, program, "No email or role" |
| Leads, asked      | Asked about a program ("Haven't asked to join")                                         | Initials, name, phone, the program they mentioned last, Nudge                            |
| Tickets           | Login, Recording, Payment, Other; the group with the newest ticket first; then Closed   | Number, problem, who, program and cohort, Close or Reopen                                |
| New chat          | Your own, Try a case, Chat as someone                                                   | Name and one line about it                                                               |

- A row opens the chat at the message behind the lead or ticket. Phone numbers and emails are links.
- On a wide screen the row's arrow has its own column at the right, centred in the row, so no content can push it out. When a row is short of room, the fixed-width columns give way first, so the widest column keeps whole words. A word too long for its column, such as an email, breaks.
- Unfinished lists people who said they want to join a program but haven't given all six details. Only asking about a program doesn't put someone there.
- A lead whose person later asked not to be called shows "Asked not to be called" in place of the phone number. Someone unfinished who asks not to be called leaves Unfinished, because the bot drops the program they wanted.
- A ticket from a number we don't know says "Enrollment not found", and below it what they say they used.
- Close and Reopen change the ticket at once, with no LLM call, and send the person nothing. Closed tickets sit in their own group, newest closed first, with "Closed 17 Dec" on the second line. An open ticket that was closed before shows "Reopened" under its number. When every ticket is closed, the page says "No open tickets. The closed ones are below."
- Unfinished and Asked about a program rows have a Nudge button. It opens a box with the default message, which can be changed, and sending opens their chat with the nudge in it. Someone who can't be nudged keeps the button, which says why: "Enrolled learner", "Asked not to be called", "Said no to a nudge", "Nudge not answered yet", "The team has this chat", "Already a lead for this program". Asked about a program leaves out learners, the sample person, anyone unfinished and anyone with a lead for that program.
- The box has two ways to send. After **Send nudge** the bot answers what they write back. After **Send and take over** the team does, and the 10 minutes start only with their answer.
- In the chat, each nudge has "Nudge from the team" above it, and How this reply was made says the team wrote it, with no LLM call.

**On a phone** (under 800 px) one part shows at a time: the chat, with a back arrow to the list, and a bar under the name ("Lead ready: Meera Iyer", "2 of 6 details") that opens the right-hand part. In lists, the group sits above its rows and the details stack.

## Awkward moments

| Moment                 | What shows                                                                                                                                                                                                                                                 |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No key                 | Everything can be read. The key box takes the place of the message box: "Add your OpenRouter key to chat. Looking around works without one. We keep it encrypted in a cookie for 7 days, never in our database." In the sample chat, only after "Add key". |
| Empty chat             | "You're a new visitor" (or the person's name). "Start with one of these, or type anything." Explore programs, Report a problem                                                                                                                             |
| Bot typing             | Three dots. The message box stays open: "Keep writing, the bot reads it all"                                                                                                                                                                               |
| Reply failed           | The bot says "Sorry, I couldn't reply just now." in a red outline. Under it, the reason and Ask again. No second notice                                                                                                                                    |
| Key out of credit      | Notice above the message box, Use another key, Ask again                                                                                                                                                                                                   |
| Message not sent       | The text stays in the box, with a notice and Try again                                                                                                                                                                                                     |
| Taken over mid-reply   | The dots stop. How this reply was made says "Sent no reply: the team took over"                                                                                                                                                                            |
| Lead or ticket created | The card slides in, and new details are tinted for two seconds on the right                                                                                                                                                                                |
| No leads, no tickets   | "No leads yet. When someone gives all six details, they show up here, ready to call." / "No tickets yet. When a learner reports a problem, the bot creates a ticket and it shows up here." New chat                                                        |

A button that can't be used yet stays focusable and says why: "Write a message first.", "Paste your key first."

## Look

- **Type:** Instrument Sans. 34 page title (28 on a phone), 22 record title, 17 names and groups, 16 messages, 15 details, 13 to 14 small labels. Weights 400, 600, 700. Inputs at least 16, so phones don't zoom.
- **Spacing:** steps of 4. Rows at least 76 high, 91 for tickets. Corners 8 for buttons and inputs, 12 for cards and icons, 14 for bubbles and lists.
- **Motion:** a new card rises 8 px in 0.35 s, new details fade from the tint in 2 s, hovers take 0.12 s. None of it with reduced motion.

| Colour           | Value                  | Used for                                           | Contrast on its background    |
| ---------------- | ---------------------- | -------------------------------------------------- | ----------------------------- |
| Ink              | `#1b1c1f`              | Text, main buttons, visitor's bubbles, group icons | 17.0                          |
| Grey text        | `#5f6268`              | Labels, second lines                               | 6.1 on white, 5.4 on a bubble |
| Plum on its tint | `#6a2c58` on `#f4ebf1` | What the bot did or saved                          | 8.5                           |
| Red              | `#9c2f1c`              | Errors, "Asked not to be called"                   | 7.4                           |
| Bubble           | `#f1f1ed`              | Bot's messages                                     |                               |
| Line             | `#e6e6e3`              | Dividers and boxes                                 |                               |
| Control border   | `#8c8f93`              | Inputs, buttons, arrows                            | 3.2                           |

## Parts

Buttons, inputs and tooltips come from shadcn/ui, copied into the project and restyled to the values above. The messages, cards and lists are our own.

## Keyboard and screen readers

Checked against WCAG 2.1 AA on every screen at 1280, 390 and 320 px with axe, plus the tab order. No violations are left. Not yet tried with a real screen reader.

- **Bot messages are text, with a separate button over them** ("How reply 2 was made"). A button's own label would be read in place of the message.
- **List rows:** the link is the name or the problem, stretched over the row. Phone and email links sit above it.
- "Skip to the messages" comes first on Chats, because the chat list is long.
- The messages are a log that announces new ones; "The bot is typing" is a status; a failed reply is an alert. Only add a message to the log, never redraw it.
- The takeover bar's first line is a status, so taking over and handing back are read out. The time left is a timer, which isn't read out every second.
- The box about reading along announces problems only, not every reading. After Try again, focus moves to its text, because the button goes.
- "Write as" is a group of two radio buttons: Tab reaches it, the arrow keys switch it.
- After sending, focus stays in the message box. After adding a key, it goes to the message box, or in the sample chat to "Start your own chat". After removing the key, it goes to the key box, or in the sample chat stays on "Add key".
- The reason for a button that can't be used is linked to it only while it can't.
- Links and small buttons are at least 24 px high. The back arrow is 40 by 44.
