import test from 'node:test';
import assert from 'node:assert';
import { points, scorecard } from '../cricket.js';
test('prediction scoring', () => {
  assert.equal(points('0-5', 5), 10);
  assert.equal(points('6-10', 11), 3);
  assert.equal(points('0-5', 11), 0);
});
test('wide is not a legal ball', () => {
  const b = { batter: 'A', bowler: 'B', runs: 0, extra: 1, legal: false, wicket: false };
  const s = scorecard([b]);
  assert.equal(s.runs, 1);
  assert.equal(s.overs, '0.0');
});
