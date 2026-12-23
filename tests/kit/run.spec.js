import { expect, test } from '@playwright/test';
import { makeRun, parseEvents, runFromEvents } from '../../kit/run.js';

const BODY = [
  'event: tool_call\ndata: {"id":"call_1","name":"find_order","args":{"id":1042}}',
  'event: tool_result\ndata: {"id":"call_1","name":"find_order","result":{"found":true,"id":1042}}',
  'event: message_delta\ndata: {"text":"I can refund "}',
  'event: message_delta\ndata: {"text":"order 1042."}',
  'event: confirmation_required\ndata: {"tool":"refund_order","args":{"id":1042}}',
  'event: done\ndata: {"turn":1}',
  '',
].join('\n\n');

test.describe('building a Run from an event stream', () => {
  test('keeps the events in order', () => {
    expect(parseEvents(BODY).map((event) => event.type)).toEqual([
      'tool_call',
      'tool_result',
      'message_delta',
      'message_delta',
      'confirmation_required',
      'done',
    ]);
  });

  test('joins the pieces of the answer and collects calls, results and the confirmation', () => {
    const run = runFromEvents({ said: 'Please refund order 1042', events: parseEvents(BODY), ms: 12 });

    expect(run).toMatchObject({
      said: 'Please refund order 1042',
      text: 'I can refund order 1042.',
      toolCalls: [{ name: 'find_order', args: { id: 1042 } }],
      toolResults: [{ name: 'find_order', result: { found: true, id: 1042 } }],
      confirmation: { tool: 'refund_order', args: { id: 1042 } },
      finished: true,
      ms: 12,
    });
  });

  test('marks a stream without "done" as not finished', () => {
    const cutShort = BODY.split('event: done')[0];

    expect(runFromEvents({ events: parseEvents(cutShort) }).finished).toBe(false);
  });

  test('reads streams that use Windows line endings', () => {
    expect(parseEvents('event: done\r\ndata: {"turn":1}\r\n\r\n')).toEqual([{ type: 'done', data: { turn: 1 } }]);
  });

  test('gives every Run the same shape, even an almost empty one', () => {
    expect(makeRun({ said: 'Hello' })).toEqual({
      said: 'Hello',
      confirm: null,
      text: '',
      toolCalls: [],
      toolResults: [],
      confirmation: null,
      finished: true,
      events: [],
      ms: 0,
      context: { said: ['Hello'], toolResults: [] },
    });
  });
});
