import { describe, expect, it } from 'vitest';
import { textCleanup } from '../words/pipeline.js';

describe('textCleanup', () => {
  it('strips common dictionary markers', () => {
    const s = textCleanup('редк., книжн. какое-то значение; см. также другое (лат. foo)');
    expect(s.toLowerCase()).not.toContain('см.');
    expect(s.toLowerCase()).not.toContain('лат.');
  });
});
