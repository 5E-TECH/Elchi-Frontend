import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Phone } from "lucide-react";
import { useTranslation } from "react-i18next";
import { formatPhone, toTelHref } from "../../../shared/lib/formatPhone";
import MatchHighlight from "../../../shared/ui/MatchHighlight";
import { Portal, Pressable, useDismiss, usePopover } from "../../../shared/ui/primitives";
import type { CustomerCallPhone } from "../model/searchPhone";

/** `.el-menu` (CODE-MAP 2.2) — ikki qatorli band (yorliq + raqam), barmoq nishoni 48 px. */
const MENU = "flex w-[min(280px,calc(100vw-24px))] flex-col gap-0.5 rounded-xl border border-border bg-raised p-1.5 shadow-xl";
const ITEM =
  "flex min-h-12 w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-left text-sm text-text outline-none! " +
  "transition-[background-color] duration-150 hover:bg-sunken focus-visible:bg-sunken motion-reduce:transition-none";
const ITEM_ICON = "inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-action-soft text-action-fg";

export type CallCustomerButtonProps = {
  /** `customerCallPhones(order)` — asosiy, keyin qo'shimcha raqamlar (takrorsiz). */
  phones: readonly CustomerCallPhone[];
  /** Mijoz ismi — tanlov tugmasi nomi «{ism}ga qo'ng'iroq: raqamni tanlang». */
  name: string;
  /** Raqam bitta bo'lsa — havola nomi (sahifaning o'z matni, masalan «{ism}ga qo'ng'iroq qilish, {raqam}»). */
  singleLabel: (phone: string) => string;
  /** Tugma / havola ko'rinishi (sahifadagi qo'ng'iroq tugmasining klasslari). */
  className?: string;
  iconSize?: number;
  /** Qidiruv so'zi — menyudagi raqamda mos qism belgilanadi. */
  query?: string;
};

/**
 * MIJOZGA QO'NG'IROQ TUGMASI (ega 2026-12-19: «2 ta nomer bo'lsa qaysiga tel qilishni so'rasin — kuryer yoki menejer
 * istaganiga tel qiladi, bittasi ko'tarmasa ikkinchisiga»).
 *  - qo'ng'iroq qilsa bo'ladigan raqam bitta — oddiy `tel:` havola (avvalgidek, bir bosishda);
 *  - ikkita va undan ko'p — tugma «Qaysi raqamga qo'ng'iroq qilasiz?» menyusini ochadi: «Asosiy raqam» va
 *    «Qo'shimcha raqam» bandlari, har biri `tel:` havola. Biri ko'tarmasa — tugmani yana bosib ikkinchisini tanlaydi.
 *  - raqam yo'q yoki buzuq (`toTelHref` → `undefined`) — hech narsa chizilmaydi.
 * WAI-ARIA menu: ↓/↑ (aylanma), Home/End, Esc (fokus tugmaga) va Tab yopadi, tashqariga bosish yopadi.
 */
export const CallCustomerButton = ({
  phones,
  name,
  singleLabel,
  className,
  iconSize = 20,
  query = "",
}: CallCustomerButtonProps) => {
  const { t } = useTranslation("ui");
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const { anchorRef, floatingRef, floatingStyles } = usePopover<HTMLButtonElement, HTMLDivElement>({
    open,
    placement: "bottom-end",
    offset: 4,
  });

  const callable = phones.flatMap((item) => {
    const href = toTelHref(item.phone);
    return href ? [{ ...item, href, text: formatPhone(item.phone) }] : [];
  });

  const close = (focusTrigger: boolean) => {
    setOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  };

  useDismiss({
    open,
    refs: [anchorRef, floatingRef],
    onDismiss: (reason) => close(reason === "escape"),
  });

  // Ochilganda — birinchi bandga fokus.
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      floatingRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [floatingRef, open]);

  if (callable.length === 0) return null;

  const icon = <Phone size={iconSize} strokeWidth={2} aria-hidden="true" />;

  if (callable.length === 1) {
    const [only] = callable;
    return (
      <a href={only.href} aria-label={singleLabel(only.text)} title={singleLabel(only.text)} className={className}>
        {icon}
      </a>
    );
  }

  const triggerLabel = t("callMenu.trigger", { name });
  const title = t("callMenu.title");

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const nodes = Array.from(floatingRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    if (nodes.length === 0) return;
    const index = nodes.indexOf(document.activeElement as HTMLElement);
    let next: HTMLElement | undefined;
    if (event.key === "ArrowDown") next = nodes[(index + 1) % nodes.length];
    else if (event.key === "ArrowUp") next = nodes[(index - 1 + nodes.length) % nodes.length];
    else if (event.key === "Home") next = nodes[0];
    else if (event.key === "End") next = nodes[nodes.length - 1];
    else if (event.key === "Tab") {
      close(false);
      return;
    }
    if (next) {
      event.preventDefault();
      next.focus();
    }
  };

  return (
    <>
      <Pressable
        ref={(node) => {
          triggerRef.current = node;
          anchorRef.current = node;
        }}
        aria-label={triggerLabel}
        title={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        data-testid="call-customer-menu-trigger"
        className={className}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((previous) => !previous);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {icon}
      </Pressable>
      {open ? (
        <Portal layer="dropdown" anchor={anchorRef}>
          <div
            ref={floatingRef}
            id={menuId}
            role="menu"
            aria-label={title}
            style={floatingStyles}
            className={MENU}
            onKeyDown={handleMenuKeyDown}
            onClick={(event) => event.stopPropagation()}
          >
            <div aria-hidden="true" className="px-2.5 pb-1 pt-1.5 text-xs font-semibold text-text-muted">
              {title}
            </div>
            {callable.map((item) => {
              const kind = item.extra ? t("callMenu.extra") : t("callMenu.primary");
              return (
                <a
                  key={item.href}
                  role="menuitem"
                  tabIndex={-1}
                  href={item.href}
                  aria-label={`${kind}: ${item.text}`}
                  data-testid={item.extra ? "call-menu-extra" : "call-menu-primary"}
                  className={ITEM}
                  // Qo'ng'iroq oynasi ochilgach menyu yopilsin; havola avval o'z ishini qilsin (keyingi siklda yopamiz).
                  onClick={() => window.setTimeout(() => setOpen(false), 0)}
                >
                  <span className={ITEM_ICON}>
                    <Phone size={16} strokeWidth={2} aria-hidden="true" />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="text-[13px] text-text-muted">{kind}</span>
                    <span className="whitespace-nowrap font-semibold tabular-nums">
                      <MatchHighlight text={item.text} query={query} />
                    </span>
                  </span>
                </a>
              );
            })}
          </div>
        </Portal>
      ) : null}
    </>
  );
};
