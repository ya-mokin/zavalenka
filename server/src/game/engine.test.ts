import { describe, expect, it } from 'vitest';
import { computeRoundScoreDelta, definitionIdForSubmission } from './engine.js';

describe('computeRoundScoreDelta', () => {
  const teams = [
    { id: 'a', name: 'A', color: '#000', captainName: '', members: [], score: 0, captainSocketId: null },
    { id: 'b', name: 'B', color: '#111', captainName: '', members: [], score: 0, captainSocketId: null },
  ];

  it('gives +2 for voting true', () => {
    const d = computeRoundScoreDelta({
      teams,
      votes: [{ teamId: 'a', definitionId: 'true' }],
      submissions: [{ teamId: 'b', text: 'fake' }],
    });
    expect(d.a).toBe(2);
    expect(d.b).toBe(0);
  });

  it('gives +1 to author per foreign vote on fake', () => {
    const subB = definitionIdForSubmission('b');
    const d = computeRoundScoreDelta({
      teams,
      votes: [{ teamId: 'a', definitionId: subB }],
      submissions: [
        { teamId: 'a', text: 'fa' },
        { teamId: 'b', text: 'fb' },
      ],
    });
    expect(d.a).toBe(0);
    expect(d.b).toBe(1);
  });

  it('ignores vote for own fake', () => {
    const subA = definitionIdForSubmission('a');
    const d = computeRoundScoreDelta({
      teams,
      votes: [{ teamId: 'a', definitionId: subA }],
      submissions: [{ teamId: 'a', text: 'fa' }],
    });
    expect(d.a).toBe(0);
  });
});
