import test from 'node:test';
import assert from 'node:assert/strict';
import { turnText } from '../src/ui/battleHud.js';

const battle = { heroes: [{ id: 'a', name: 'Ada' }, { id: 'b', name: 'Bob' }, { id: 'c', name: 'Cy' }] };

test('a heal says what it really did: amounts for those it helped, "already well" for nobody', () => {
  assert.equal(turnText(battle, 'orc', { actor: 'a', skill: 'cure', targets: [{ id: 'b', amount: 72 }] }), 'Ada casts Cure on Bob: +72');
  assert.equal(turnText(battle, 'orc', { actor: 'a', skill: 'cure', targets: [{ id: 'b', amount: 0 }] }), 'Ada casts Cure on Bob: already well');
  assert.equal(turnText(battle, 'orc', { actor: 'a', skill: 'cura', targets: [{ id: 'a', amount: 0 }, { id: 'b', amount: 40 }, { id: 'c', amount: 52 }] }), 'Ada casts Cura: Bob +40, Cy +52');
  assert.equal(turnText(battle, 'orc', { actor: 'a', skill: 'cura', targets: [{ id: 'a', amount: 0 }, { id: 'b', amount: 0 }] }), 'Ada casts Cura: everyone was already well');
});
