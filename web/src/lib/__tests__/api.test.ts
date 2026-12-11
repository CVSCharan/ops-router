import { describe, expect, it } from "vitest";
import { formatCost } from "@/lib/api";

describe("formatCost", () => {
  it("formats USD values with 6-decimal precision", () => {
    expect(formatCost(0, "USD")).toBe("$0.000000");
    expect(formatCost(0.0042, "USD")).toBe("$0.004200");
    expect(formatCost(1.5, "USD")).toBe("$1.500000");
  });

  it("converts USD to INR using the configured FX rate", () => {
    expect(formatCost(0, "INR", 85)).toBe("₹0.0000");
    expect(formatCost(0.1, "INR", 85)).toBe("₹8.5000");
    expect(formatCost(0.001, "INR", 85)).toBe("₹0.0850");
  });
});
