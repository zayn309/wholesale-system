---
name: requirements-log
description: How to run requirements conversations with the user for this project and keep docs/requirements.md current. Use whenever the user describes how the wholesaler operates, answers an open question, or makes a product decision.
---

# Requirements log

The user is collecting requirements from the wholesaler (the client) and passing them on in chat, often in short messages and sometimes mixing in Arabic terms.

## While talking
- Repeat the flow back as a short numbered list so the user can spot mistakes.
- Ask **one or two questions at a time**, and the most important one first. Don't send long questionnaires.
- If the wording is unclear (for example "dices the money difference"), say how you read it and ask the user to confirm.
- When the user hedges ("I think", "I guess"), record the answer as 🟡 provisional, not ✅.
- If a new fact affects stock, money or the audit trail, point that out.

## Updating the doc
After each answer, edit `docs/requirements.md`:
- Put the fact in the right section with ✅ or 🟡.
- Move answered ❓ items out of *Open questions*, and add any new questions you find.
- Add product or technical choices to the *Decisions log* with today's date.
- Keep wording short. Use the client's Arabic term in parentheses where it helps, e.g. cashier (الخزنة).

Don't commit the doc after every edit. Commit when the user asks, or at the end of a working session if they agree.
