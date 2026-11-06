// Run with: node --test src/components/public/registration/agreement.test.ts (Node 22.18+ strips the types itself)
import test from 'node:test';
import assert from 'node:assert/strict';
import { agreementProblem, commitmentsTickLabel, commitmentsToSend, tickCommitments, untickIfListChanged } from './agreement.ts';

const nothingTicked = { commitmentsAccepted: false, consentAccepted: false };
const consentOnly = { commitmentsAccepted: false, consentAccepted: true };

test('agreement hides commitments when the list is empty: only the consent is asked', () => {
  const context = { loaded: true, commitments: [] };
  assert.match(agreementProblem(nothingTicked, context) ?? '', /acordul/);
  assert.equal(agreementProblem(consentOnly, context), null);
});

test('agreement asks the commitment when the church lists some', () => {
  const context = { loaded: true, commitments: ['Regulile bisericii'] };
  assert.match(agreementProblem(consentOnly, context) ?? '', /angajamentul/);
  assert.equal(agreementProblem({ commitmentsAccepted: true, consentAccepted: true }, context), null);
});

test('agreement cannot be sent before the church identity is read', () => {
  const problem = agreementProblem({ commitmentsAccepted: true, consentAccepted: true }, { loaded: false, commitments: [] });
  assert.match(problem ?? '', /Se încarcă/);
});

test('the tick label counts the usual three', () => {
  assert.equal(commitmentsTickLabel(3), 'Mă angajez să respect cele trei de mai sus.');
  assert.match(commitmentsTickLabel(4), /toate cele/);
});

test('agreement stops with a retry message when the church data could not be read', () => {
  const problem = agreementProblem(
    { commitmentsAccepted: true, consentAccepted: true }, { loaded: true, failed: true, commitments: [] },
  );
  assert.match(problem ?? '', /Încearcă din nou/);
});

test('a tick keeps the list that was on screen and is taken back when the list changes', () => {
  const ticked = { consentAccepted: true, ...tickCommitments(true, ['Unu', 'Doi']) };
  assert.deepEqual(commitmentsToSend(ticked, ['Unu', 'Doi', 'Trei']), ['Unu', 'Doi']);
  assert.equal(untickIfListChanged(ticked, ['Unu', 'Doi']), null);
  assert.deepEqual(untickIfListChanged(ticked, ['Unu', 'Doi', 'Trei']), { commitmentsAccepted: false, commitmentsSeen: [] });
  assert.deepEqual(untickIfListChanged(ticked, ['Doi', 'Unu'])?.commitmentsAccepted, false);
});

test('without a tick nothing is taken back and the current list is sent', () => {
  const open = { commitmentsAccepted: false, commitmentsSeen: [] };
  assert.equal(untickIfListChanged(open, ['Unu']), null);
  assert.deepEqual(commitmentsToSend(open, ['Unu']), ['Unu']);
  assert.deepEqual(tickCommitments(false, ['Unu']), { commitmentsAccepted: false, commitmentsSeen: [] });
});
