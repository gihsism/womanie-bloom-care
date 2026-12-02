import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ForgotPassword from './ForgotPassword';
import ResetPassword from './ResetPassword';

const TOKEN = 'A'.repeat(43);
const fetchMock = vi.fn();

function reply(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce({ ok: status >= 200 && status < 300, status, json: async () => body });
}
const at = (path: string, el: JSX.Element, state?: unknown) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: path.split('?')[0], search: path.includes('?') ? '?' + path.split('?')[1] : '', state }]}>
      <Routes><Route path={path.split('?')[0]} element={el} /></Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('Forgot password page', () => {
  it('keeps the email typed on the login page, and says the same thing whether or not an account exists', async () => {
    at('/auth/forgot-password', <ForgotPassword />, { email: 'ux@test.com' });
    expect(screen.getByLabelText('Email')).toHaveValue('ux@test.com');
    reply(200, { ok: true });
    fireEvent.click(screen.getByRole('button', { name: 'Send me a link' }));
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(screen.getByText(/If an account exists for/)).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ email: 'ux@test.com', doctor: false });
  });

  it('from the doctor login: asks for a doctor link and leads back to the doctor login', async () => {
    at('/auth/forgot-password?doctor=1', <ForgotPassword />);
    expect(screen.getByRole('link', { name: /Back to log in/ })).toHaveAttribute('href', '/auth/doctor-login');
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'doc@test.com' } });
    reply(200, { ok: true });
    fireEvent.click(screen.getByRole('button', { name: 'Send me a link' }));
    await screen.findByRole('heading', { name: 'Check your email' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).doctor).toBe(true);
  });

  it('when email reset is not available: says so and offers writing to support', async () => {
    at('/auth/forgot-password', <ForgotPassword />, { email: 'ux@test.com' });
    reply(503, { error: 'Password reset by email is not available right now.', fallback: 'support' });
    fireEvent.click(screen.getByRole('button', { name: 'Send me a link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('not available right now');
    expect(screen.getByRole('link', { name: 'Write to support' })).toHaveAttribute('href', expect.stringMatching(/^mailto:support@womanie\.info/));
  });

  it('no connection: a plain message, the form stays', async () => {
    at('/auth/forgot-password', <ForgotPassword />, { email: 'ux@test.com' });
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    fireEvent.click(screen.getByRole('button', { name: 'Send me a link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection');
    expect(screen.getByRole('button', { name: 'Send me a link' })).toBeEnabled();
  });
});

describe('Reset password page', () => {
  const fill = (a: string, b = a) => {
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: a } });
    fireEvent.change(screen.getByLabelText('Type it again'), { target: { value: b } });
    fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));
  };

  it('saves the new password with the link secret, then sends her to log in', async () => {
    at(`/auth/reset-password?token=${TOKEN}`, <ResetPassword />);
    reply(200, { success: true });
    fill('a-new-password');
    expect(await screen.findByRole('heading', { name: 'Password changed' })).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ token: TOKEN, password: 'a-new-password' });
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/auth/login');
  });

  it('checks length and the second entry before sending anything', async () => {
    at(`/auth/reset-password?token=${TOKEN}`, <ResetPassword />);
    fill('short');
    expect(screen.getByRole('alert')).toHaveTextContent('at least 8 characters');
    fill('a-new-password', 'a-new-passwort');
    expect(screen.getByRole('alert')).toHaveTextContent("don't match");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('an expired or used link: says so and offers a new link (doctor stays on the doctor side)', async () => {
    at(`/auth/reset-password?token=${TOKEN}&doctor=1`, <ResetPassword />);
    reply(400, { error: 'This link has expired or was already used. Ask for a new one.', code: 'invalid_token' });
    fill('a-new-password');
    expect(await screen.findByRole('heading', { name: "This link doesn't work any more" })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Send me a new link' })).toHaveAttribute('href', '/auth/forgot-password?doctor=1');
  });

  it('a link without its secret: explains at once, no form', () => {
    at('/auth/reset-password', <ResetPassword />);
    expect(screen.getByRole('heading', { name: "This link doesn't work any more" })).toBeInTheDocument();
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
  });

  it('takes the secret out of the address bar once read', async () => {
    const spy = vi.spyOn(window.history, 'replaceState');
    at(`/auth/reset-password?token=${TOKEN}`, <ResetPassword />);
    await waitFor(() => expect(spy).toHaveBeenCalledWith(null, '', '/auth/reset-password'));
    spy.mockRestore();
  });
});
