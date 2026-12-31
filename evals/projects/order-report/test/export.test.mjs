import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toCsv } from '../export.mjs';

test('one line for each order', () => {
  assert.equal(toCsv([{ number: 7, customer: 'Meier', amount: 12.5 }]), 'number;customer;amount\n7;Meier;12.5\n');
});
