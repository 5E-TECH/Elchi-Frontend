import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

/**
 * Qaytarish oynasida sabab tanlash (ega 2026-12-18, BE #975 — sabab majburiy): «Qaytarish sababi» ro'yxatidan
 * variant; «Boshqa» bo'lsa izoh ham yoziladi. `scope` — oyna (bir nechta oyna bo'lsa).
 */
export const pickRollbackReason = async (
  user: UserEvent,
  option = "Adashib bosildi",
  options: { scope?: HTMLElement; comment?: string } = {},
) => {
  const root = options.scope ? within(options.scope) : screen;
  await user.click(root.getByRole("combobox", { name: /^Qaytarish sababi/ }));
  await user.click(await screen.findByRole("option", { name: option }));
  if (options.comment !== undefined) {
    await user.type(root.getByRole("textbox", { name: /^Sababni yozing/ }), options.comment);
  }
};
