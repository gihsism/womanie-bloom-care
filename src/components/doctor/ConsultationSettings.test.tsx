import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
function query() {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'order', 'maybeSingle']) q[m] = () => q;
  q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(res);
  return q;
}
vi.mock('@/integrations/db/client', () => ({ db: { from: () => query() } }));

import ConsultationSettings from './ConsultationSettings';

describe('ConsultationSettings', () => {
  it('lists opening hours Monday first, Sunday last', async () => {
    render(<ConsultationSettings doctorId="d1" />);
    await waitFor(() => expect(screen.getByLabelText('Work on Monday')).toBeInTheDocument());
    const order = Array.from(document.querySelectorAll('button[aria-label^="Work on "]')).map(b => b.getAttribute('aria-label'));
    expect(order).toEqual(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(d => `Work on ${d}`));
  });
});
