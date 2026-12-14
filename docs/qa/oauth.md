# Google sign-in QA

Google sign-in runs through the backend: the app asks the API to start the flow, Google returns to
`<API>/oauth/google/callback`, and the API sends the browser to `<app>/account/oauth/callback` with a one-time
code the app exchanges for a session. The rules (when an existing account is linked automatically, what
blocks it) are saas-backend's, in its Google OIDC design spec; this checklist checks that a real browser and
the real Google reach each of them. `<app>` and `<API>` are the app and API URLs of the environment under test.
Cases tagged `smoke` run after every deploy to STG or LTS; the `full` ones per release, or on DEV when a change
touches Google sign-in.

## What you need

- Google account **A**: Gmail or Google Workspace (Workspace accounts carry the `hd` claim). Its email has no
  account in the environment when the run starts.
- Google account **B**: another Google account with a different email.
- A mailbox you can read for A's email (codes and notices are sent there).
- Someone with database access to the environment, to erase A with saas-backend's `cmd/userdel` (G11, G12,
  Cleanup). The app's "Delete my account" only points to support.

A person types every credential (Google login, passwords, codes). An agent may click accounts already signed in
on Google's account chooser.

Cases run in order: each starts from the state the previous one left. Only G0 needs no person.

## Cases

**G0. The API is configured** `smoke` (no browser). The response holds a Google URL whose `redirect_uri` is
`<API>/oauth/google/callback`, with `code_challenge_method=S256` and `scope=openid email profile`; a 503
(code 50305) means the environment has no Google client configured.

```sh
curl -s -X POST <API>/oauth/google/start -H 'Content-Type: application/json' \
  -d "{\"codeChallenge\":\"$(head -c32 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=' | cut -c1-43)\"}"
```

**G1. Sign up with Google.** `full` Sign-in page → "Sign in with Google" → pick A. You land signed in, as a new
account. In Account, "Password" offers "Set a password" and "Connect accounts" offers "Unlink Google".

**G2. The only sign-in method cannot be unlinked.** `full` Account → "Unlink Google" → confirm. Error toast "Failed to
unlink provider"; Google stays linked.

**G3. First password from Account.** `full` Account → "Set a password". A code arrives by email; enter it with a new
password. Back in Account, "Password" now offers "Change password".

**G4. Unlink.** `full` Account → "Unlink Google" → confirm. Toast "Provider unlinked successfully"; the button
becomes "Link Google account". An email "Google sign-in was removed from your Vocdoni account" arrives.

**G5. An unlinked provider is not linked back by sign-in.** `full` Log out → "Sign in with Google" → pick A. Error
toast "Google sign-in failed": the account exists, sign in with the password and link Google from Account.

**G6. Link from Account.** `full` Sign in with A's email and password → Account → "Link Google account" → pick A.
Toast "Provider linked successfully"; you are back in Account with "Unlink Google". An email "Google sign-in was
added to your Vocdoni account" arrives.

**G7. Sign in with Google.** `smoke` Log out → "Sign in with Google" → pick A (in a smoke run, any account
with Google linked). You land signed in, with no toast.

**G8. Linking needs the same email.** `full` Unlink Google (G4) → "Link Google account" → pick B. Error toast that
the Google account uses a different email; Google stays unlinked.

**G9. Cancel at Google.** `full` Log out → "Sign in with Google" → "Cancel" on Google's consent screen. Google skips
that screen for an account that already approved the app and its chooser has no "Cancel", so either remove the
app at https://myaccount.google.com/connections first, or copy `state` from Google's URL and open
`<API>/oauth/google/callback?error=access_denied&state=<state>` (the same request Google sends on cancel). Back
on the sign-in page with "Google sign-in was cancelled."

**G10. Revisiting the callback.** `smoke` Signed out, open `<app>/en/account/oauth/callback`: error toast that the
sign-in took too long, then the sign-in page. Signed in, the same URL goes to the dashboard silently.

**G11. Automatic link of an existing account.** `full` Erase A with `cmd/userdel -email <A>`. Sign up
again with A's email and a password (the email code verifies it). Log out → "Sign in with Google" → pick A.
You land signed in with the toast "Google is now linked to your existing account", and the email "Google
sign-in was added to your Vocdoni account" arrives.

**G12. Forgotten password of a Google-only account.** `full` Erase A again, sign up with Google (G1), log out →
"Forgot your password?" with A's email. A reset email arrives; setting a password from it lands on the sign-in
page, and signing in with A's email and that password works: the reset doubles as the first password for
accounts that never had one.

**G13. Retired sign-in endpoints** `smoke` (no browser; once saas-backend serves only the OIDC flow). Both answer
410 with code 40188.

```sh
curl -s -o /dev/null -w '%{http_code}\n' -X POST <API>/oauth/login
curl -s -o /dev/null -w '%{http_code}\n' -X POST <API>/auth/oauth
```

## Cleanup

Erase A (and B, if it signed up) with `cmd/userdel -email <email>`, and remove the app from both Google
accounts at https://myaccount.google.com/connections if you want the next run to see Google's consent screen.
