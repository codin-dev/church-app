// Run with: node --test src/lib/eventFormPayload.test.ts (Node 22.18+ strips the types itself)
import test from 'node:test';
import assert from 'node:assert/strict';
import { eventFormPayload } from './eventFormPayload.ts';

test('sends a baptism without the fields of the other event types', () => {
  const payload = eventFormPayload({
    event_type: 'baptism',
    event_date: '2026-05-10',
    description: '',
    officiating_ministers: 'Pastor Exemplu',
    baptism_names: 'Ion Exemplu',
    baptism_count: 1,
    blessing_parents_names: '',
    blessing_child_name: '',
    blessing_child_birthdate: '',
    wedding_bride_name: '',
    wedding_groom_name: '',
    ordination_person_name: '',
    ordination_role: '',
    funeral_deceased_name: '',
  });
  assert.deepEqual(payload, {
    event_type: 'baptism',
    event_date: '2026-05-10',
    description: '',
    officiating_ministers: 'Pastor Exemplu',
    baptism_names: 'Ion Exemplu',
    baptism_count: 1,
  });
});

test('keeps the child birthdate for a blessing', () => {
  const payload = eventFormPayload({
    event_type: 'blessing',
    event_date: '2026-05-10',
    blessing_parents_names: 'Ana și Ion Exemplu',
    blessing_child_name: 'Maria',
    blessing_child_birthdate: '2026-01-02',
    baptism_names: '',
  });
  assert.deepEqual(payload, {
    event_type: 'blessing',
    event_date: '2026-05-10',
    blessing_parents_names: 'Ana și Ion Exemplu',
    blessing_child_name: 'Maria',
    blessing_child_birthdate: '2026-01-02',
  });
});

test('leaves out fields the form never filled in', () => {
  assert.deepEqual(eventFormPayload({ event_type: 'funeral', event_date: '2026-03-02' }), {
    event_type: 'funeral',
    event_date: '2026-03-02',
  });
});
