import { describe, it, expect } from 'vitest';
import { replyForSpeech } from './replyForSpeech';

describe('replyForSpeech', () => {
  it('keeps the words and drops markdown marks and [n] markers', () => {
    expect(replyForSpeech('## Iron\n\n**Ferritin** is low [1].\n\n- Eat *beans*\n- Retest [2, 3]'))
      .toBe('Iron Ferritin is low. Eat beans Retest');
    expect(replyForSpeech('See [the guide](https://example.org) now')).toBe('See the guide now');
  });
});
