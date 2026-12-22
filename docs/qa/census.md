# Memberbase and census QA

The memberbase holds an organization's members. Censuses pick members out of it, and a vote uses a census: members
added to or removed from the census, and member data an admin edits or deletes, reach the votes that have not ended
(see [voting.md](voting.md), V7-V9). Labels tag members to filter them and to start a census from; quick lists are
built from each member's data. See [README.md](README.md) for environments and how to run it.

## What you need

- An organization admin account (auth.md A1-A2, or the QA account on LTS) and an empty memberbase.
- A CSV of 12-20 members with the columns `memberNumber,name,surname,email,phone`: two rows with emails you can
  read, phones under an SMS test prefix outside LTS (README), and one row with an invalid phone such as `12`.
- For C6, a CSV above the member limit: `{ echo memberNumber; seq 1 50001; } > big.csv`.
- For C13-C25, a CSV of 30 members with the columns `memberNumber,name,surname,email,phone,birthDate`: 2 with a
  phone and no email, 2 with an email and no phone, 1 with neither, 1 with an incomplete email such as `name@`,
  1 under 18 and 1 more under 30. Every other row has an email, a phone and an adult over 30, and at least 9 of
  them have first names starting with `Mem0` (`Mem01`…`Mem09`).

Cases run in order: each starts from the state the previous one left.

## Cases

