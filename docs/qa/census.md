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
- For C26-C29, `twins.csv` with the columns `memberNumber,name,surname,email`: 11 rows, all with the name `Alex` and
  the surname `Twin`, numbered `9001`…`9011`, each with its own email. No member of the other files has that name,
  those numbers or those emails.
- For C30-C31, `review.csv` with the same columns and 3 rows: two with the email of a member of the 30-member CSV,
  another name and the numbers `9101` and `9102`, and one with only the name `Alex` and the surname `Twin`.
- For C33, `update.csv` with the columns `memberNumber,name,surname` and 2 rows: the numbers `9002` and `9003`, the
  name `Alex` and the surname `Twins`.
- For C34, `family.csv` with the columns `memberNumber,name,surname,email` and 4 rows, numbered `9201`…`9204`: `Anna`
  `Puig` and `Pere` `Puig` with one email, then `Anna Maria` `Serra` twice with another email, the second time with
  two spaces in the name (`Anna  Maria`). No other member has those emails.
- For C35, a wallet that covers one more voter place (payg.md P4).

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
it without mobile" on it, so it counts in `<n>`. Then "Import `<n>` new members". The result says "`<n>` members
added", and the list's total counts every imported member. No email follows the import.

**C4. Rows the import cannot take.** `full` A row with an invalid phone, or a weak password, is kept back in the check
step until it is answered, and nothing is sent for it before then. For the phone: "Save the fix" with a corrected
value, "Import it without mobile" (the row is imported with an empty phone), or "Don’t import it". For the password:
"Save the fix" or "Don’t import it". Import a second file with a row whose `password` column is `abc`: the check shows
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

**C26. Undo an import from its result.** `full` Import `twins.csv` as in C3: the check says "30 members you have are
not in the file. They are untouched." → "Import 11 new members" → "11 members added". Under the buttons: "Wrong
file? You can undo it until `<when>`.", 24 hours after the import → "Undo this import": "Undo this import?",
"“twins.csv”, `<when>`." (when it was imported), "The 11 members this import added are removed." and "If a member
was edited since, or already has their ballot in a vote in progress, the undo is refused and nothing changes." "No,
leave it as it is" closes the dialog and nothing changes. Open it again → "Yes, undo it": "Import undone", "You
have 30 members again." and "11 new members were removed."

**C27. Undo an import from the members it added.** `full` "Import another file" → `twins.csv` again → "Show the 11
new members": the list is headed "Added by twins.csv", holds the 11 and offers "Show all members". Above it is the
same "Wrong file? You can undo it until `<when>`." with "Undo this import" → "Yes, undo it": toast "Import undone.",
and the list is back on "All members" with 30 members. Undoing an import that held every member ends the same
way, on "You have no members yet".

**C28. A refused undo.** `full` Import `twins.csv` a third time → "Show the 11 new members". Open one member's card,
add a valid mobile phone → "Save changes". "Undo this import" → "Yes, undo it": "The import was not undone. Nothing
changed." with "One member was edited since this import.", and the 11 members stay in the list.

