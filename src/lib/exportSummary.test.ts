import { describe, it, expect } from 'vitest';
import { buildExportSummaryHtml, escapeHtml } from './exportSummary';

const sample = {
  exported_at: '2026-12-02T10:00:00.000Z',
  user: { id: 'u1', email: 'her@example.com', name: 'Lena' },
  profile: { full_name: 'Lena', life_stage: 'pregnancy' },
  period_tracking: [{ period_start_date: '2026-11-01', flow: 'medium' }, { period_start_date: '2026-10-03', flow: 'light' }],
  medications: [],
  chat_messages: [{ role: 'user', content: '<script>alert(1)</script> is this normal?' }],
  birth_plan: null,
  notes: { documents_note: 'The file_url field downloads the original upload.' },
};

describe('readable summary of the data export', () => {
  const html = buildExportSummaryHtml(sample);

  it('has a section per export part with a row count', () => {
    expect(html).toContain('<h2>Periods <span class="n">(2)</span></h2>');
    expect(html).toContain('<h2>Medicines, pills and supplements <span class="n">(0)</span></h2>');
    expect(html).toContain('<h2>AI assistant chats <span class="n">(1)</span></h2>');
    expect(html).toContain('<h2>Profile</h2>');
    expect(html).toContain('2026-10-03');
    expect(html).toContain('her@example.com');
  });

  it('never runs what she typed: all text is escaped, the page has no scripts', () => {
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(escapeHtml(`"'&<>`)).toBe('&quot;&#39;&amp;&lt;&gt;');
  });

  it('carries the export notes (how to download the original files)', () => {
    expect(html).toContain('downloads the original upload');
  });

  it('every part of the JSON appears (nothing silently dropped)', () => {
    // user, profile, period_tracking, medications, chat_messages, birth_plan
    expect(html.match(/<h2>/g)!.length).toBe(6);
    expect(html).toContain('<h2>Birth plan</h2><p class="none">Nothing stored.</p>');
  });

  it('shortens very long texts and points to the JSON for the full text', () => {
    const long = buildExportSummaryHtml({ chat_messages: [{ content: 'x'.repeat(1000) }] });
    expect(long).toContain('(full text in the JSON file)');
    expect(long).not.toContain('x'.repeat(401));
  });

  it('labels every top-level part the server export sends', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../../api/_routes/me/export.ts', import.meta.url), 'utf8');
    const payload = src.slice(src.indexOf('const payload = {'), src.indexOf('res.setHeader(', src.indexOf('const payload = {')));
    const keys = [...payload.matchAll(/^\s{6}([a-z_]+):/gm)].map(m => m[1]).filter(k => !['exported_at', 'notes', 'documents_note', 'retention_note'].includes(k));
    expect(keys.length).toBeGreaterThan(30);
    const mod = await import('./exportSummary');
    const page = mod.buildExportSummaryHtml(Object.fromEntries(keys.map(k => [k, []])));
    const unlabeled = keys.filter(k => page.includes(`<h2>${k.replace(/_/g, ' ')} `));
    expect(unlabeled).toEqual([]);
  });
});
