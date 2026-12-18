# Voter codes QA

How the backend hands out, resends and refuses a voter's one-time code (email or SMS) and what the voter reads at
each refusal. With the backend's defaults a code lives 15 minutes, a destination gets at most one send per 60
seconds, one code takes 5 wrong attempts and 3 resends (a repeated "Continue" counts as one), and a member gets at
most 15 sends per vote in a rolling 24 hours, with a wait that grows after the first sends. See
[README.md](README.md) for environments and how to run it.

## What you need

- A published vote with "Member Number" plus a code by "Email" (voting.md V1), a member **M1** whose inbox you can
  read, and for O7 and O9 a member each, **M2** and **M3**, with no codes sent on this vote in the last 24 hours (O1-O6
  spend about 13 of M1's 15). An SMS vote with a test-prefix member (voting.md V4) for O8.
- A second browser profile (or a private window) for the voter, signed out, with the browser's network log open:
  each refusal's JSON `code` is in the response of the `auth/0`, `auth/1` or `auth/resend` request.
- A clock: several cases wait out the 60-second cooldown or the 15-minute lifetime.

Each case starts from a fresh voter session on the vote's public link unless it says otherwise, at least 60 seconds
after the previous case's last email: an earlier identify gives `40103`. No countdown shows right after identifying,
so wait 60 seconds before a first "Send it again"; sooner gives `40103` and starts the countdown.

## Cases

**O1. A repeated "Continue" reuses the code.** `full` Identify as M1, go back and identify again within 60 seconds:
no second email. After 60 seconds, go back and identify again: a second email arrives with the same code. Only then
type it: it leads to the ballot (a used code is spent, so an identify after it sends a new one).

**O2. A wrong code.** `full` Identify as M1 and type a wrong code: `40104`, "The code is not correct. Check the
digits and try again."; the right code then still leads to the ballot.

**O3. Too many wrong codes.** `full` Identify as M1 and type 5 wrong codes: the fifth gives `40105`, "Too many wrong
codes. Go back and identify again to get a new one.", and the right code is refused too. "Send it again" gives `40106`,
"This code has expired. Start over to get a new one.", and sends nothing. "Back" and identifying again after 60 seconds
sends a new code that leads to the ballot (sooner gives `40103`: a locked code keeps the cooldown).

**O4. Resends spent.** `full` Identify as M1, wait 60 seconds and press "Send it again" three times, each once its
countdown ends ("You can ask for it again in `<n>` seconds.", 60 seconds each): each email carries the same code. A
fourth gives `40017`, "You can't request more codes for this attempt. Start over to get a new one." "Back" and
identifying within 2 minutes of the last email gives `40103`, "Please wait `<n>` seconds before asking for it
again." (minutes for longer waits); once it passes, a new code arrives. The earlier code, still within its 15
minutes, gives `40104` like any wrong code, and the new one leads to the ballot.

**O5. An expired code.** `full` Identify as M1 and wait 16 minutes: the code gives `40106`, "This code has expired.
Start over to get a new one." "Back" and identifying again sends a new code; do not type it yet.

**O6. A code from an earlier, expired email.** `full` Continuing O5: the expired code from O5's first email gives
`40107`, "That code is from an earlier message and has expired. Use the code in the latest one." The latest code
leads to the ballot.

**O7. The send wait grows.** `full` As M2, request codes as soon as each wait allows: "Send it again" up to its 3
resends, then "Back" and identifying again for a new code. The first three sends wait only the 60-second cooldown, the
fourth is followed by 2 minutes, then 4, doubling up to an hour (the ninth send, over an hour in). From the eighth send
the wait outlives the code: once a code is older than 15 minutes, "Send it again" gives `40106`, "This code has expired.
Start over to get a new one.", so the next send comes from "Back" and identifying again. An early "Send it again" on a
live code gives `40103` with the remaining wait in `coolDownTime` (milliseconds), counted down under the link. An early
identify once the code's resends are spent or it has expired gives `40103` too, shown as on O4's identify: "Please wait
`<n>` minutes before asking for it again.", with no countdown. An early identify while the code still has resends sends
nothing and refuses nothing.

**O8. The same rules by SMS.** `full` Not on LTS. On the SMS vote, run O2 for the test-prefix member: no SMS is sent
and the code is the number's last 6 digits. O1 can't fail there, since every code for the number is the same.

**O9. The daily ceiling.** `full` Only on a DEV deploy with `VOCDONI_CSPMAXDAILYSENDS=3`. Identify as M3 and press
"Send it again" each time its countdown ends: the third press gives `40017` with `retryAfter` in the response's
`data`, and the voter reads "Too many attempts. Please try again in `<n>` hours." An identify at the ceiling sends
nothing while the code is still usable, so the check goes through "Send it again".
