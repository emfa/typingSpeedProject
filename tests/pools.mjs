// Which P.S. lines a guest can get, by sender and invite profile. Pure: needs no server.
import { checker } from './server.mjs';
import { Q } from '../worker/qubool.js';

export async function run() {
  const t = checker('P.S. pools');
  const p = Q.linePool('k', 'friends');
  t.ok(p.id === 'friends' && p.key === 'j' && p.allowed.join() === '0,1,3,4,5,6,7,8,9', 'Friends draw from Jabeen’s lines minus the agenda line', p);
  t.ok(Q.linePool('k').id === 'k' && Q.linePool('j', 'work').allowed.length === 10, 'Work pools are the sender’s own, whole');
  t.ok(p.allowed.every((i) => Q.lineFor('Sameer Sample', 'k', i, 'friends') === Q.lines.j[i]), 'a Kaif Friends guest gets the Jabeen line at their index');
  t.ok(Q.lineFor('Sameer Sample', 'k', 2, 'friends') !== Q.lines.j[2], 'line 2 never reaches a Friends guest');
  t.ok(Q.nextLine('k', [0, 1], 'friends') === 3 && Q.nextLine('k', [0, 1, 3, 4, 5, 6, 7, 8, 9], 'friends') === 0, 'Friends lines go least-used first, skipping 2');
  t.ok(Q.nextLine('k', [0]) === 1 && Q.lineFor('X', 'k', 0) === Q.lines.k[0], 'Work assignment and lookup are unchanged');
  return t.done();
}
