import { render, type RenderOptions } from "@testing-library/react";
import type { ReactElement } from "react";
import { ToastProvider } from "@/components/ui/Toast";

/** Renders inside the providers the customer pages have (toasts for "Added to cart"). */
export function renderWithProviders(ui: ReactElement, options?: Omit<RenderOptions, "wrapper">) {
  return render(ui, { wrapper: ToastProvider, ...options });
}
