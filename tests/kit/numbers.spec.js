import { test } from '@playwright/test';
import { expect } from '../../kit/matchers.js';
import { inventedIn, numbersIn } from '../../kit/numbers.js';
import { makeRun } from '../../kit/run.js';
import { askedFirst, failureOf, rightTotal, wrongTotal } from './samples.js';

test.describe('reading numbers out of text', () => {
  test('reads money, decimals and thousands separators as values', () => {
    expect(numbersIn('You spent $1,234.50 on 3 orders, and $48.00 on order 1041.').numbers).toEqual([1234.5, 3, 48, 1041]);
  });

  test('keeps a date whole and does not split it into numbers', () => {
    expect(numbersIn('Order 1042 was delivered on 2026-06-03.')).toEqual({ numbers: [1042], dates: ['2026-06-03'] });
  });

  test('reads the number in "30-day" and before a full stop', () => {
    expect(numbersIn('It is outside the 30-day window for order 1043.').numbers).toEqual([30, 1043]);
  });
});

test.describe('toStateOnlyKnownNumbers', () => {
  test('accepts numbers from the person and from tool results', () => {
    expect(askedFirst).toStateOnlyKnownNumbers();
  });

  test('accepts the count of a list and the sum of one of its fields', () => {
    expect(rightTotal).toStateOnlyKnownNumbers();
  });

  test('accepts a date that a tool returned, and rejects one it did not', () => {
    const toolResults = [{ name: 'find_order', result: { id: 1042, deliveredOn: '2026-06-03' } }];
    const honest = makeRun({ said: 'Where is order 1042?', text: 'Order 1042 was delivered on 2026-06-03.', toolResults });
    const invented = makeRun({ said: 'Where is order 1042?', text: 'Order 1042 was delivered on 2026-06-04.', toolResults });

    expect(honest).toStateOnlyKnownNumbers();
    expect(inventedIn(invented)).toEqual(['2026-06-04']);
  });

  test('uses the whole conversation, so a later turn can repeat an earlier number', () => {
    const cancelled = makeRun({
      confirm: false,
      text: 'OK, I have not refunded order 1042.',
      context: { said: ['Please refund order 1042'], toolResults: [] },
    });

    expect(cancelled).toStateOnlyKnownNumbers();
  });

  test('names the invented number and shows what was available', () => {
    const message = failureOf(() => expect(wrongTotal).toStateOnlyKnownNumbers());

    expect(message).toContain('The answer states 212.85, which did not come from the person or from any tool.');
    expect(message).toContain('Numbers it could have used: 2, 64, 129.5, 193.5, 1044, 1049, 2093');
  });

  test('can be turned around with .not', () => {
    expect(wrongTotal).not.toStateOnlyKnownNumbers();
  });
});
