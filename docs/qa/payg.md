# Pay-per-process QA

Every organization pays per published vote from a prepaid wallet (prices exclude VAT; Stripe adds it when the
wallet is topped up). Up to 25 voters a vote is free unless it sends SMS codes, and a priced total below €1 is
raised to €1. The wallet is topped up through an embedded Stripe Payment Element, either from Settings → "Billing"
or while publishing, and the backend credits it from Stripe's webhook. saas-backend's
[payg-manual-testing.md](https://github.com/vocdoni/saas-backend/blob/main/docs/payg/payg-manual-testing.md)
walks the same flow through the API alone; this checklist covers the app. See [README.md](README.md) for
environments and how to run it.

**LTS runs live Stripe**: test cards are refused there. On LTS the checklist stops at P3 (the checkout opens with
the right amount), unless a real top-up of €1 is made and refunded from the Stripe dashboard afterwards (P4).

## What you need

- An organization admin account with an empty wallet and a memberbase of 40 members with emails (census.md C3).
  Groups: one of 2 members with valid mobile phones (under an SMS test prefix outside LTS; nothing is sent until
  someone votes) and one of exactly 26 members. Above 25 voters every voter is priced, on graduated bands that
  start at €0.66 a voter up to 100 voters (VAT excluded), so a vote over the 26-member group costs €17.16 and one
  over "All Members" (40) €26.40.
- Stripe test cards (DEV, STG, TRY): `4242 4242 4242 4242` pays, `4000 0000 0000 0002` is declined,
  `4000 0027 6000 3184` asks for authentication. Any future expiry date and any CVC.
- A manager and a viewer of the organization for P10 (auth.md A9-A10).

Cases run in order: each starts from the state the previous one left.

## Cases

**P1. A free vote says so.** `full` A draft over the 2-member group with an email code, saved, shows in its price
"This voting process is free: it publishes without payment." Over the 26-member group the price (€17.16) appears,
and the publish review adds "If you only want to try it out, pick a census of 25 people or fewer: it's free."

**P2. Price of a paid draft.** `smoke` A draft over the 2-member group with "Code by SMS", saved. Its price lists
an "SMS verification code" line and a "Minimum charge" line for a €1 total, says "Prices exclude VAT, which is
added when you top up your wallet.", and with the empty wallet shows how much it is short with a "Top up wallet"
link.

**P3. The wallet checkout opens.** `smoke` Settings → "Billing" → "Top up". An amount below €1 is refused with the
allowed range; €10 → "Continue to payment" shows "Top-up (VAT excluded)" €10, the VAT, the total and Stripe's
Payment Element. On LTS, close it here unless you run P4 with real money.

**P4. Pay the top-up.** `full` Pay with `4242…` → "Pay €10" (the top-up without VAT). The page waits for Stripe's
confirmation, then the toast "Your wallet was topped up"; the balance grows by €10 and "Movements" lists a
"Top-up". On LTS, a real €1 top-up refunded from the Stripe dashboard adds a "Stripe refund" movement and takes the
balance back.

**P5. A declined card.** `full` Top up €10 with `4000 0000 0000 0002`. Stripe's decline message shows in an error
alert under the Payment Element and the balance does not change.

**P6. A card that asks for authentication.** `full` Top up €10 with `4000 0027 6000 3184`. Failing the challenge
leaves the balance unchanged; completing it credits the €10 as in P4.

**P7. Publish paid from the wallet.** `full` With the wallet above €1, publish P2's draft: the review's button
reads "Publish and pay €1.00", the next step "Pay €1.00 from the balance and the vote is published." → "Pay from
the balance and publish" → "Vote published". "Billing" shows a "Payment" of €1 and the balance €1 lower.

**P8. Publish with a card top-up.** `full` A draft over "All Members" with an email code (€26.40) is above the
balance left after P4-P7 (€19: two €10 top-ups less €1). Publish it: the review's button reads "Add `<shortfall>`
and publish", and the card step "Pay `<amount>` and the vote is published." with the billing details and the
Payment Element. Paying with `4242…` → "Pay `<amount>` and publish" goes through "Payment received" to "Vote
published".

**P9. An abandoned checkout.** `full` Create another draft like P8's, reach its card step and close the tab without
paying. The draft's price then says "A wallet top-up checkout is open for this draft."; with the wallet still short
after P8, publishing again reopens the card step on that same checkout, and paying there publishes it as in P8.

**P10. Roles.** `full` A manager sees "Billing" but gets "Only admins can top up the wallet.", and publishing a
draft the wallet does not cover tells them "`<shortfall>` short in the balance. Only an admin can top it up." A
viewer has no "Billing" tab.

**P11. Growing a paid vote's census.** `full` Top up €20 (as in P4), then publish a vote over the 26-member group
with an email code, paid from the wallet (€17.16). Adding a 27th member to its census ("Add to census") is refused
with the extra cost (€0.66) and a way to pay it from the wallet ("Add voter places"); once paid, adding the member
again works.

## Cleanup

End the published votes (voting.md V11). On LTS, refund every real payment from the Stripe dashboard and check the
wallet shows it; delete the account as in [auth.md](auth.md) cleanup.
