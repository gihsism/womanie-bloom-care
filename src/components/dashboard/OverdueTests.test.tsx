import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const state = vi.hoisted(() => ({ rows: [] as unknown[] }));

// Thenable chain: handles .select().eq().eq() then await -> { data }.
vi.mock("@/integrations/db/client", () => {
  const chain = {
    select: () => chain,
    eq: () => chain,
    then: (onF: (v: unknown) => unknown) => Promise.resolve({ data: state.rows }).then(onF),
  };
  return { db: { from: () => chain } };
});
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/lib/data-events", () => ({ onHealthDataChange: () => () => {} }));

import OverdueTests from "./OverdueTests";

const item = (title: string, date: string) => ({
  title,
  date_recorded: date,
  data_type: "lab_result",
  raw_data: null,
});

// The card starts empty while it loads: let the fake query resolve
// before asserting that it stays empty.
const settle = () => act(() => new Promise(r => setTimeout(r, 10)));

function renderCard() {
  return render(
    <MemoryRouter>
      <OverdueTests />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  // Fake only Date so differenceInMonths sees a fixed "now"; leave the
  // real setTimeout/microtasks so async render + findBy polling still work.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 5, 1)); // 2026-06-01
  state.rows = [];
});
afterEach(() => vi.useRealTimers());

describe("OverdueTests", () => {
  it("flags a test with 2+ readings whose latest is 12+ months old", async () => {
    state.rows = [item("Ferritin", "2025-01-01"), item("Ferritin", "2024-06-01")];
    renderCard();
    expect(await screen.findByText("Tests you haven't seen in a while")).toBeInTheDocument();
    // Title renders via getFriendlyName ("Ferritin — your iron stores").
    expect(screen.getByText(/Ferritin/)).toBeInTheDocument();
  });

  it("hides a test with only one prior reading", async () => {
    state.rows = [item("Ferritin", "2025-01-01")];
    const { container } = renderCard();
    await settle();
    expect(container).toBeEmptyDOMElement();
  });

  it("hides a test seen within the last 12 months", async () => {
    state.rows = [item("Ferritin", "2026-03-01"), item("Ferritin", "2025-11-01")];
    const { container } = renderCard();
    await settle();
    expect(container).toBeEmptyDOMElement();
  });

  it("one test even when two reports spell it differently: a recent 'tsh' means TSH is not overdue", async () => {
    state.rows = [item("TSH", "2024-01-01"), item("TSH", "2024-06-01"), item("tsh ", "2026-03-01")];
    const { container } = renderCard();
    await settle();
    expect(container).toBeEmptyDOMElement();
  });

  it("the same report uploaded twice is one reading, not 'tracked before'", async () => {
    state.rows = [item("Ferritin", "2025-01-01"), item("Ferritin", "2025-01-01")];
    const { container } = renderCard();
    await settle();
    expect(container).toBeEmptyDOMElement();
  });

  it("counts readings on different days", async () => {
    state.rows = [item("Ferritin", "2025-01-01"), item("Ferritin", "2025-01-01"), item("Ferritin", "2024-06-01"), item("Ferritin", "2024-01-01")];
    renderCard();
    expect(await screen.findByText(/3 prior readings/)).toBeInTheDocument();
  });
});
