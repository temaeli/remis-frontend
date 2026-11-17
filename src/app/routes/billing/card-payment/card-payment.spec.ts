import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CARD_PAYMENT_RETURN_KEY, START_CARD_PAYMENT, payByCard } from './card-payment';

/** Starting a card payment: ask the backend, then hand the browser to GePG. */
describe('payByCard', () => {
  let stored: Record<string, string>;
  let assign: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    stored = {};
    assign = vi.fn();
    vi.stubGlobal('sessionStorage', {
      setItem: (key: string, value: string) => (stored[key] = value),
    });
    vi.stubGlobal('location', { pathname: '/portal/applications/abc', search: '?tab=bill', assign });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('asks for a session on the bill and sends the browser to the card page', async () => {
    const fetch = vi.fn().mockResolvedValue({ data: { paymentPageUrl: 'https://opg/page?sessionToken=t' } });

    const started = await payByCard({ fetch } as any, 'bill-1');

    expect(started).toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      expect.objectContaining({ mutation: START_CARD_PAYMENT, variables: { billUid: 'bill-1' } }),
    );
    expect(assign).toHaveBeenCalledWith('https://opg/page?sessionToken=t');
    expect(stored[CARD_PAYMENT_RETURN_KEY]).toBe('/portal/applications/abc?tab=bill');
  });

  it('remembers a return address when given one', async () => {
    const fetch = vi.fn().mockResolvedValue({ data: { paymentPageUrl: 'https://opg/page' } });

    await payByCard({ fetch } as any, 'bill-1', '/billing/bills/bill-1');

    expect(stored[CARD_PAYMENT_RETURN_KEY]).toBe('/billing/bills/bill-1');
  });

  it('stays on the page when the backend refuses', async () => {
    // A refusal is a Response with no data; the fetch service shows its message.
    const fetch = vi.fn().mockResolvedValue({ data: null, status: false, message: 'Bill not found' });

    const started = await payByCard({ fetch } as any, 'bill-1');

    expect(started).toBe(false);
    expect(assign).not.toHaveBeenCalled();
    expect(stored[CARD_PAYMENT_RETURN_KEY]).toBeUndefined();
  });
});
