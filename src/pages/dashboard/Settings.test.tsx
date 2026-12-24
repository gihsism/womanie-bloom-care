import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

const auth = { user: { id: 'u1', email: 'me@example.com', name: 'Lena', isAdmin: false } as Record<string, unknown> };
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
const toastFn = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: toastFn }) }));
vi.mock('@/hooks/useAttentionCount', () => ({ useAttentionCount: () => ({ total: 2 }) }));
vi.mock('@/lib/account-data', () => ({ pushAccountData: vi.fn(), useAccountDataVersion: () => 0, useAccountDataLoadFailed: () => ({ failed: false, retry: () => {} }) }));
vi.mock('@/components/dashboard/MedicineLog', () => ({ default: () => <div>medicine-log</div> }));
vi.mock('@/components/dashboard/ChartAccessLog', () => ({ default: () => <div>access-log</div> }));

const update = vi.fn((): { eq: () => Promise<{ error: { message: string } | null }> } => ({ eq: () => Promise.resolve({ error: null }) }));
// The profile load; a test can swap in a promise it resolves itself.
const profileLoad = { next: null as Promise<unknown> | null };
vi.mock('@/integrations/db/client', () => ({
  db: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: () => profileLoad.next ?? Promise.resolve({ data: { life_stage: 'conception', full_name: 'Lena' }, error: null }) }) }),
      update,
    }),
  },
}));

import Settings from './Settings';
import { pushAccountData } from '@/lib/account-data';

window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{loc.pathname + loc.hash}</div>;
}

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/dashboard/settings" element={<Settings />} />
        <Route path="*" element={null} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );

