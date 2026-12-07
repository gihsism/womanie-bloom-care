import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/hooks/useUserHealthContext', () => ({ useUserHealthContext: () => null }));
vi.mock('@/components/UserMenu', () => ({ default: () => null }));

const tables: Record<string, unknown[]> = {};
function query(table: string) {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'order', 'limit', 'in', 'gte', 'maybeSingle']) q[m] = () => q;
  q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: tables[table] ?? [], error: null }).then(res);
  return q;
}
vi.mock('@/integrations/db/client', () => ({ db: { from: (t: string) => query(t) } }));

import PanelDetail from './PanelDetail';

function renderAt(slug: string) {
  return render(
    <MemoryRouter initialEntries={[`/dashboard/panel/${slug}`]}>
      <Routes><Route path="/dashboard/panel/:slug" element={<PanelDetail />} /></Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => { for (const k of Object.keys(tables)) delete tables[k]; });

describe('PanelDetail addresses', () => {
  it('a made-up panel says "Panel not found" instead of an empty panel named after the URL', async () => {
    renderAt('nonexistent');
    expect(await screen.findByText('Panel not found')).toBeInTheDocument();
    expect(screen.getByText('Back to Records')).toBeInTheDocument();
    expect(screen.queryByText('Nonexistent')).toBeNull();
  });

  it('does not crash on a slug with empty parts', async () => {
    renderAt('a--b');
    expect(await screen.findByText('Panel not found')).toBeInTheDocument();
  });

  it('a real panel with no readings keeps the existing empty state', async () => {
    renderAt('thyroid-panel');
    expect(await screen.findByText(/No readings in this panel yet/)).toBeInTheDocument();
    expect(screen.getByText('Thyroid Panel')).toBeInTheDocument();
    expect(screen.queryByText('Panel not found')).toBeNull();
  });

  it('a panel name found only in her own results is not "not found"', async () => {
    tables.current_extracted_data = [{
      id: 'r1', document_id: null, title: 'Ferritin', value: '30', unit: 'ng/mL', reference_range: '15-150',
      status: 'normal', data_type: 'lab_result', date_recorded: '2026-10-01', raw_data: { panel: 'Iron Studies' },
    }];
    renderAt('iron-studies');
    expect(await screen.findByText('Iron Studies')).toBeInTheDocument();
    expect(screen.queryByText('Panel not found')).toBeNull();
  });
});
