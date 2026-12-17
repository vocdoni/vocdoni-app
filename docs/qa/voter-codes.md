# Voter codes QA

How the backend hands out, resends and refuses a voter's one-time code (email or SMS) and what the voter reads at
each refusal. With the backend's defaults a code lives 15 minutes, a destination gets at most one send per 60
seconds, one code takes 5 wrong attempts and 3 resends (a repeated "Continue" counts as one), and a member gets at
most 15 sends per vote in a rolling 24 hours, with a wait that grows after the first sends. See
[README.md](README.md) for environments and how to run it.

## What you need

- A published vote with "Member Number" plus a code by "Email" (voting.md V1) and a member **M1** whose inbox you
  can read; an SMS vote with a test-prefix member (voting.md V4) for O8.
- A second browser profile (or a private window) for the voter, signed out, with the browser's network log open:
  each refusal's JSON `code` is in the response of the `auth/0`, `auth/1` or `auth/resend` request.
- A clock: several cases wait out the 60-second cooldown or the 15-minute lifetime.

Each case starts from a fresh voter session on the vote's public link unless it says otherwise.

## Cases

**O1. A repeated "Continue" reuses the code.** `full` Identify as M1, go back and identify again within 60 seconds:
no second email, and the first email's code leads to the ballot. Again after 60 seconds: a second email arrives with
the same code.

**O2. A wrong code.** `full` Identify as M1 and type a wrong code: `40104`, "The code is not correct. Check the
digits and try again."; the right code then still leads to the ballot.

**O3. Too many wrong codes.** `full` Identify as M1 and type 5 wrong codes: the fifth gives `40105`, "Too many wrong
codes. Go back and identify again to get a new one.", and the right code is refused too. "Send it again" gives
`40106`, "This code has expired. Start over to get a new one." "Back" and identifying again (once the wait allows,
which failed attempts lengthen) sends a new code that leads to the ballot.

**O4. Resends spent.** `full` Identify as M1 and press "Send it again" three times, each once its countdown ends ("You
can ask for it again in `<n>` seconds.", or minutes over one: 60 seconds, then 2 minutes before the third): each email
carries the same code. A fourth gives `40017`, "You can't request more codes for this attempt. Start over to get a new
one." "Back" and identifying within the wait gives `40103`, "Please wait `<n>` seconds before asking for another code."
(minutes or hours for longer waits); once it passes, a new code arrives. The earlier code, still within its 15 minutes,
gives `40104` like any wrong code, and the new one leads to the ballot.

**O5. An expired code.** `full` Identify as M1 and wait 16 minutes: the code gives `40106`, "This code has expired.
Start over to get a new one." "Back" and identifying again sends a new code that leads to the ballot.

**O6. A code from an earlier, expired email.** `full` After O5, identify again: the expired code from O5's first
email gives `40107`, "That code is from an earlier message and has expired. Use the code in the latest one." The
latest code leads to the ballot.

**O7. The send wait grows.** `full` Request codes for M1 ("Send it again", or "Back" and identifying again once the
resends are spent) as soon as each wait allows: the first three sends wait 60 seconds, the next waits 2 minutes,
then 4, doubling up to an hour. An early identify gives `40103` with the remaining wait in `coolDownTime`
(milliseconds).

**O8. The same rules by SMS.** `full` Not on LTS. On the SMS vote, run O1 and O2 for the test-prefix member: no SMS
is sent and the code is the number's last 6 digits.

**O9. The daily ceiling.** `full` Only on a DEV deploy with `VOCDONI_CSPMAXDAILYSENDS=3`. Request codes for M1
until a request gives `40017` with `retryAfter` in the response's `data`: the voter reads "Too many attempts. Please
try again in `<n>` hours." (or minutes).
