import assert from 'node:assert/strict';
import { isUserBargeIn, stripEcho } from './voiceEcho';

const reply = 'Salut! Comment ça va aujourd’hui? Je suis là si tu veux jeter un œil à ton budget.';

// L'écho de la réponse n'interrompt pas.
assert.equal(isUserBargeIn('salut comment ça va aujourd', reply), false);
assert.equal(isUserBargeIn('je suis là si tu veux', reply), false);
assert.equal(isUserBargeIn('', reply), false);

// La personne qui parle interrompt, même avec un peu d'écho devant.
assert.equal(isUserBargeIn('combien il me reste en épicerie', reply), true);
assert.equal(isUserBargeIn('ton budget combien il me reste en épicerie', reply), true);

// On garde ce que la personne a dit, sans l'écho de tête.
assert.equal(stripEcho('ton budget combien il me reste en épicerie', reply), 'combien il me reste en épicerie');
assert.equal(stripEcho('salut comment ça va', reply), '');
assert.equal(stripEcho('combien pour le loyer', reply), 'combien pour le loyer');

console.log('voiceEcho: ok');
