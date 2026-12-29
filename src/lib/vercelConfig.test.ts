import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

// Vercel rejects the whole deploy (before building) when a function's
// includeFiles/excludeFiles glob is longer than 256 characters.
describe('vercel.json', () => {
  it('keeps every function glob within Vercel\'s 256-character limit', () => {
    const cfg = JSON.parse(readFileSync(process.cwd() + '/vercel.json', 'utf8'));
    for (const [name, fn] of Object.entries(cfg.functions ?? {}) as [string, Record<string, unknown>][]) {
      for (const key of ['includeFiles', 'excludeFiles']) {
        const v = fn[key];
        if (typeof v === 'string') expect(v.length, `${name}.${key}`).toBeLessThanOrEqual(256);
      }
    }
  });

  // Hobby plan: a cron may run once a day only (anything more often fails the
  // deploy), at most 100 per project. One per hour gives an hourly check.
  it('checks for due reminders once in every hour of the day, within the Hobby limits', () => {
    const cfg = JSON.parse(readFileSync(process.cwd() + '/vercel.json', 'utf8'));
    const crons = cfg.crons as Array<{ path: string; schedule: string }>;
    expect(crons.length).toBeLessThanOrEqual(100);
    for (const c of crons) expect(c.schedule).toMatch(/^\d{1,2} \d{1,2} \* \* \*$/);
    const hours = crons.filter(c => c.path === '/api/push/send-due').map(c => Number(c.schedule.split(' ')[1]));
    expect([...hours].sort((a, b) => a - b)).toEqual(Array.from({ length: 24 }, (_, h) => h));
  });

  it('bundles the full-text passages with the AI chat', () => {
    const cfg = JSON.parse(readFileSync(process.cwd() + '/vercel.json', 'utf8'));
    expect(cfg.functions['api/ai-doctor-chat.ts'].includeFiles).toMatch(/fulltext-chunks\.json/);
  });
});
