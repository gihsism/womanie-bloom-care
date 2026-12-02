import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/components/Navigation', () => ({ default: () => null }));
const toast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));

import Blog from './Blog';
import Footer from '@/components/Footer';

// Research round 23: the blog's email box did nothing and promised "one email
// a week with the newest articles". It now saves the address with the same
// working endpoint as the footer, with the footer's honest wording, and the
// footer's own form is not shown a second time on this page.
describe('Blog email box', () => {
  beforeEach(() => {
    toast.mockReset();
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) }) as unknown as typeof fetch;
  });

  it('makes no schedule or "newest articles" promise', () => {
    render(<MemoryRouter><Blog /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Email updates' })).toBeInTheDocument();
    expect(screen.getByText("Short notes on women's health and on what we have added to the app")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Weekly email|newest articles|one email a week|Unsubscribe in one click/i);
  });

  it('subscribing saves the address with the newsletter endpoint and confirms', async () => {
    render(<MemoryRouter><Blog /></MemoryRouter>);
    const boxes = screen.getAllByRole('textbox', { name: 'Email address for newsletter' });
    expect(boxes).toHaveLength(1); // not twice (blog box + footer)
    fireEvent.change(boxes[0], { target: { value: 'reader@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
    await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/newsletter/subscribe', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ email: 'reader@example.com' }),
    })));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'You are subscribed' })));
  });

  it('an invalid address is not sent', () => {
    render(<MemoryRouter><Blog /></MemoryRouter>);
    fireEvent.change(screen.getByRole('textbox', { name: 'Email address for newsletter' }), { target: { value: 'a@b' } });
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe' }));
    expect(global.fetch).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Invalid email' }));
  });

  it('other pages keep the footer form', () => {
    render(<MemoryRouter><Footer /></MemoryRouter>);
    expect(screen.getByRole('textbox', { name: 'Email address for newsletter' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Email updates' })).toBeInTheDocument();
  });
});
