# Program chat bot

A chat bot that turns people interested in a program into leads, and problems into support tickets.

## People

**Contact**:
A person we can chat with, identified by their phone number.
_Avoid_: User, customer

**Profile**:
What we know about a contact as a person: name, email, years of experience and current role.
_Avoid_: Details, context

**Enrolled learner**:
A contact who has paid for a program and been placed in a cohort, according to their contact record. Saying so in a chat doesn't make someone enrolled.
_Avoid_: Student, member

**Visitor**:
A contact who isn't enrolled, even if they have chatted before.
_Avoid_: Prospect, guest

## Programs

**Program**:
A course people can enroll in, such as Data Analytics.
_Avoid_: Course, product

**Cohort**:
One numbered group of learners taking a program together, such as Data Analytics, Cohort 12.
_Avoid_: Batch, class

## Chats and results

**Conversation**:
A contact's one chat with us, like a WhatsApp chat. Every visit, nudge and team message goes into it, so it holds everything they, the bot and the team have said.
_Avoid_: Session, thread

**Context**:
What a conversation is about right now: the program the contact wants or the issue they have.
_Avoid_: State, profile

**Lead**:
A contact's interest in one program, with a complete profile, ready for the sales team to call.
_Avoid_: Enquiry, signup

**Ticket**:
One issue raised in a conversation, for the support team to follow up.
_Avoid_: Complaint, case

**Closed ticket**:
A ticket the support team has finished with. Closing it sends the person nothing; it says the team is done, not that the problem is solved.
_Avoid_: Resolved, solved, done

**Reopened ticket**:
A closed ticket that is open again, because the person brought a new fact about it or the team opened it again.
_Avoid_: Revived, escalated

**Nudge**:
A message the team writes to a visitor who asked about a program, about that program, posted in their conversation. Someone on the team sends each one; nothing is sent on a timer.
_Avoid_: Follow-up, reminder, campaign

**Takeover**:
The time in which the team has a conversation and the bot sends nothing in it. It ends with a handback, or when a message from the person has waited 10 minutes for the team.
_Avoid_: Admin mode, escalation, pause

**Handback**:
Someone on the team giving the conversation back to the bot, which then answers whatever the team left unanswered.
_Avoid_: Release, resume

**Team message**:
A message someone on the team writes in a conversation, sent as written: a nudge, or anything they say during a takeover.
_Avoid_: Admin message, agent reply

**Read-along**:
The LLM reading what a person tells the team, so that their details, leads, tickets and wishes are saved. It sends the person nothing.
_Avoid_: Recording (on screen that is a kind of ticket), background worker, monitoring

**Decision log**:
The record of what the LLM understood from a message, what was saved or sent, and what that cost.
_Avoid_: Trace, audit log