**C1. Add a member.** `smoke` Memberbase → "Add members" → "Add one member by hand" → first name, last name, email,
a valid mobile phone (`+34…`) and member number → "Save member". Toast "You added `<name>`."; the member is listed,
and their card says "Phone number hidden.", so the phone was stored (regression, #1395).

**C2. Edit a member.** `full` The member's "Open `<name>`'s card" → the phone field says "Phone number hidden. Any
changes here will overwrite it."; change the email → "Save changes". Toast "Member updated successfully!" and the
list shows the new email.

**C3. Import a CSV.** `smoke` Memberbase → "Add members" → "Import a file" → drop the CSV. A file whose columns are all
recognised (each named after its member field) goes straight to the check step, with "Review the columns" to change
them; otherwise the columns step comes first. The check holds back the row with the invalid phone (C4): click "Import
it without mobile" on it, so it counts in `<n>`. Then "Import `<n>` members". The result says "`<n>` members added", an
email confirms it, and the list's total counts every imported member.

**C4. Rows the import cannot take.** `full` A row with an invalid phone, or a weak password, is kept back in the check
step until it is answered, and nothing is sent for it before then. For the phone: "Save the fix" with a corrected
value, "Import it without mobile" (the row is imported with an empty phone), or "Don't import it". For the password:
"Save the fix" or "Don't import it". Import a second file with a row whose `password` column is `abc`: the check shows
"This password is too weak" on that row, and the import sends it only once it is fixed or left out. After the import,
no "row was not imported" warning appears for the password.

**C5. Unsupported file.** `full` Drop a `.txt` or `.pdf` file in the importer: "Wrong file format. It must be a
CSV, XLS, XLSX or ODS file."

**C6. Member limit on import.** `full` Drop `big.csv`: the importer refuses it on the "File" step, before matching
the columns, with "It would go over 50,000 members: the file and your list add up to `<n>`. To go over 50,000, talk
to the Vocdoni team first, from Help.", counting the members already there.

**C7. Create a census.** `smoke` Select some members → "Add to a census" → "New census…" → a name → "Create
census". Toast "You created the census "`<name>`". It has `<n>` members."; the rail lists it with `<n>`.

**C8. All members counts everyone.** `full` With more than 10 members, the rail's "All members" and the list header
show the full count, not 10 (regression, #1531). The dashboard's "Usage" card shows the same number as "Memberbase
size".

**C9. Census counts follow the memberbase.** `full` Select two members outside C7's census → "Add to a census" →
the census (listed as "`<name>` · `<n>`"): toast "The selected members are now in "`<name>`"." and its count grows
by 2. Delete one of them: their card → "Delete" → "Delete `<name>`?", "They will be removed from the members list
and from every census they are in. This cannot be undone." → "Delete member": toast "Member deleted successfully"
and the census count drops by 1 (#1531).

**C10. Create, rename and delete a census from the rail.** `full` Rail → Censuses → "New census name" → a name →
"Create": toast "You created the census "`<name>`". It has no members yet." "Edit censuses" → "Rename" it → a new
name → "Save name": toast ""`<old>`" is now called "`<new>`"." "Delete" it → "Delete "`<new>`"?", "The members are
not deleted." → "Delete census": toast "You deleted the census "`<new>`"."; "Done, back to the list" closes the
editor. The members stay in "All members" and in C7's census.

**C11. The census of a vote.** `full` Create and publish a free vote over C7's census (voting.md V1). On the vote's
page, "Check participants" finds a census member by email as "Not voted" ("Voted" once they vote). Add a member to
that census ("Add to a census" → the census): the vote's census grows with it, and "Check participants" finds the
new member too. (On a paid vote the addition first asks for voter places: payg.md P11.)

**C12. Delete everything.** `full` End C11's vote first (voting.md V11): while a vote is live, the members its CSP
has already signed for cannot be deleted, and a delete that includes one is refused (409, code 40173). "More
actions" → "Delete all members" → "Delete `<n>` members?" → "Delete `<n>` members": toast "Members deleted
successfully", the list shows "You have no members yet" and "All members" shows 0. C7's census stays in the rail
at 0 with readable text, not a raw translation key (regression, #1339), and opening it shows "This census has no
members yet."

**C13. First run.** `full` An organization with no members, censuses or labels (a new one, or this one after C12
with C7's census deleted from "Edit censuses"): Memberbase shows "0 members", "You have no members yet", "Import
your list or add them one by one." and "Add members". The rail shows "You have no censuses yet. Create the first
one below.", "You have no labels yet. Create the first one below." and every quick list at 0. Import the 30-member
CSV as in C3.

**C14. Create labels.** `full` Rail → Labels → "New label name" → "Board" → "Create": it shows at 0 with no toast.
"board" → "You already have a label with this name."; spaces only → "The label needs a name."; 29 characters →
"The name is too long. Keep it to 28 characters or fewer." (28 are accepted); an accented name with an emoji is
accepted. With 10 labels the input disappears and the rail says "You already have 10 labels, the maximum. To create
one, delete one first."

**C15. Label one member.** `full` A member's "Open `<name>`'s card" → "Labels (0)" → tick "Board": "Labels (1)",
toast "You added "Board" to 1 member." with "Undo", the row shows the label and the rail count goes up by 1. Tick
another label, then untick it: "You removed "`<label>`" from 1 member." Tick it again and press "Undo": "Done. The
labels are back as they were." Label changes apply at once; "Save changes" stays disabled for them.

**C16. Label many members.** `full` Select 3 members with an email, one of them C15's → selection bar "Labels":
"Labels of the 3 selected members", "Board" shows "1 of 3 have it", the others "None has it", and the hint "Tick a
label to add it to every selected member. Untick it to remove it from all of them." Tick "Board": "You added
"Board" to 2 members. The other 1 already had it." Tick another label, then "Undo" in the toast: "Done. The labels
are back as they were." and the popover shows "None has it" for it again. "Board" stays on the 3.

**C17. Select all across pages.** `full` With more than 25 members, tick the header checkbox ("Select all"): the
selection bar offers "Select all 30 members". Press it: "All 30 are selected." → "Labels" → tick a label other
than "Board": "You added "`<label>`" to 30 members." and the rail shows it at 30.

**C18. Filter by label and search.** `full` Tick "Board" in the rail: the header shows "Board" and "3 members of
30", and the URL carries `?labels=`. Also tick "No email": the header reads "Board and No email", with "No members
match", "No member meets all the filters you have set." and "Remove filters and search". Untick "No email" and type
the name of one of the 3 in the search box ("Name, email, number, ID or birth date"): "Showing 1–1 of 1 result";
type "zzz": "No member has “zzz” in their name, email, number, ID or birth date." "Remove filters and search"
brings back "All members" and "30 members".

**C19. Quick lists.** `full` "Quick lists" reads "Built automatically from each member's data." with No email 4 (the
incomplete email is left out on import), No mobile 3, No email or mobile 1, Under 18 1 and Under 30 2, and "If you
tick more than one, the members that meet all of them are shown." Each count matches the rows it lists.

**C20. Rename and delete a label.** `full` Rail → "Edit labels" → "Rename" a label other than "Board" → type
another label's name: "You already have a label with this name." and "Save name" disabled. A new name → "Save
name": toast ""`<old>`" is now called "`<new>`"." "Delete" C17's label: "Delete "`<label>`"?", "30 members will
lose this label. The members are not deleted and censuses do not change.", "No, go back" / "Delete label" → "You
deleted the label "`<label>`"." A label no one has: "No member has this label. Members are not deleted and
censuses do not change." Below 10 labels the create input is back.

**C21. A census from a label.** `full` Select 2 members → "Add to a census": with no censuses yet the menu shows
only "New census…" → "New census…": "Start with" offers "The 2 selected members" (the default), "No members", "All
members" and each "Label "`<name>`"", greyed out and not selectable for labels with no members. Name it
"Volunteers", pick "Label "Board"" → "Create census": "You created the census "Volunteers". It has 3 members." and
the census opens with those 3.

**C22. Add members inside a census.** `full` In "Volunteers", "Add members to the census" → "Add members to
"Volunteers"" with "Search members". Search "Mem0": only matching members show, the ones already in it marked
"Already in this census". Tick 3 → the button reads "Add 3 members" → toast "The selected members are now in
"Volunteers"." A census with no members (create one from the rail as in C10) shows "This census has no members
yet." and "Create a vote with this census" disabled. Back in "All members", select a member → "Add to a census":
the menu lists each census as "`<name>` · `<n>`" above "New census…", and "New census…" → "Start with" also offers
"The members of "`<census>`"" for each; close the dialog without creating.

**C23. Census duplicate, rename and name rules.** `full` Rail → "Edit censuses": each census has "Duplicate",
"Rename" and "Delete". Duplicate "Volunteers" → "You duplicated "Volunteers" as "Volunteers (2)"." Rename to
another census's name → "You already have a census with this name." and "Save name" disabled; 61 characters → "The
name is too long. Keep it to 60 characters or fewer."; a valid name → ""Volunteers" is now called "Board
members"." Creating a census named like an existing one from the rail input also says "You already have a census
with this name."

**C24. Votes with a census.** `full` Publish a free vote over "Board members" (voting.md V1). The census header
shows "Used in 1 vote"; pressing it opens "Votes with this census" with the vote and its state ("Live", "Closed"
after it ends) and "Votes follow this census: adding or removing members also changes the votes that have not
ended." Save a draft over "Board members" with voter authentication set: the header shows "Used in 2 votes" and the
popover lists the draft as "Draft".

**C25. Remove or delete a census in use.** `full` With C24's vote live: select a member of "Board members" →
"Remove from census" → "Remove from "Board members"?", "The members stay in the members list and in the other
censuses they are in." and "Votes that have not ended use this census, and these members will no longer be able to
vote in them: "`<vote>`"." → "Remove members" → "1 member removed from "Board members"." "Edit censuses" → "Delete"
"Board members" → "The members are not deleted." plus "Votes that have not ended use this census, and their
members will no longer be able to vote in them: "`<vote>`"." and "The draft "`<draft>`" will be left without a
census." → "No, go back". End the vote (voting.md V11): the remove dialog now ends at "…in the other censuses they
are in." and the delete dialog drops the vote sentence but keeps the draft one; "Delete census" → "You deleted the
census "Board members"."

## Cleanup

Delete C24's draft, then "Delete all members" as in C12 and delete the censuses and labels left from "Edit
censuses" and "Edit labels". Delete the organization's account as in [auth.md](auth.md) cleanup when this was
its last checklist.
