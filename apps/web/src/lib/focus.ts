/**
 * After a failed submit, bring the first problem inside `root` into view and focus it: a field marked
 * aria-invalid, or an element marked data-form-problem (a message or group). Runs after React has
 * rendered the errors (two animation frames). Safe where scrollIntoView is missing.
 */
export function focusFirstProblem(root: string) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const el = document.querySelector<HTMLElement>(`${root} [aria-invalid="true"], ${root} [data-form-problem]`);
    if (!el) return;
    el.scrollIntoView?.({ block: "center", behavior: "auto" });
    el.focus({ preventScroll: true });
  }));
}
