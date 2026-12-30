// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { clearDeviceDataFor } from './clearDeviceData';
import { ACCOUNT_ITEMS } from './account-data';

const UID = 'user_abc123';
/** An account from the time the app still kept chats on the device. */
const OLD = '2026-04-10T08:00:00Z';

describe('clearDeviceDataFor (after account deletion)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('removes every synced account item and other keys carrying her id', () => {
    for (const item of ACCOUNT_ITEMS) localStorage.setItem(item.template.replace('{uid}', UID), '{}');
    localStorage.setItem(`womanie_pending_upserts_${UID}`, '[]');
    localStorage.setItem(`womanie_kick_session_${UID}`, '{}');
    sessionStorage.setItem(`chat_draft_${UID}`, 'hi');
    clearDeviceDataFor(UID);
    const left = Object.keys(localStorage).filter(k => k.includes(UID));
    expect(left).toEqual([]);
    expect(sessionStorage.length).toBe(0);
  });

  it('removes the keys that identify her without the id', () => {
    localStorage.setItem('womanie_last_email', 'her@example.com');
    localStorage.setItem('womanie_last_method', 'google');
    localStorage.setItem('womanie-onboarding', '{"lifeStage":"pregnancy"}');
    localStorage.setItem('womanie_baby_feed_active_b1', '123');
    localStorage.setItem('womanie_baby_sleep_active_b1', '123');
    clearDeviceDataFor(UID);
    expect(localStorage.length).toBe(0);
  });

  it("leaves another account's keys and plain device settings alone", () => {
    localStorage.setItem('womanie_basic_info_user_other999', '{}');
    localStorage.setItem('womanie-install-dismissed', '1');
    localStorage.setItem(`womanie_basic_info_${UID}`, '{}');
    expect(clearDeviceDataFor(UID)).toBe(1);
    expect(localStorage.getItem('womanie_basic_info_user_other999')).toBe('{}');
    expect(localStorage.getItem('womanie-install-dismissed')).toBe('1');
  });

  it('matches her id as a whole key segment only', () => {
    localStorage.setItem('womanie_basic_info_u12', '{}');
    localStorage.setItem('postpartum:u12:milestones', '{}');
    localStorage.setItem('postpartum:u1:milestones', '{}');
    expect(clearDeviceDataFor('u1')).toBe(1);
    expect(localStorage.getItem('womanie_basic_info_u12')).toBe('{}');
  });

  it('does nothing without a usable id (never clears everything by accident)', () => {
    localStorage.setItem('womanie_basic_info_x', '{}');
    expect(clearDeviceDataFor('')).toBe(0);
    expect(clearDeviceDataFor(null)).toBe(0);
    expect(localStorage.length).toBe(1);
  });

  it('removes her saved offline session, but not another account\'s', () => {
    localStorage.setItem('womanie_session_cache', JSON.stringify({ id: UID, email: 'her@example.com', name: 'Her' }));
    clearDeviceDataFor(UID);
    expect(localStorage.getItem('womanie_session_cache')).toBeNull();
    const other = JSON.stringify({ id: 'user_other999', email: 'other@example.com' });
    localStorage.setItem('womanie_session_cache', other);
    clearDeviceDataFor(UID);
    expect(localStorage.getItem('womanie_session_cache')).toBe(other);
  });

  it('removes the chat history older app versions kept without an id (else the next account imports it)', () => {
    localStorage.setItem('womanie_chat_history', JSON.stringify([{ role: 'user', content: 'my lab results' }]));
    clearDeviceDataFor(UID, OLD);
    expect(localStorage.getItem('womanie_chat_history')).toBeNull();
  });

  it('keeps that history when her account is newer than it, or its date is unknown', () => {
    for (const created of ['2026-04-22T00:00:00Z', '2026-12-01T10:00:00Z', undefined, null, 'garbage']) {
      localStorage.setItem('womanie_chat_history', '[]');
      clearDeviceDataFor(UID, created);
      expect(localStorage.getItem('womanie_chat_history'), String(created)).toBe('[]');
    }
  });

  it('keeps that history when another account used this browser: it may be theirs', () => {
    const chat = JSON.stringify([{ role: 'user', content: 'their question' }]);
    const traces: Array<[string, string]> = [
      ['womanie_basic_info_user_other999', '{}'],
      ['postpartum:user_other999:milestones', '{}'],
      ['womanie_session_cache', JSON.stringify({ id: 'user_other999' })],
    ];
    for (const [key, value] of traces) {
      localStorage.clear();
      localStorage.setItem('womanie_chat_history', chat);
      localStorage.setItem(`womanie_basic_info_${UID}`, '{}');
      localStorage.setItem(key, value);
      clearDeviceDataFor(UID, OLD);
      expect(localStorage.getItem('womanie_chat_history'), key).toBe(chat);
      expect(localStorage.getItem(`womanie_basic_info_${UID}`)).toBeNull();
    }
  });
});

describe('legacy device chat history (womanie_chat_history)', () => {
  // Nobody loses history: the chat page copies it into the account and
  // removes the device copy only after the server confirmed the save.
  it('is imported by Ask AI, and removed from the device only once saved', () => {
    const src = readFileSync('src/pages/AIDoctorChat.tsx', 'utf8');
    const read = src.indexOf("localStorage.getItem('womanie_chat_history')");
    const ok = src.indexOf('if (imp.ok)', read);
    const removed = src.indexOf("localStorage.removeItem('womanie_chat_history')");
    expect(read).toBeGreaterThan(-1);
    expect(ok).toBeGreaterThan(read);
    expect(removed).toBeGreaterThan(ok);
  });
});