describe('Me (Settings as a list of rows)', () => {
  beforeEach(() => { update.mockClear(); auth.user.isAdmin = false; profileLoad.next = null; });

  it('opens on a short list, not the old stack of cards', async () => {
    renderAt('/dashboard/settings');
    expect(screen.getByRole('heading', { name: 'Me' })).toBeInTheDocument();
    expect(screen.getByTestId('me-list')).toBeInTheDocument();
    expect(screen.queryByText('Delete my account')).toBeNull();
    expect(screen.queryByLabelText('Date of birth')).toBeNull();
    // Plain stage label, read from the stored key
    await waitFor(() => expect(screen.getByTestId('me-row-life-stage')).toHaveTextContent('Trying to conceive'));
  });

  it('reaches every destination the old Home menu offered', () => {
    const targets: Array<[string, string]> = [
      ['me-row-profile', '/dashboard/settings#profile'],
      ['me-row-life-stage', '/dashboard/settings#life-stage'],
      ['me-row-medicines', '/dashboard/settings#medicines'],
      ['me-row-reminders', '/dashboard/settings#reminders'],
      ['me-row-attention', '/dashboard/notifications'],
      ['me-row-emergency', '/dashboard/emergency'],
      ['me-row-devices', '/dashboard/devices'],
      ['me-row-community', '/community'],
      ['me-row-privacy', '/dashboard/settings#privacy'],
      ['me-row-password', '/dashboard/settings#password'],
      ['me-row-help', '/dashboard/help'],
      ['me-row-about', '/about'],
    ];
    for (const [row, path] of targets) {
      const { unmount } = renderAt('/dashboard/settings');
      fireEvent.click(screen.getByTestId(row));
      expect(screen.getByTestId('where')).toHaveTextContent(path);
      unmount();
    }
  });

  it('has Log out at the bottom and the admin row only for admins', () => {
    const { unmount } = renderAt('/dashboard/settings');
    expect(screen.getByTestId('me-logout')).toHaveTextContent('Log out');
    expect(screen.queryByTestId('me-row-admin')).toBeNull();
    unmount();
    auth.user.isAdmin = true;
    renderAt('/dashboard/settings');
    fireEvent.click(screen.getByTestId('me-row-admin'));
    expect(screen.getByTestId('where')).toHaveTextContent('/admin/doctors');
  });

  it('a deep link opens Life stage, and choosing a stage saves the stored key', async () => {
    renderAt('/dashboard/settings#life-stage');
    expect(screen.getByRole('heading', { name: 'Life stage' })).toBeInTheDocument();
    expect(screen.queryByTestId('me-list')).toBeNull();
    for (const label of ['Before first period', 'Period tracking', 'Birth control', 'After birth', 'After menopause']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    fireEvent.click(screen.getByText('Birth control'));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ life_stage: 'contraception' }));
  });

  it('one tap on a stage saves once, not once per handler', async () => {
    renderAt('/dashboard/settings#life-stage');
    // The label tap also clicks the radio (htmlFor) and bubbles to the card.
    fireEvent.click(screen.getByText('After birth'));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ life_stage: 'postpartum' }));
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('a stage tapped while the profile is still loading is not undone by the late load', async () => {
    let finishLoad: (v: unknown) => void = () => {};
    profileLoad.next = new Promise((resolve) => { finishLoad = resolve; });
    renderAt('/dashboard/settings#life-stage');
    fireEvent.click(screen.getByLabelText('Pregnancy'));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ life_stage: 'pregnancy' }));
    finishLoad({ data: { life_stage: 'conception', full_name: 'Lena' }, error: null });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByRole('radio', { name: 'Pregnancy' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Trying to conceive' })).not.toBeChecked();
  });

  // QA 2026-12-24: offline, the save failed with "Failed to save settings"
  // but the picker (and the Me row) kept showing the new stage.
  it('a stage that fails to save goes back to the saved stage', async () => {
    update.mockImplementationOnce(() => ({ eq: () => Promise.resolve({ error: { message: 'Failed to fetch' } }) }));
    renderAt('/dashboard/settings#life-stage');
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Trying to conceive' })).toBeChecked());
    fireEvent.click(screen.getByLabelText('Pregnancy'));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ life_stage: 'pregnancy' }));
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Trying to conceive' })).toBeChecked());
    expect(screen.getByRole('radio', { name: 'Pregnancy' })).not.toBeChecked();
  });

  it('old section names still open the right sub-page', () => {
    renderAt('/dashboard/settings#notifications');
    expect(screen.getByRole('heading', { name: 'Reminders' })).toBeInTheDocument();
  });

  it('each sub-page shows only its own content', () => {
    const { unmount } = renderAt('/dashboard/settings#profile');
    expect(screen.getByLabelText('Date of birth')).toBeInTheDocument();
    expect(screen.queryByText('Delete my account')).toBeNull();
    unmount();
    renderAt('/dashboard/settings#privacy');
    expect(screen.getByText('Delete my account')).toBeInTheDocument();
    expect(screen.getByText('access-log')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Back to Me' }));
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/dashboard\/settings$/);
  });

  it('Your profile lets her change her name (Home\'s "Add your name" leads here)', async () => {
    renderAt('/dashboard/settings#profile');
    const box = await screen.findByLabelText('Your name');
    await waitFor(() => expect(box).toHaveValue('Lena'));
    expect(screen.getByRole('button', { name: 'Save name' })).toBeDisabled();
    fireEvent.change(box, { target: { value: '  Elena ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ full_name: 'Elena' }));
  });

  it('Delete my account: type-to-confirm, server erase, local copies removed', async () => {
    toastFn.mockClear();
    localStorage.setItem('womanie_basic_info_u1', '{"dob":"1990-01-01"}');
    localStorage.setItem('womanie_last_email', 'me@example.com');
    localStorage.setItem('womanie_basic_info_someone_else', '{}');
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => (url === '/api/me/delete-account' ? { success: true, files_removed: true } : {}),
    }));
    vi.stubGlobal('fetch', fetchMock);
    renderAt('/dashboard/settings#privacy');
    fireEvent.click(screen.getByText('Delete my account'));
    const go = await screen.findByRole('button', { name: 'Erase account' });
    expect(go).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/type exactly/i), { target: { value: 'DELETE MY ACCOUNT' } });
    fireEvent.click(go);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/me/delete-account', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ confirm: 'DELETE MY ACCOUNT' }),
    })));
    await waitFor(() => expect(toastFn).toHaveBeenCalledWith(expect.objectContaining({ title: 'Account deleted' })));
    expect(localStorage.getItem('womanie_basic_info_u1')).toBeNull();
    expect(localStorage.getItem('womanie_last_email')).toBeNull();
    expect(localStorage.getItem('womanie_basic_info_someone_else')).toBe('{}');
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('Download my data saves the JSON; Readable summary saves an HTML page built from it', async () => {
    const saved: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => { saved.push(b); return 'blob:x'; }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const exportJson = { exported_at: '2026-12-02T00:00:00Z', period_tracking: [{ period_start_date: '2026-11-01' }] };
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => exportJson,
      blob: async () => new Blob([JSON.stringify(exportJson)], { type: 'application/json' }),
    })));
    renderAt('/dashboard/settings#privacy');
    fireEvent.click(screen.getByText('Download my data'));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].type).toBe('application/json');
    fireEvent.click(screen.getByRole('button', { name: 'Readable summary' }));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(saved[1].type).toBe('text/html');
    const text = await new Promise<string>((resolve) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result));
      fr.readAsText(saved[1]);
    });
    expect(text).toContain('<h2>Periods <span class="n">(1)</span></h2>');
    vi.unstubAllGlobals();
  });

  it('Delete my account says so when uploaded files could not be removed', async () => {
    toastFn.mockClear();
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => (url === '/api/me/delete-account' ? { success: true, files_removed: false } : {}),
    })));
    renderAt('/dashboard/settings#privacy');
    fireEvent.click(screen.getByText('Delete my account'));
    fireEvent.change(await screen.findByLabelText(/type exactly/i), { target: { value: 'DELETE MY ACCOUNT' } });
    fireEvent.click(screen.getByRole('button', { name: 'Erase account' }));
    await waitFor(() => expect(toastFn).toHaveBeenCalledWith(expect.objectContaining({
      title: expect.stringMatching(/files still to remove/),
      description: expect.stringMatching(/privacy@womanie\.info/),
    })));
    vi.unstubAllGlobals();
  });

  it('Me rows are links to where they go, and Life stage is a named radio group', () => {
    const { unmount } = renderAt('/dashboard/settings');
    const help = screen.getByRole('link', { name: 'Help' });
    expect(help).toHaveAttribute('href', '/dashboard/help');
    expect(screen.getByRole('link', { name: /Life stage/ })).toHaveAttribute('href', '/dashboard/settings#life-stage');
    expect(screen.queryAllByRole('button', { name: 'Help' })).toHaveLength(0);
    unmount();
    renderAt('/dashboard/settings#life-stage');
    const group = screen.getByRole('radiogroup', { name: 'Life stage' });
    expect(group).toContainElement(screen.getByRole('radio', { name: 'Pregnancy' }));
    expect(screen.getByRole('radio', { name: 'Pregnancy' })).toHaveClass('tap-target');
  });

  it('opening Me or Reminders saves nothing; flipping a switch saves it once', async () => {
    const push = vi.mocked(pushAccountData);
    push.mockClear();
    localStorage.setItem('womanie_notification_prefs_u1', JSON.stringify({ cycleReminders: true, appointmentReminders: true, healthTips: true }));
    const { unmount } = renderAt('/dashboard/settings');
    await screen.findByTestId('me-list');
    unmount();
    renderAt('/dashboard/settings#notifications');
    const sw = await screen.findByRole('switch', { name: 'Visit rows in the app' });
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(sw);
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith('u1', 'womanie_notification_prefs_u1');
    expect(JSON.parse(localStorage.getItem('womanie_notification_prefs_u1') ?? '{}')).toMatchObject({ appointmentReminders: false, cycleReminders: true });
  });
});

describe('Me > Profile: date of birth', () => {
  beforeEach(() => { localStorage.clear(); vi.mocked(pushAccountData).mockClear(); profileLoad.next = null; });

  it('a future date is refused with the sign-up message and never saved', () => {
    localStorage.setItem('womanie_basic_info_u1', JSON.stringify({ dateOfBirth: '1990-04-12' }));
    renderAt('/dashboard/settings#profile');
    const dob = screen.getByLabelText('Date of birth');
    expect(dob).toHaveValue('1990-04-12');
    const future = `${new Date().getFullYear() + 1}-01-15`;
    fireEvent.change(dob, { target: { value: future } });
    expect(screen.getByRole('alert')).toHaveTextContent('Your date of birth cannot be in the future.');
    expect(dob).toHaveAttribute('aria-invalid', 'true');
    expect(JSON.parse(localStorage.getItem('womanie_basic_info_u1') ?? '{}').dateOfBirth).toBe('1990-04-12');
    expect(pushAccountData).not.toHaveBeenCalled();

    fireEvent.change(dob, { target: { value: '1991-05-20' } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(JSON.parse(localStorage.getItem('womanie_basic_info_u1') ?? '{}').dateOfBirth).toBe('1991-05-20');
  });
});
