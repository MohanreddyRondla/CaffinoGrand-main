import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { formatInr } from "@/lib/format";
import { FoodCard, type FoodCardItem } from "./FoodCard";
import { QuantitySelector } from "./QuantitySelector";

const base: FoodCardItem = {
  id: "1",
  name: "Paneer Tikka",
  description: "Short description",
  price: "249.00",
  dietType: "VEG",
  available: true,
};

describe("FoodCard", () => {
  it("renders name, description, diet marker, price and Add to Cart", async () => {
    const onAdd = vi.fn();
    render(<FoodCard item={base} onAddToCart={onAdd} />);
    expect(screen.getByRole("heading", { name: /Paneer Tikka/ })).toBeInTheDocument();
    expect(screen.getByText("Short description")).toBeInTheDocument();
    expect(screen.getByText("Vegetarian")).toBeInTheDocument(); // marker has a text equivalent
    expect(screen.getByText(formatInr("249.00")!)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add to Cart: Paneer Tikka" }));
    expect(onAdd).toHaveBeenCalledWith(base);
  });

  it("unavailable items cannot be added and say so", () => {
    render(<FoodCard item={{ ...base, available: false, dietType: "NON_VEG" }} onAddToCart={() => {}} />);
    const btn = screen.getByRole("button", { name: "Unavailable: Paneer Tikka" });
    expect(btn).toBeDisabled();
    expect(btn).toHaveTextContent("Unavailable");
    expect(screen.getByText(/Currently unavailable – availability is managed by the restaurant/)).toBeInTheDocument();
    expect(screen.getByText("Non-vegetarian")).toBeInTheDocument();
  });

  it("never shows a missing price as ₹0 and blocks adding it", () => {
    render(<FoodCard item={{ ...base, price: null }} onAddToCart={() => {}} />);
    expect(screen.getByText("Price not set")).toBeInTheDocument();
    expect(screen.queryByText(/₹\s*0/)).toBeNull();
    expect(screen.getByRole("button", { name: /Add to Cart: Paneer Tikka/ })).toBeDisabled();
  });

  it("row layout uses the compact outline Add button", () => {
    render(<FoodCard item={base} layout="row" onAddToCart={() => {}} />);
    expect(screen.getByRole("button", { name: "Add: Paneer Tikka" })).toHaveTextContent("Add");
  });

  it("a dish in the cart shows its quantity control instead of Add, in both layouts", async () => {
    const onQty = vi.fn();
    const { unmount } = render(<FoodCard item={base} onAddToCart={() => {}} quantity={2} onQuantityChange={onQty} />);
    expect(screen.queryByRole("button", { name: /Add to Cart/ })).toBeNull();
    const group = screen.getByRole("group", { name: "Quantity of Paneer Tikka" });
    expect(group).toHaveTextContent("2");
    await userEvent.click(screen.getByRole("button", { name: "Increase quantity of paneer tikka" }));
    expect(onQty).toHaveBeenLastCalledWith(3);
    unmount();
    render(<FoodCard item={base} layout="row" onAddToCart={() => {}} quantity={1} onQuantityChange={onQty} />);
    expect(screen.queryByRole("button", { name: /^Add/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Decrease quantity of paneer tikka" }));
    expect(onQty).toHaveBeenLastCalledWith(0); // 0 = remove from the cart
  });

  it("an unavailable dish never shows a quantity control, and says it is unavailable in text", () => {
    render(<FoodCard item={{ ...base, available: false }} onAddToCart={() => {}} quantity={2} onQuantityChange={() => {}} />);
    expect(screen.queryByRole("group", { name: /Quantity/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Unavailable: Paneer Tikka" })).toBeDisabled();
    expect(screen.getAllByText("Unavailable").length).toBeGreaterThanOrEqual(2); // badge on the photo and the button
  });

  it("without a photo it shows the placeholder with the dish name, never a stand-in picture", () => {
    render(<FoodCard item={base} />);
    expect(screen.getByRole("img", { name: "Paneer Tikka" })).toHaveTextContent("Food photo");
    expect(document.querySelector("img")).toBeNull();
  });

  it("favourite toggle reports its state", async () => {
    const onFav = vi.fn();
    render(<FoodCard item={base} favourite onToggleFavourite={onFav} />);
    const fav = screen.getByRole("button", { name: "Remove Paneer Tikka from favourites" });
    expect(fav).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(fav);
    expect(onFav).toHaveBeenCalledOnce();
  });
});

describe("QuantitySelector", () => {
  it("respects min and max", async () => {
    const onChange = vi.fn();
    const { rerender } = render(<QuantitySelector value={1} onChange={onChange} min={1} max={3} />);
    expect(screen.getByRole("button", { name: "Decrease quantity" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
    expect(onChange).toHaveBeenCalledWith(2);
    rerender(<QuantitySelector value={3} onChange={onChange} min={1} max={3} />);
    expect(screen.getByRole("button", { name: "Increase quantity" })).toBeDisabled();
  });
});
