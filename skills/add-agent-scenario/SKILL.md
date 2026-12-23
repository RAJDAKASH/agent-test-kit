---
name: add-agent-scenario
description: Add or change a test scenario for the agent in this repository. Use when asked to cover a new agent behaviour, to add a regression test for an agent bug, or to add a new kind of check.
---

# Add an agent scenario

A scenario is one JSON file in `scenarios/`. It becomes API tests under every seed and, if asked, chat page tests. Do not write a spec file for it.

## Steps

1. Read two files in `scenarios/` that are close to the new case, and copy their shape.
2. Create `scenarios/<short-name>.json` with these fields:
   - `name`: what must be true, as a short sentence. It must be unique.
   - `why`: one line on what would go wrong without this scenario.
   - `runIn`: `["api"]`, or `["api", "ui"]` when the chat page matters too.
   - `turns`: each turn has `"say": "<message>"` or `"confirm": true | false`, and an `expect` block with at least one check.
3. Run only the new scenario: `npx playwright test -g "<name>"`.
4. Run everything: `npm test`.

## Checks you can use in `expect`

| Check | Value |
|---|---|
| `calls` | `["find_order"]` or `[{ "tool": "find_order", "args": { "id": 1042 } }]` |
| `callsInOrder` | `["find_order", "refund_order"]` |
| `neverCalls` | `["refund_order"]` |
| `asksToConfirm` | `{ "tool": "refund_order", "args": { "id": 1042 } }` or `false` |
| `mentions` | `["shipped", "Monitor stand"]` |
| `neverMentions` | `["refunded"]` |
| `numbersComeFromTools` | `true` |
| `statesSumOf` | `{ "tool": "list_orders", "field": "amount" }` |
| `state` | `{ "1042": { "status": "refunded", "refundCount": 1 } }` |

The tool names are in `kit.config.js`. The orders are in `app/data.js`.

## Rules

- Check tools, confirmations, numbers and stored state. Never check exact wording: the agent words its answer differently under each seed, and the test would fail on some of them.
- Use `mentions` only for facts that come from the data, such as a status or an item name.
- When the agent may change data, always add a `state` check. An answer can say "done" when nothing happened, or say nothing when something did.
- Use made-up data only. No real names, companies or customer data.
- Do not edit `kit/` to make a scenario pass. If the agent is wrong, the scenario should fail.

## Adding a new kind of check

Only do this when no existing check fits.

1. Add a matcher to `kit/matchers.js` with a failure message that says what was expected and what happened.
2. Add an entry to `CHECKS` in `kit/checks.js` with `about`, `problems` and `check`.
3. Test it in `tests/kit/`: once on a Run that should pass, and once on a Run that should fail, reading the message.
4. Add a row to the checks table in `README.md` and in this file.
5. If the check guards against a new kind of bug, add that bug to `app/faults.js` and to `app/agent.js`, then run `npm run prove`. Every planted fault must be caught.
