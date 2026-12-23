/**
 * A Run is everything one turn of the agent produced, in one plain object:
 *
 *   said          what the person sent (null for a yes or a no)
 *   confirm       true or false for a yes or a no (null for a message)
 *   text          the answer
 *   toolCalls     [{ name, args }] in the order they happened
 *   toolResults   [{ name, result }]
 *   confirmation  { tool, args } when the agent waits for a yes, else null
 *   events        the raw events, for debugging
 *   ms            how long the turn took
 *   context       { said, toolResults } for the whole conversation so far
 *
 * Matchers and checks only read Runs, so they work the same for the API and the chat page.
 */

/** Turns a server-sent event body into [{ type, data }]. */
export function parseEvents(body) {
  const events = [];
  for (const block of body.split(/\r?\n\r?\n/)) {
    let type = 'message';
    const data = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('event:')) type = line.slice(6).trim();
      if (line.startsWith('data:')) data.push(line.slice(5).trim());
    }
    if (data.length > 0) events.push({ type, data: JSON.parse(data.join('\n')) });
  }
  return events;
}

/** Builds a Run from raw events. */
export function runFromEvents({ said = null, confirm = null, events, ms = 0, context }) {
  const of = (type) => events.filter((event) => event.type === type).map((event) => event.data);
  return makeRun({
    said,
    confirm,
    text: of('message_delta').map((delta) => delta.text).join(''),
    toolCalls: of('tool_call').map(({ name, args }) => ({ name, args })),
    toolResults: of('tool_result').map(({ name, result }) => ({ name, result })),
    confirmation: of('confirmation_required')[0] ?? null,
    finished: of('done').length > 0,
    events,
    ms,
    context,
  });
}

/** Fills in the parts a driver did not give, so every Run has the same shape. */
export function makeRun(parts) {
  const run = {
    said: null,
    confirm: null,
    text: '',
    toolCalls: [],
    toolResults: [],
    confirmation: null,
    finished: true,
    events: [],
    ms: 0,
    ...parts,
  };
  run.context ??= { said: run.said === null ? [] : [run.said], toolResults: run.toolResults };
  return run;
}
