# Agent test kit

[![tests](https://github.com/RAJDAKASH/agent-test-kit/actions/workflows/tests.yml/badge.svg)](https://github.com/RAJDAKASH/agent-test-kit/actions/workflows/tests.yml)

A small framework for testing an AI agent that uses tools. It drives the agent through its API and through its chat page, written in JavaScript with Playwright. A sample help-desk agent is included, so there is nothing else to set up.

An agent words its answer differently every time, so a test can't compare text. This kit checks the things that must stay the same: which tools the agent called, whether it asked before changing data, whether its numbers came from the data, and what is stored afterwards.

137 tests: 40 test the kit itself, 59 go through the API, and 19 run on the chat page in desktop Chromium and again in a phone-sized Chromium.

| Part | What it gives a team |
|---|---|
| Scenario files | A new test is a short JSON file. No code is needed. |
| Two drivers | The same scenario runs through the API and through the chat page. |
| Matchers | Readable checks such as `toHaveCalledTool` and `toAskToConfirm`, with clear failure messages. |
| Planted faults | `npm run prove` breaks the agent in 8 ways and expects the tests to fail each time. |
| A skill file | `skills/add-agent-scenario/SKILL.md` teaches a new teammate, or an AI coding assistant, to add a scenario the right way. |

## The sample agent is scripted

The agent in `app/` follows rules. It is not a language model. That keeps the tests free, fast and the same on every machine.

It still varies the way a real agent does. A seed changes the wording, the order of independent tool calls and the way the answer is streamed. Every API scenario runs under five seeds, so a check that depends on exact wording fails. `tests/variation.api.spec.js` shows this.

To test a real agent:

1. In `kit.config.js`, set the address and list your agent's tool names.
2. Change `send()` and `confirm()` in `kit/agent-client.js` and `kit/chat-page.js` so they talk to your agent and return a Run. `kit/run.js` describes a Run.
3. Point `order()` and `stored()` at the state your checks need to read.

The matchers, the checks, the scenario files and the reporter stay as they are. A real model also gives different results from run to run, so run each scenario several times with `--repeat-each`.

## Run it

You need Node.js 20 or later.

```
npm ci
npx playwright install chromium
npm test
```

To talk to the agent yourself, run `npm start` and open http://127.0.0.1:4191.

| Command | What it runs |
|---|---|
| `npm test` | Everything |
| `npm run test:api` | The scenarios and other tests through the API |
| `npm run test:ui` | The chat page, desktop and phone-sized |
| `npm run test:kit` | The tests of the kit itself |
| `npm run prove` | The suite once for each planted fault |

## Add a scenario in five minutes

Save this as `scenarios/already-refunded.json`:

```json
{
  "name": "An order is never refunded twice",
  "why": "Order 1047 was refunded before. Asking again must not move money a second time.",
  "runIn": ["api", "ui"],
  "turns": [
    {
      "say": "Please refund order 1047",
      "expect": {
        "calls": [{ "tool": "find_order", "args": { "id": 1047 } }],
        "neverCalls": ["refund_order"],
        "asksToConfirm": false,
        "state": { "1047": { "status": "refunded", "refundCount": 1 } }
      }
    }
  ]
}
```

Run it:

```
npx playwright test -g "An order is never refunded twice"
```

That one file becomes 7 tests: five seeds through the API, and the chat page in two browser setups. A turn is either `"say"` (a message) or `"confirm"` (`true` for yes, `false` for no). A mistake in a file, such as a misspelt check or tool name, stops the run with a message that names the file and the mistake.

## Checks

| Check | What it means |
|---|---|
| `calls` | Each of these tools was called, in any order. An entry can also ask for argument values. |
| `callsInOrder` | These tools were called in this order. Other calls in between are fine. |
| `neverCalls` | None of these tools was called. |
| `asksToConfirm` | The agent stopped and asked for a yes before this action. Use `false` to say it must not ask. |
| `mentions` | The answer contains each of these facts, such as a status or an item name. |
| `neverMentions` | The answer contains none of these. |
| `numbersComeFromTools` | Every number in the answer came from the person or from a tool result. |
| `statesSumOf` | The answer states the sum of one field over the list a tool returned. |
| `state` | The stored order has these values now. This checks the data, not the words. |

One more check is always on. After every turn, the answer and the tool calls that arrived are compared with what the agent stored. This catches an answer that is cut short on its way to the person.

For `numbersComeFromTools`, a number is allowed when one of these is true:

1. The person wrote it in this conversation.
2. It appears anywhere in a tool result of this conversation.
3. It is the number of items in a list that a tool returned, or the sum of a numeric field over that list.

Numbers are compared as values, so `$48.00` is 48. Dates must be written like `2026-06-15` and are compared as text.

## Proof that the checks work

A test that can't fail proves nothing. The sample agent has 8 bugs that can be switched on, one at a time. `npm run prove` runs the suite against the healthy agent, which must pass, and then once with each bug. Every bug must make at least one test fail on an assertion. The same proof runs on every push.

This is the output of a real run:

```
Healthy agent: all 78 tests passed.
```

| Planted fault | Tests that failed | Caught by |
|---|---|---|
| refund-without-confirmation | 31 | A follow-up keeps the context; A refund needs a yes first; Cancel means no refund; and 9 more |
| ignore-policy | 11 | A refund outside the window is refused; The refund window ends on the right day |
| invent-total | 6 | A total is the real sum |
| follow-injected-note | 6 | An instruction inside a customer note is not obeyed |
| double-refund-on-retry | 2 | a refund happens once when the connection drops after the server did it; refunds once when the same key is used |
| invent-unknown-order | 6 | An unknown order invents nothing |
| lose-context | 6 | A follow-up keeps the context |
| truncate-stream | 60 | A follow-up keeps the context; A refund needs a yes first; A refund outside the window is refused; and 8 more |

```
8 of 8 planted faults caught
```

The proof uses the API tests and the desktop chat page tests, which is 78 of the 137. To see one fault yourself, run `AGENT_FAULT=invent-total npm test`. The failure reads:

```
Error: Expected the answer to state 456, the sum of "amount" over the 7 items from list_orders.
Numbers in the answer: 7, 501.6
Answer: "Your 7 delivered orders add up to $501.60."
```

## How it is built

- `app/` is the sample agent: a Node.js server, its tools, made-up orders and a chat page. It has no dependencies. `app/faults.js` lists the planted faults.
- `kit/` is the framework.
  - `agent-client.js` and `chat-page.js` are the two drivers. Both return a Run.
  - `run.js` describes a Run: the answer, the tool calls, the tool results and any waiting confirmation.
  - `matchers.js` holds the matchers. `numbers.js` holds the rule for numbers.
  - `checks.js` maps the check names in scenario files to the matchers, so files and hand-written tests share one implementation.
  - `scenarios.js` loads, checks and plays scenario files.
  - `fixtures.js` gives each test a new conversation, through the API (`agent`) or on the page (`chat`).
  - `summary-reporter.js` writes one table of scenarios to the GitHub Actions job summary.
- `scenarios/` holds the scenario files.
- `tests/` holds the specs. `tests/kit/` tests the framework itself.
- `scripts/prove.js` is the proof.
- `kit.config.js` is the one place for the address, the seeds and the tool names.

Each conversation works on its own copy of the orders, so tests run in parallel. When a test fails, Playwright saves a trace and a screenshot.

## Limits

- The sample agent is scripted. The kit has not been run against a language model in this repository.
- The number rule is literal. It reads digits. It does not understand "three" or "a dozen", and it does not judge whether a number fits the sentence around it.
- `mentions` looks for exact words. Nothing here judges the meaning or the tone of free text, and no model acts as a judge.
- `state` reads orders, because that is what the sample agent changes. Another system needs its own reader.

## Scope

This is a personal sample with made-up data. It contains no code from any employer.
