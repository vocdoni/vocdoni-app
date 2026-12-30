# Voting QA

An admin creates a vote over a group, chooses how voters identify themselves, and publishes it; voters identify on
the public vote page, with a one-time code by email or SMS or a member password when the vote asks for one, and
cast. Each question is its own on-chain election, so a cast can record some answers and not others. See
[README.md](README.md) for environments and how to run it, and [payg.md](payg.md) for paying a vote.

## What you need

- An organization admin account and a census of 25 members or fewer (census.md C3, C7), so the votes are free:
  two members (**M1**, **M2**) with emails you can read, member numbers, and a phone under an SMS test prefix
  outside LTS (README).
- Every member of the group has an email, a valid phone and a password of 6+ characters with a letter and a number
  (import them with `phone` and `password` columns; leave out census.md's row with an invalid phone). The sign-in
  settings refuse to save while any census member lacks a field they ask for, so V4 and V5 need it.
- A second browser profile (or a private window) for the voter, signed out.
- A viewer of the organization for V13 (auth.md A10).

Cases run in order: each starts from the state the previous one left.

## Cases

**V1. Create and publish a vote.** `smoke` Memberbase → the census in the rail → "Create a vote with this census" →
a title and one single-choice question → "Configure Voter Authentication" → "Member Number" plus a one-time code by
"Email" → "Save" ("Sign-in settings saved") → "Publish". The review shows "Cost: €0.00"; "Publish" goes through
"Publishing the vote…" and "Vote published" to the vote's page (#1531).

**V2. Vote with an email code.** `smoke` As the voter, open the vote's public link → M1's member number, M1's email
under "Email" and the terms checkbox → "Continue" (an empty field gives "Fill in this field.", the unticked box "Accept
the terms to continue."). Under "Enter the code we sent you", a wrong code gives "The code is not correct. Check the
digits and try again.". From the first send, "Send it again" counts down a minute ("You can ask for it again in `<n>`
seconds.") and does nothing until it ends; then it gives "We've sent your code again." and an email with the same code,
which leads to the ballot. On LTS, until its backend has `40104`, a wrong code gives "The code is not valid or has
expired. Check it or start over to get a new one." and "Send it again" shows no countdown. Cast: "We're recording your
vote" ends on "Vote cast. Thank you." with the receipt codes; a cast that needs retrying says so on that screen and
never ends silently (#1531; regression, #1720).

**V3. Details not in the census, and a second vote.** `full` A member number nobody has gives "We found no one with
these details in this vote's census. Check them and try again." Identifying again as M1 shows "You have already
voted" ("Your vote was already authorized" on an anonymous vote) and no ballot.

**V4. Vote with an SMS code.** `full` Not on LTS. Publish a vote over the group whose sign-in settings send the
code by "SMS" (it is paid: see payg.md P7). Identify as M2: no SMS is sent to a test-prefix number and its last 6
digits are the code, which leads to the ballot.

**V5. Vote with a member password.** `full` In a new vote's sign-in settings, a password alone is refused ("A
password alone cannot identify voters…"); use "Member Number" plus the password and identify as M2. A wrong
password gives "We couldn't verify your identity. Check your credentials and your password and try again."; the
right one leads to the ballot.

**V6. Weighted voting.** `full` Give M1 a "Voting power (Weight)" of 3 and M2 of 1, and publish a vote with "Voting
power" set to "Weighted by voting power" (the review's "Vote weight" reads "Weighted"). M1's ballot says "Your vote
counts 3. Once cast, it can't be changed."; after M1 and M2 vote, the results count 3 and 1 weighted votes (#1531).

**V7. Credentials edited during a live vote.** `full` While V1's vote is open, change a non-voter's member number
in the memberbase. The old number gives the census mismatch message of V3; the new one identifies and votes
(#1531).

**V8. Member deleted during a live vote.** `full` Delete another non-voter from the memberbase, then identify with
their details. The voter gets the same census mismatch message as V3, never "We could not identify you. Try again
in a moment." (regression, #1531).

**V9. Member added to a live vote.** `full` Add a new member to the memberbase, select them → "Add to census" →
V1's vote → confirm. Toast "1 member added to the census", and that member identifies and votes.

**V10. Multiple choice limits.** `full` In the editor, a multiple choice question's selection limits offer no
minimum below 1; set them from 1 to 2. As a voter, choosing a single option is accepted and cast (regression,
#1395).

**V11. Results while the vote runs, and ending it.** `full` Publish a vote with "Live results" and the "Show the
results to voters" switch on, and keep its page open while a voter casts in the other browser: the count and
turnout update without reloading (regression, #1720, #1609). "End now" → the "End the vote now?" dialog → "End
now": the vote shows as ended with its final results, the "CSV" button of "Results in CSV" and the "PDF" button of
"Final report in PDF" download them, and the voter page offers "Show the results".

**V12. Managing from the organization's public page.** `full` Signed in as the admin, the vote's card on the
organization's public page (`<app>/en/organization/<address>`) shows a settings button ("Manage in dashboard") that
opens the vote in the dashboard; the signed-out voter does not see it (regression, #1720).

**V13. A viewer cannot publish.** `full` As a viewer, try to publish a draft. An error explains the refusal; a
spinner that stops silently is a fail (regression, #1395).

**V14. A question closes while the voter casts.** `full` Publish a vote with two questions, "All on one screen" and
"I open them"; open both. The voter answers both; close question 2 from the dashboard (on another device, so the
voter's window keeps focus) and cast within a few seconds. The cast records question 1 and the receipt warns that
question 2 closed (regression, #2093). The voter page rechecks the vote every 10 s and when its window regains
focus; once it has seen question 2 closed it shows no warning, so a late cast or a refocus means running it again.

**V15. A vote waits for its keys.** `full` Publish a vote whose "Result visibility" is "Hidden until the end" and open
the voter's page at once, before its encryption keys are published (the window is short: if the keys are there already
there is nothing to see, and the case passes). Each open question says "The ballot for this question is still being
prepared: you can vote in a moment, without reloading the page.", and "Vote" stays off with an answer chosen. Within
about 30 seconds the line goes and "Vote" turns on, with the answer kept and no reload.

## Cleanup

End the votes left open (V11's steps). Delete the members and groups as in [census.md](census.md) cleanup.