**C29. The same file again changes nothing.** `full` With the labels the organization has since C14, import
`twins.csv` once more. The check shows "New" 0, "Changing" 0 and "Same" 11, and "Changing" lists "No member
changes." The button reads "Nothing to import", with "Every row is already the same, or not imported." below it:
it never offers "Update 11 members" (regression, #2268). "Cancel" → "Leave it here?" → "Yes, leave without
importing".

**C30. Rows kept for review.** `full` Import `review.csv`: the check shows "To review" 3, with "3 kept in Members for
later". The two rows with a known email say "A member you have shares this email, with another name.", the Alex
Twin row "A member you have has this name, but other details differ.", and each adds "You will answer this in
Members, after the import." → "Import 3 rows for review", with "3 rows are kept in Members for you to answer."
below it. The result says "Import done", "Kept for review" 3 and "3 members are waiting in “To review”" → "Review
them now": "To review" lists the 3 under "3 members to review" and "None of these changes your list until you say
what to do.", each with what to check and "review.csv". The rail shows "To review" 3 and "All members"
still counts 41.

**C31. Answer the rows to review.** `full` "Review" on a row that "Shares an email with a member of another name":
the sheet asks "Is this the same member?" and compares "In your list" with "In the file", each field marked "Same"
or "Different" and the phone "Can’t be compared". "I’ll look later" closes it and the row stays. "Review" again →
"Yes, it’s the same member": toast "The member was updated from the file.", and the sheet moves to the next row by
itself. On the other row that shares an email → "No, add them as a new member": "The member was added as a new
member." The Alex Twin row offers 10 members under "Which member of your list?" and says "And 1 more member
matches. It is not listed here." → "Don’t import it": "The row will not be imported." The queue then shows "Nothing
left to review" and "Every member of your imports has an answer." Back in "All members": 42 members, the member
answered as the same has the file's name and member number, and the rail no longer lists "To review".

**C32. New member row: number, duplicates and labels.** `full` "Add members" → "Add one member by hand": the row
"New member" opens. Under the member number, "The next free one is `<number>`", one more than the highest member
number in the list → "Use it" fills the field and the hint goes away. Type `9001` instead and leave the field:
"9001 is already the number of Alex Twin.", and "Save member" does not add the member. "Use it" again. Type a new
name, tick "Board" under "Labels" "(optional)" → "Save and add another": toast "You added `<name>`.", the form
empties with "Board" still ticked, and the rail's "Board" count goes up by 1. Type another new name, a free member
number and the email of a member you have, and leave the field: "`<name>` already has this email." and the save
button reads "It’s another member: save". Press it: "You added `<name>`.", and both new members show "Board" in the
list.

**C33. An import that only updates members.** `full` Import `update.csv`: the check shows "New" 0 and "Changing" 2 →
"Update 2 members". The result says "Import done" with "Updated" 2, and offers "See this import in Members" beside
"Go to Members". Press it: the list is headed "update.csv added no members", with "Wrong file? You can undo it until
`<when>`." above it → "Undo this import": "The 2 members this import changed get back the data they had." → "Yes,
undo it": toast "Import undone.", the list is back on "All members" and both members have the surname `Twin` again.
The link lasts as long as the undo: on a result left open until `<when>` has passed, "See this import in Members"
and the "Wrong file?" line go within a minute.

**C34. A shared email in one file.** `full` Import `family.csv`: the check shows "New" 1 and "To review" 3, with "2
to fix here · 1 kept in Members for later". The two `Puig` rows are not paired, as a family can share an email: the
first is new, and the second says "Another row of the file may be the same member." and "You will answer this in
Members, after the import." The two `Serra` rows share one card, "This member is in the file more than once. Keep
one of the rows, or leave them all out." and "Same email" → "Keep this one" on the first → "Import 2 new members",
with "1 row is kept in Members for you to answer." and "1 row is not imported." below it. The result says "2
members added", "Kept for review" 1 and "Not imported" 1 → "Review them now": the row says "May be in the file more
than once" → "Review" → "No, add them as a new member": "The member was added as a new member." "All members" then
lists Anna and Pere Puig with the same email, and one Anna Maria Serra.

**C35. Voter places while adding a member in a census.** `full` Publish a vote over "All members" with an email
code, paid as in payg.md P7-P8: from then on every new member needs a voter place in it. Open a census with no vote
→ "Add members" → "Add a new member" → a name and an email → "Save member": the toast "Error adding member." says
the member "would grow the census of a voting process beyond what was paid for it" and offers "Add voter places".
Press it and pay from the wallet: "Voter places added: `<amount>` was charged from your wallet. Try adding the
members again." → "Back to members" opens that census, not "All members": the new row is filled in with what you
typed and is sent by itself, toast "You added `<name>`.", and the member is in the census and in "All members".

## Cleanup

End C35's vote (voting.md V11) and delete C24's draft, then "Delete all members" as in C12 and delete the censuses and
labels left from "Edit censuses" and "Edit labels". Delete the organization's account as in [auth.md](auth.md) cleanup
when this was its last checklist.
