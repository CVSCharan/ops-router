import { describe, expect, it } from "vitest";
import { formatCost, formatPrice1M } from "@/lib/api";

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

  it("formats per-1M pricing in USD and INR with proper currency symbols", () => {
    expect(formatPrice1M(0, 0, "USD")).toBe("$0");
    expect(formatPrice1M(0, 0, "INR")).toBe("₹0");
    expect(formatPrice1M(3, 255, "USD")).toBe("$3.00");
    expect(formatPrice1M(3, 255, "INR")).toBe("₹255.00");
    expect(formatPrice1M(3, undefined, "INR", 85)).toBe("₹255.00");
  });
});
