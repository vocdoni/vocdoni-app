# Memberbase and census QA

The memberbase holds an organization's members; groups pick members out of it, and a vote's census is built from
a group when the vote is created. Member data an admin edits or deletes later reaches the censuses of live votes
(see [voting.md](voting.md), V7-V9), and so do members added to the group. See [README.md](README.md) for
environments and how to run it.

## What you need

- An organization admin account (auth.md A1-A2, or the QA account on LTS) and an empty memberbase.
- A CSV of 12-20 members with the columns `memberNumber,name,surname,email,phone`: two rows with emails you can
  read, phones under an SMS test prefix outside LTS (README), and one row with an invalid phone such as `12`.
- For C6, a CSV above the member limit: `{ echo memberNumber; seq 1 50001; } > big.csv`.

Cases run in order: each starts from the state the previous one left.

## Cases

**C1. Add a member.** `smoke` Memberbase → "Add members" → "Add one member by hand" → first name, last name, email,
a valid mobile phone (`+34…`) and member number → "Save member". Toast "You added `<name>`."; the member is listed,
and their card says "Phone number hidden.", so the phone was stored (regression, #1395).

**C2. Edit a member.** `full` The member's "Edit" → the phone field says "Phone number hidden. Any changes here
will overwrite it."; change the email → "Save changes". Toast "Member updated successfully!" and the list shows the
new email.

**C3. Import a CSV.** `smoke` Memberbase → "Add members" → "Import a file" → drop the CSV → "Continue: check the
members" (each column recognised by its name) → the review flags the invalid phone (C4) → "Import `<n>` members".
The result says "`<n>` members added", an email confirms it, and the list's total counts every imported member.

**C4. Rows the import cannot take.** `full` The invalid phone row is imported with an empty phone, by design.
Import a second file with a row whose `password` column is `abc`: that row is skipped with the warning "1 row was
not imported because its password does not meet the requirements (at least 6 characters, including a letter and a
number): line `<n>`."

**C5. Unsupported file.** `full` Drop a `.txt` or `.pdf` file in the importer: "This file type isn't supported.
Upload a .csv, .xlsx, .xls or .ods file."

**C6. Member limit on import.** `full` Drop `big.csv`: the importer refuses it before mapping with "This import
would result in `<n>` total rows, exceeding the limit of 50,000 members.", counting the members already there.

**C7. Create a census.** `smoke` Select some members → "Add to a census" → "New census…" → a name → "Create
census". Toast "You created the census "`<name>`". It has `<n>` members."; the rail lists it with `<n>`.

**C8. The All Members group counts everyone.** `full` With more than 10 members, Groups → "All Members" shows the
full count, not 10 (regression, #1531). The dashboard's "Usage" card shows the same number as "Memberbase size".

**C9. Group counts follow the memberbase.** `full` Select two members outside the group → "Add to Group" → pick it
→ confirm: toast "Members added to group successfully" and its count grows by 2. Delete one of them (select →
"Delete" → "Delete"): toast "Member deleted successfully" and the group count drops by 1 (#1531).

**C10. Edit and delete a group.** `full` A group's edit action → new name: toast "Group updated successfully".
Delete it → "Delete Group" → confirm: toast "Group deleted successfully", and its members stay in the memberbase.

**C11. The census of a vote.** `full` Create and publish a free vote over a group (voting.md V1). On the vote's
page, "Check participants" finds a census member by email as "Not voted" ("Voted" once they vote). Add a member to
that group: the vote's census grows with it, and "Check participants" finds the new member too. (On a paid vote
the addition first asks for voter places: payg.md P11.)

**C12. Delete everything.** `full` End C11's vote first (voting.md V11): while a vote is live, the members its CSP
has already signed for cannot be deleted, and a "Delete (All)" that includes one is refused (409, code 40173).
Memberbase → "Delete (All)" → confirm. The list is empty and "All Members" is gone: with no other group, "Groups"
shows "No groups found"; any other group left shows 0 members with readable text, not a raw translation key
(regression, #1339).

## Cleanup

Delete (All) as in C12, and any groups left. Delete the organization's account as in [auth.md](auth.md) cleanup
when this was its last checklist.
