# Open questions QA

A vote can start with its questions paused, so the admin opens and closes them from the vote's page, one by one, in
groups or all at once; the voter's page follows them live. Each question can also be restricted to part of the
census, so a voter sees only the questions they may vote on. Per-question eligibility has no UI yet (#2233): the
cases set it through the API. See [README.md](README.md) for environments and how to run it.

## What you need

- An organization admin account and a group of 4 members (**M1**-**M4**) with emails you can read and member
  numbers (census.md C3, C7), so the votes are free.
- A second browser profile (or a private window) for the voters, signed out.
- For the API calls: the API base URL (README, Environments) as `API`, and the admin's session token as `TOKEN`
  (`localStorage.getItem('auth.token')` in the app's browser console). The person running the checklist copies the
  token and runs the `curl` calls; an agent never types it. The vote's id is in its page URL; the question and member
  ids are the `id` fields of `GET <API>/processes/<processId>` and of the memberbase page's `members` request, both
  in the browser's network log.

```sh
# restrict a question to the listed members; an empty list opens it to the whole census again
curl -s -X PUT "$API/processes/$PROCESS/questions/$QUESTION/census" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"memberIds":["<M1 id>","<M2 id>","<M3 id>"]}'
```

Cases run in order: each starts from the state the previous one left.

## Cases

**Q1. Publish with paused questions.** `full` Create a vote over the group with 4 single-choice questions → on
the "How voters see the questions" card, "Change" → "How are the questions shown?": "One per screen", "Who opens
the questions?": "I open them" → "Save" → the summary reads "Questions open: When I open them" → set up voter
authentication (voting.md V1) → "Publish". Once started, the vote's page says "No question is open yet" and "Open
the first question to start the vote."; a voter who identifies as M1 lands on the vote's summary, with its
questions not open yet ("No question is open right now" shows only with "All on one screen").

**Q2. Restrict a question.** `full` Restrict question 3 to M1-M3 with the call above: the response's `eligible` is
3. M4 identifies and lands on the summary, which lists questions 1, 2 and 4; question 3 appears nowhere. M4 opens
one with "View question". On a wide window the rail lists questions 1, 2 and 4 (agenda numbers); on a narrow one
the strip counts 3 questions ("Question `<n>` of 3", wording in #2232). They never show together.

**Q3. Open one question.** `full` Identify as M1 again in the voters' profile. On the vote's page, question 1's
"Open". Without reloading, question 1's block on M1's summary turns open, with a "Vote" button; M1 votes on it and
its state reads as voted. The vote's page counts question 1 over the members who have identified so far, never over the
census: with only M1 in, "The only participant has voted" and "No abstention". Its "Turnout" card counts them over the
census: 1 has taken part, 3 have not yet.

**Q4. Open all.** `full` "Open all" while M1's page is on the live view: M1 stays there, question 1 still shows as
voted, and questions 2-4 are open to vote. M1 votes on question 3.

**Q5. A restriction refused.** `full` Restrict question 3 to M2-M3, leaving out M1, who voted on it: 409 with code
40173 ("member has already been signed for in an ongoing process") and M1's id in `data.signedMemberIds`; the
restriction stays as it was.

**Q6. Eligibility changes mid-vote.** `full` M3 opens question 3's ballot without casting. Restrict question 3 to
M1-M2: accepted, since M3 has not voted on it. M3 casts: question 3 drops out of M3's questions and the page moves
to the next question M3 can vote on, or to the summary, with no message (#2251: the voter should be told).
Voting on the rest goes through.

**Q7. Per-question turnout and closing.** `full` The vote's page shows question 3's votes over its eligible
members who have identified (at most 2 after Q6), the others over everyone who has. Closed, a question keeps the count
it had: "It had `<n>` participants when it closed." in its details, whoever identifies later. A question's "Close" asks "Close question `<n>`?"
with its vote count; "Close question `<n>`" closes it for good. Closing the last open question warns "This is the
last question: closing it closes the vote too." The results match the votes cast.

**Q8. Questions on one screen.** `full` Publish a second vote like Q1's with "All on one screen", open questions 1
and 2 together, and identify as M2: both show under "Questions open together." and one cast sends both answers,
with no sending screen (questions opened by hand skip it). Then publish a third vote with 2 questions,
"Automatically" and "All on one screen"; M2 answers both and casts: the sending screen reads "Sending the 2
answers" and "Confirming they arrived". It reads "Sending the answer" until #2231 is fixed.

**Q9. A voter eligible for nothing.** `full` Publish a one-question vote with "Automatically", restrict its
question to M1-M3 before anyone votes, and identify as M4: "You're not entitled to take part in this vote", with
"Think it's a mistake?" pointing to the organization.

## Cleanup

End every vote made for the run (voting.md V11).
