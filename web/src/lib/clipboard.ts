// Clipboard API is unavailable on ordinary LAN HTTP. Preserve a selectable
// fallback and report failure to the caller instead of pretending it copied.
export async function copyText(text: string): Promise<void> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    /* fall back for LAN HTTP */
  }
  const element = document.createElement("textarea");
  element.value = text;
  element.readOnly = true;
  element.tabIndex = -1;
  element.style.position = "fixed";
  element.style.inset = "0 auto auto 0";
  element.style.opacity = "0";
  element.style.pointerEvents = "none";
  const previous = document.activeElement;
  // A modal's focus trap can reject a temporary selection outside the dialog.
  const container =
    previous?.closest('[role="dialog"],dialog[open]') ?? document.body;
  container.append(element);
  try {
    element.focus({ preventScroll: true });
    element.select();
    if (document.activeElement !== element)
      throw new Error("pairing.copyFailed");
    if (!document.execCommand("copy")) throw new Error("pairing.copyFailed");
  } finally {
    element.remove();
    if (previous instanceof HTMLElement && previous.isConnected)
      previous.focus({ preventScroll: true });
  }
}
