import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildChatSystemPrompt } from './research/chat-prompt';

// Both AI prompts are told about Swiss / SI units, to quote every value with
// its unit, and that her lab's own range decides ("outside your lab's
// range"). Text checks only: no model is called.

const src = readFileSync('api/analyze-document.ts', 'utf8');
const start = src.indexOf('export const STATIC_RULES = `');
const rules = src.slice(start, src.indexOf('`;', start));

describe('upload analyser prompt: units', () => {
  it('knows Swiss labs report SI units and that numbers differ between systems', () => {
    expect(rules).toMatch(/J\. UNITS\. Most patients are in Switzerland/);
    for (const u of ['mmol/L', 'nmol/L', 'pmol/L', 'g/L', 'mIU/L', 'µkat/L', 'mg/dL', 'ng/mL']) expect(rules).toContain(u);
    expect(rules).toMatch(/vitamin D 50 nmol\/L is 20 ng\/mL/);
  });

  it('copies the unit, never assumes a US unit, converts before comparing, and skips comparisons without a unit', () => {
    expect(rules).toMatch(/Copy the unit exactly as printed\. Never assume a US unit/);
    expect(rules).toMatch(/never compare a number with a figure that is in another unit without converting it first/);
    expect(rules).toMatch(/If the unit is missing or unclear, do not compare the value with any figure/);
  });

  it('quotes every value with its unit in every text field', () => {
    expect(rules).toMatch(/Always quote a value WITH its unit, as printed, wherever you mention it \(summary, key_takeaways, action_items, notes, cross_references\)/);
    expect(rules).toMatch(/"vitamin D 38 nmol\/L", never "vitamin D 38"/);
  });

  it('says "outside your lab\'s range" when the lab range or flag decides', () => {
    expect(rules).toMatch(/say "outside your lab's range"/);
    expect(rules).toMatch(/Status comes from the LAB'S OWN REFERENCE RANGE/); // unchanged rule H
  });

  it('the unit rule sits before the reference figures, so the figures block stays sourced-only', () => {
    expect(rules.indexOf('J. UNITS')).toBeGreaterThan(0);
    expect(rules.indexOf('J. UNITS')).toBeLessThan(rules.indexOf('═══ REFERENCE FIGURES'));
  });
});

describe('Ask AI prompt: units and her lab range', () => {
  const prompt = buildChatSystemPrompt('- 2026-11-01 Vitamin D: 38 nmol/L (ref 50-125) [low]', '');

  it('quotes values with the unit in her records and never assumes a US unit', () => {
    expect(prompt).toMatch(/Swiss labs usually report SI units/);
    expect(prompt).toMatch(/Always quote a value with the unit shown in her records \("your vitamin D was 38 nmol\/L", never "38"\)/);
    expect(prompt).toMatch(/Never assume a US unit/);
    expect(prompt).toMatch(/if her record has no unit, do not compare it with any figure/);
  });

  it("her lab's own range and flag decide, worded as her lab's range", () => {
    expect(prompt).toMatch(/Her lab's own reference range and its high \/ low flag \(in her records\) decide whether a value is in range/);
    expect(prompt).toMatch(/say "outside your lab's range" or "within your lab's range"/);
    expect(prompt).toMatch(/Only when her record has no range or flag may you give a general figure/);
  });

  it('the rules come before her records', () => {
    expect(prompt.indexOf('Lab units:')).toBeLessThan(prompt.indexOf('<patient_records>'));
  });
});
