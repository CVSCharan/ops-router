import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "@/components/ErrorBoundary";

afterEach(cleanup);

function Boom({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) throw new Error("Render boom");
  return <div>Healthy view</div>;
}

describe("ErrorBoundary", () => {
  it("catches render errors and recovers on retry", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    let shouldThrow = true;

    const { rerender } = render(
      <ErrorBoundary fallbackTitle="FinOps Spend encountered an error">
        <Boom shouldThrow={shouldThrow} />
      </ErrorBoundary>,
    );

    expect(screen.getByText(/FinOps Spend encountered an error/i)).toBeInTheDocument();
    expect(screen.getByText(/Render boom/)).toBeInTheDocument();

    shouldThrow = false;
    rerender(
      <ErrorBoundary fallbackTitle="FinOps Spend encountered an error">
        <Boom shouldThrow={shouldThrow} />
      </ErrorBoundary>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Recover View/i }));
    expect(screen.getByText("Healthy view")).toBeInTheDocument();

    spy.mockRestore();
  });
});
