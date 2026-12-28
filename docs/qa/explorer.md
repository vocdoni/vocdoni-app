# Explorer QA

The Explorer (explorer-ng) shows what the chain holds, and is where a voter checks the code of their receipt. See
[README.md](README.md) for environments and how to run it.

## What you need

- For E2, the receipt code of a vote cast in the run (voting.md V2) whose voting is still open.

## Cases

**E1. The chain is producing blocks.** `smoke` Open `<explorer>`: the chain's id is followed by "Producing blocks", not
"Stalled".

**E2. Verify a vote from its receipt.** `smoke` Open `<explorer>/verify/<receipt code>`: "Your vote was counted". Under
"The evidence", "Part of …" links to the election, whose page says "Voting open".
