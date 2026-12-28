# Two-factor authentication QA

The account's second factors (authenticator app, passkeys, recovery codes), the second step at sign-in, the step-up
before sensitive changes, organizations that require two-factor authentication, and the staff reset. See
[README.md](README.md) for environments and how to run it.

## What you need

- An environment whose API has the MFA configuration set (`VOCDONI_MFAKEYS`, `VOCDONI_MFAKEYID`,
  `VOCDONI_WEBAUTHNRPID`, `VOCDONI_WEBAUTHNORIGINS`; vocdoni-infra#207). Without it the Security section is hidden.
- Account **A**, an admin of its own organization, signed in with a password, with no second factor yet. Its account
  language set to one other than English, to check the notice emails.
- Account **B**, a member of A's organization with no second factor, and a Google account linked to A for M5.
- A phone with an authenticator app (Google Authenticator, 1Password, Aegis...) and a device with a passkey
  (platform authenticator or security key).
- For M9: someone with database access to the environment, to run saas-backend's `cmd/mfareset`.

Cases run in order: each starts from the state the previous one left.

All cases are `full` until every STG and LTS deploy has the MFA configuration; then M1-M2 become `smoke`.

## Cases

**M1. Set up the authenticator app.** `full` As A, user menu → "User settings" → Security → Authenticator app →
"Set up". Scan the QR code with the app (or type the setup key) and enter its code. The dialog "Save your recovery
codes" lists 10 codes; "Done" stays disabled until "I saved these codes" is ticked, and copy and download both give
the same codes. The row reads "On" and an email "A second sign-in step was added" reaches A in A's language.

**M2. Sign in with the code, then with a recovery code.** `full` Log out and sign in with A's password: the page
asks for the code; the app's code lands in the dashboard. Log out again, "Use a recovery code", enter one of M1's
codes: a warning says how many codes are left, an email "A recovery code was used" arrives, and the same code
fails the next time.

**M3. Add a passkey and sign in with it.** `full` Security → "Add a passkey", give it a name, confirm on the device.
It is listed with its name, date added and "Last used: never". Log out: "Sign in with a passkey" signs in without a
password (the "Last used" pill moves to it), and a password sign-in now offers "Use a passkey" as second step.
Passkeys cannot be renamed: the API has no route for it.

**M4. Remove a passkey and regenerate recovery codes.** `full` Remove the passkey of M3 (confirm): it disappears and
an email "A second sign-in step was removed" arrives. "Generate new codes" → confirm shows a new set once; an old
code no longer signs in.

**M5. Google sign-in asks for the factor.** `full` Log out, sign in with Google as A: after Google, the page asks for
the second step, and the code from the app finishes the sign-in.

**M6. Step-up before a sensitive change.** `full` Sign in, wait more than 10 minutes, then change the password (or
create an API key, or unlink Google). A dialog "Confirm it is you" asks for the code; after it, the change goes
through without starting again. Closing the dialog cancels the change with no error toast.

**M7. Throttle and the failed attempt email.** `full` Log out, sign in with A's password and enter wrong codes until
the page says "Too many attempts. Try again in N min." An email "Someone failed the second sign-in step" reaches A
in A's language. Sign in after the wait with a right code.

**M8. Organization requires two-factor authentication.** `full` As A, Settings → organization details →
"Require two-factor authentication for all members": the confirmation says how many members have no second factor
(B at least). Confirm and verify if asked. In Team, A shows "2FA on" and B does not. Sign in as B: the dashboard
shows "Two-factor authentication required" with "Set up two-factor authentication", which opens B's account page;
after B sets up the app, the dashboard opens. If B was also signed in on a second browser before that, reloading
there shows "Verify to continue", and the code unlocks it. While blocked, B's organization switcher marks the
organization "2FA required". With the requirement on, removing B's only factor is refused with "An organization you
belong to requires two-factor authentication".

**M9. Staff reset.** `full` Run `cmd/mfareset --user-id <A's id> --actor <you> --ticket <ref> --reason <text>`
(add `--dry-run` first to read the plan). A gets "Your sign-in methods were reset by support", signs in with the
password alone, and Security shows no factor.

## Cleanup

Turn the organization requirement off (M8), remove the remaining factors of A and B, and delete passkeys from the
devices. Erase accounts made only for this run with saas-backend's `cmd/userdel` (README).
