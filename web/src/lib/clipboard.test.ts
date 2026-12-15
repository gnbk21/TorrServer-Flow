import { afterEach, expect, test, vi } from "vitest";
import { copyText } from "./clipboard";

afterEach(() => {
  document.body.replaceChildren();
  Reflect.deleteProperty(document, "execCommand");
});

test.each([true, false])(
  "LAN copy in a modal restores focus and reports the actual result %s",
  async (success) => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const trigger = document.createElement("button");
    dialog.append(trigger);
    document.body.append(dialog);
    trigger.focus();
    const command = vi.fn(() => {
      const field = dialog.querySelector("textarea");
      expect(field).toBe(document.activeElement);
      expect(field?.selectionEnd).toBe(5);
      return success;
    });
    document.execCommand = command;
    if (success) await copyText("hello");
    else await expect(copyText("hello")).rejects.toThrow("pairing.copyFailed");
    expect(command).toHaveBeenCalledWith("copy");
    expect(document.activeElement).toBe(trigger);
    expect(dialog.querySelector("textarea")).toBeNull();
  },
);
