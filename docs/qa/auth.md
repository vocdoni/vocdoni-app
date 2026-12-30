# Password sign-in QA

Accounts with an email and a password: sign-up with an emailed code, sign-in, the forgotten and changed password,
logout, and joining an organization through a team invitation. Google sign-in has its own checklist,
[oauth.md](oauth.md). See [README.md](README.md) for environments and how to run it.

## What you need

- Mailbox **A**, with no account in the environment when the run starts. A becomes an organization admin.
- Mailbox **D**, with no account: it signs up and is left unverified for a while.
- Mailboxes **B** and **C** for invitations: B has no account, C has a verified account in no organization.
- For the `smoke` cases alone: an existing test account and its password instead, or A1-A2 run first.

Cases run in order: each starts from the state the previous one left.

## Cases

**A1. Sign up with a password.** `full` Sign-in page → "Sign up" → first name, last name, A's email, a password
of 8+ characters, accept the terms → "Create my account". A 6-character code (hex, often with letters) reaches A:
a wrong one gives the error toast "The code you entered is incorrect. Please try again.", the right one the toast
"Email verified successfully" and the organization form.

**A2. Create the organization.** `full` Continuing as A, fill the organization form → "Create organization". Toast
"Organization created successfully" and you land in the dashboard; the button never spins and leaves you on the
form (regression, #1397).

**A3. Signing in before verifying.** `full` Log out, sign up with D, leave the code unused, and sign in with D's
email and password. The page asks for the verification code instead of signing in (with the toast "Verification
code resent!" if the first code expired); entering it verifies D and opens the organization form: "Do it later",
then log out.

**A4. Sign in with a password.** `smoke` Sign in as A (or the QA account) → "Log In". You land in the
dashboard of your organization.

**A5. Wrong password.** `smoke` Log out, sign in with the right email and a wrong password. An alert
inside the form says "Wrong email or password", stays until you edit a field, and the button returns to normal; a
silent spinner is a fail (regression, #1531).

**A6. Log out, and come back to the page you wanted.** `smoke` Signed in, user menu → "Logout": you are signed out.
Open `<app>/en/admin/memberbase` directly: you get the sign-in page, and signing in takes you to the memberbase,
not the dashboard home.

**A7. Forgotten password.** `full` Signed out, sign-in page → "Forgot your password?" → A's email → "Email password
reset link". Toast "Recovery email sent" and a reset form; open the emailed link in the same signed-out browser
(it must not bounce to the dashboard: regression, #1531), set a new password → "Reset Password". Toast "Password
reset successful", and the new password signs in.

**A8. Change the password.** `full` User menu → "User settings" → the edit button beside "Password" → "Change
password". A wrong current password gives "Failed to update password"; the right one and a new password →
"Save Password" give "Password updated successfully", and only the new password signs in afterwards.

**A9. Invite someone without an account.** `full` As A, Settings → "Team" → "Add team member" → B's email, role
manager → "Send invitation". Toast "Invitation sent successfully!" with "Email sent to `<B>`", and B is listed as
"Invitation Pending". B's emailed link opens "Create your account"; signing up there needs no email code and ends
on the sign-in page, and B signs in to A's organization.

**A10. Invite an existing account.** `full` Invite C as viewer. C's link shows the toast "Invitation accepted" with
"You can now sign in"; once signed in, C sees A's organization (user menu → "Switch organization" if C has more
than one) with read-only access.

**A11. Resend and cancel an invitation.** `full` Invite a fresh address, then from its row "Resend Invitation":
toast "Invitation resent to `<email>` successfully". "Cancel Invitation" → confirm: toast "Invitation cancelled
successfully", the row disappears, and the emailed link no longer joins the organization.

**A12. Admin and manager limit.** `full` Invite admins or managers until the organization holds 5, pending
invitations included. In the next invitation the role field disables the admin and manager options and its helper
text reads "This organization already has 5 admins and managers, pending invitations included…"; a viewer
invitation still goes through.

**A13. The API accepts the SDK's client header.** `smoke` Run
`curl -si -X OPTIONS <API>/info -H 'Origin: https://example.com' -H 'Access-Control-Request-Method: GET' -H 'Access-Control-Request-Headers: x-vocdoni-client'`.
`Access-Control-Allow-Headers` contains `X-Vocdoni-Client`. Without it a browser refuses every request the SDK signs in or votes
with. Look at the backend's CORS first, then at the rules of the proxy in front of it.

## Cleanup

Cancel pending invitations. Census, voting and payg still use A, B and C, so only when this was the run's last
checklist remove B and C from the team and erase the accounts made for the run with saas-backend's `cmd/userdel`
(README).
