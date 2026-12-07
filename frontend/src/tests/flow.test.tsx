import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { useBillStore } from '../store/useBillStore';

/** bill_cafe's expected values, as /api/scan returns them. */
const SCAN_RESPONSE = {
  restaurant_name: 'Cafe Mocha',
  items: [
    { id: 'i1', name: 'Cold Coffee', qty: 2, unit_price: 18000, price: 36000, confidence: 0.98 },
    { id: 'i2', name: 'Veg Club Sandwich', qty: 1, unit_price: 22000, price: 22000, confidence: 0.97 },
    { id: 'i3', name: 'Paneer Tikka', qty: 1, unit_price: 32000, price: 32000, confidence: 0.95 },
    { id: 'i4', name: 'Masala Fries', qty: 1, unit_price: 15000, price: 15000, confidence: 0.4 },
    { id: 'i5', name: 'Brownie with Ice Cream', qty: 1, unit_price: 19000, price: 19000, confidence: 0.96 },
  ],
  charges: [
    { id: 'c1', label: 'CGST 2.5%', type: 'tax', amount: 3100 },
    { id: 'c2', label: 'SGST 2.5%', type: 'tax', amount: 3100 },
  ],
  subtotal: 124000,
  grand_total: 130200,
  warnings: [],
  processing_ms: 1234,
};

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s/g, '');

/** In-memory Storage: newer Node versions put their own (unusable) localStorage in front of jsdom's. */
class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, String(value));
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', new MemoryStorage());
  vi.stubGlobal('sessionStorage', new MemoryStorage());
  vi.stubGlobal('scrollTo', vi.fn()); // jsdom doesn't implement it
  useBillStore.getState().reset();
  // Reduced motion: no count-up or slides, so the final numbers render at once.
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('reduce'),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (String(url).includes('/api/scan')) {
        return new Response(JSON.stringify(SCAN_RESPONSE), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }));
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('full flow', () => {
  it('scans the sample, adds 2 people, assigns items and shows totals that add up', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/start']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /try a sample/i }));

    // Review
    expect(await screen.findByRole('heading', { name: 'Check the items' }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Cafe Mocha')).toBeInTheDocument();
    expect(screen.getAllByPlaceholderText('Item name')).toHaveLength(5);
    expect(screen.getByLabelText('Double-check this one')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /continue/i }));

    // People
    expect(await screen.findByRole('heading', { name: "Who's splitting?" })).toBeInTheDocument();
    const name = screen.getByPlaceholderText('Add a name');
    await user.type(name, 'Rahul{Enter}');
    await user.type(name, ' rahul {Enter}');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.clear(name);
    await user.type(name, 'Priya{Enter}');
    await user.click(screen.getByRole('button', { name: /continue/i }));

    // Assign: Cold Coffee to Rahul alone, everything else shared by both
    expect(await screen.findByRole('heading', { name: 'Who had what?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Rahul had Cold Coffee' }));
    for (const item of ['Veg Club Sandwich', 'Paneer Tikka', 'Masala Fries', 'Brownie with Ice Cream']) {
      await user.click(screen.getByRole('button', { name: `Everyone had ${item}` }));
    }
    expect(screen.getByText('All assigned')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /see the split/i }));

    // Summary: Rahul 800 + 40 tax = ₹840.00; Priya 440 + 22 tax = ₹462.00
    expect(await screen.findByRole('heading', { name: "Here's the damage" })).toBeInTheDocument();
    const cards = await screen.findAllByTestId('person-card');
    expect(cards).toHaveLength(2);
    expect(norm(within(cards[0] as HTMLElement).getByTestId('person-total').textContent)).toBe('₹840.00');
    expect(norm(within(cards[1] as HTMLElement).getByTestId('person-total').textContent)).toBe('₹462.00');
    expect(norm(screen.getByTestId('bill-total').textContent)).toBe('₹1,302.00');
    expect(screen.getByText('Adds up exactly')).toBeInTheDocument();

    // Rupee mode keeps the sum equal to the bill total rounded to the rupee
    await user.click(screen.getByRole('radio', { name: /round to/i }));
    await waitFor(() => expect(norm(screen.getByTestId('bill-total').textContent)).toBe('₹1,302'));
  });
});
