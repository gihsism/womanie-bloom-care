import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const toast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));

import AddPatientForm from './AddPatientForm';

describe('AddPatientForm', () => {
  it('a 409 (already listed, possibly still pending after a booking) does not claim "Already connected"', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false, status: 409, json: async () => ({ error: 'Already connected with this patient' }),
    }) as unknown as typeof fetch;
    render(<AddPatientForm onAdded={vi.fn()} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Patient's access code"), { target: { value: 'ABCD2345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    const arg = toast.mock.calls[0][0] as { title: string; description: string };
    expect(arg.title).toBe('Already on your list');
    expect(arg.description).toMatch(/once she approves/);
  });
});
