import { describe, expect, it } from 'vitest';
import { CHAT_STAGE_ALIASES, CHAT_STAGES, chatLifeStage } from '../../api/_lib/chat-context';
import { knownLifeStage, LIFE_STAGE_ALIASES, LIFE_STAGES } from './lifeStage';

// The Ask AI server maps profiles.life_stage with its own copy of the app's
// stage map (api code cannot import '@/' paths). Keep the two equal.
describe('chatLifeStage (api/_lib/chat-context.ts)', () => {
  it('is the app map (knownLifeStage)', () => {
    expect([...CHAT_STAGES]).toEqual([...LIFE_STAGES]);
    expect(CHAT_STAGE_ALIASES).toEqual(LIFE_STAGE_ALIASES);
    for (const v of [...LIFE_STAGES, ...Object.keys(LIFE_STAGE_ALIASES), ' Pregnant ', 'foo', '', null]) {
      expect(chatLifeStage(v), String(v)).toBe(knownLifeStage(v) ?? '');
    }
  });
});
