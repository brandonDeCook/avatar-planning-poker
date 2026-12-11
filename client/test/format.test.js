import test from 'node:test';
import assert from 'node:assert/strict';
import { historyText, inviteLink, progressText, resultText } from '../src/ui/format.js';

const p = (name, voted, extra = {}) => ({ name, voted, seat: 0, connected: true, ...extra });

test('progress counts the connected people at the table', () => {
  assert.equal(progressText([]), 'No one at the table');
  assert.equal(progressText([p('A', true), p('B', false), p('C', false), p('D', false)]), '1 of 4 ready');
  assert.equal(progressText([p('A', true), p('B', true), p('W', false, { seat: null }), p('X', false, { connected: false })]), 'Everyone\'s ready');
});

test('progress names the last one or two still thinking', () => {
  assert.equal(progressText([p('A', true), p('B', true), p('Cy', false)]), 'Waiting for Cy');
  assert.equal(progressText([p('A', true), p('B', false), p('C', false)]), 'Waiting for B and C');
});

test('the result line celebrates consensus, else gives the average', () => {
  assert.equal(resultText({ consensus: true, tally: [{ label: '5', count: 3 }] }), 'Everyone said 5!');
  assert.equal(resultText({ consensus: false, tally: [{ label: '5', count: 2 }], average: 5.3, nearest: '5' }), 'Average 5.3 · suggests 5');
  assert.equal(resultText({ consensus: false, tally: [{ label: 'M', count: 2 }], average: null }), 'Most said M');
});

test('the history copies as one story a line, tab, estimate', () => {
  assert.equal(historyText([{ story: 'Login', estimate: '5' }, { story: 'Search', estimate: null }]), 'Login\t5\nSearch\tskipped');
});

test('the invite link keeps the page and a ?server override, and nothing else', () => {
  assert.equal(inviteLink('https://poker.example.com/?room=OLD&x=1#y', 'ABCDE'), 'https://poker.example.com/?room=ABCDE');
  assert.equal(inviteLink('http://localhost:3200/?server=http://localhost:5201', 'ABCDE'), 'http://localhost:3200/?room=ABCDE&server=http%3A%2F%2Flocalhost%3A5201');
});
