import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useMutation } from "@tanstack/react-query";
import { Link, Route, Routes } from "react-router-dom";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SEND_TO_POST_MUTATION_KEY,
  type SendToPostResult,
  type SendToPostTarget,
} from "../../../entities/orders/sendToPost";
import i18n, { i18nReady } from "../../../i18n";
import { renderWithProviders } from "../../../test/test-utils";
import { SendToPostIssuesDialog } from "./SendToPostIssuesDialog";
import { useSendToPostFlow } from "./useSendToPostFlow";

/** Bekorlarni jo'natish oqimi: natija sahifadan chiqib ketilsa ham aytiladi, ikki marta yuborilmaydi (2026-12-20). */
const post = vi.fn<(target: SendToPostTarget) => Promise<SendToPostResult>>();
const onSent = vi.fn();

const Page = () => {
  const mutation = useMutation({ mutationKey: SEND_TO_POST_MUTATION_KEY, mutationFn: post });
  const flow = useSendToPostFlow({ destination: "hq", mutation, onSent });
  return (
    <>
      <button type="button" onClick={() => flow.sendIds(["1", "2", "3"])}>
        tanlanganlar
      </button>
      <button type="button" onClick={() => void flow.sendAll(83)}>
        hammasi
      </button>
      <output data-testid="pending">{String(flow.isPending)}</output>
      <Link to="/boshqa">boshqa sahifa</Link>
      <SendToPostIssuesDialog {...flow.issuesDialog} />
    </>
  );
};

const open = () => {
  renderWithProviders(
    <Routes>
      <Route path="/orders" element={<Page />} />
      <Route path="/boshqa" element={<Link to="/orders">buyurtmalar</Link>} />
    </Routes>,
    { route: "/orders" },
  );
  return userEvent.setup();
};

const deferred = () => {
  let resolve: (value: SendToPostResult) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<SendToPostResult>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
};

const sent = (patch: Partial<SendToPostResult> = {}): SendToPostResult => ({
  postId: "900",
  sentCount: 3,
  alreadySentCount: 0,
  skipped: [],
  failed: [],
  ...patch,
});
const httpError = (status: number, data: Record<string, unknown>) => ({ response: { status, data: { data } } });
const rejectedRows = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ order_id: String(index + 1), reason: "changed", message: "xom" }));

beforeAll(async () => {
  await i18nReady;
  await i18n.changeLanguage("uz");
});
beforeEach(() => {
  post.mockReset();
  onSent.mockReset();
});

describe("useSendToPostFlow — javob kelguncha sahifadan chiqib ketilgan", () => {
  const leaveThen = async (finish: (request: ReturnType<typeof deferred>) => void) => {
    const request = deferred();
    post.mockReturnValue(request.promise);
    const user = open();
    await user.click(screen.getByRole("button", { name: "tanlanganlar" }));
    await user.click(screen.getByRole("link", { name: "boshqa sahifa" }));
    await act(async () => finish(request));
    return user;
  };

  it("⭐ muvaffaqiyat xabari baribir chiqadi (soni, pochta raqami)", async () => {
    await leaveThen(({ resolve }) => resolve(sent()));
    expect(await screen.findByText("3 ta buyurtma Bosh ofisga jo'natildi")).toBeInTheDocument();
    expect(screen.getByText("Pochta №900")).toBeInTheDocument();
    expect(onSent).not.toHaveBeenCalled();
  });

  it("⭐ qisman natija — oyna emas, bitta xabar: ketmaganlar soni, birinchi raqamlar sababi bilan va ketgani", async () => {
    await leaveThen(({ resolve }) =>
      resolve(sent({ sentCount: 2, failed: [{ orderId: "3", reason: "update_failed", message: "xom" }] })),
    );
    expect(await screen.findByText("1 ta buyurtma jo'natilmadi")).toBeInTheDocument();
    expect(
      screen.getByText("2 ta buyurtma Bosh ofisga jo'natildi. №EL-100003 — Yozilmay qoldi — qayta jo'nating"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Ochish" })).toBeInTheDocument();
  });

  it("kechikdi va rad etildi — ikkalasi ham xabar bilan", async () => {
    await leaveThen(({ reject }) => reject(httpError(504, { reason: "upstream_timeout" })));
    expect(await screen.findByText("Javob kechikdi — natija tekshirilmoqda")).toBeInTheDocument();
  });

  it("hech biri jo'natilmadi (400) — soni va birinchi raqamlar, qolgani «+N»", async () => {
    const request = deferred();
    post.mockReturnValue(request.promise);
    const user = open();
    await user.click(screen.getByRole("button", { name: "hammasi" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Hammasini jo'natish" }));
    await user.click(screen.getByRole("link", { name: "boshqa sahifa" }));
    await act(async () =>
      request.reject(httpError(400, { reason: "nothing_eligible", details: { skipped: rejectedRows(50) } })),
    );
    expect(await screen.findByText("83 ta buyurtma jo'natilmadi")).toBeInTheDocument();
    expect(screen.getByText(/^№EL-100001 — Shu orada boshqa xodim o'zgartirdi.+; \+78$/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("useSendToPostFlow — ikki marta yuborilmaydi", () => {
  it("⭐ javob kelguncha qayta bosilsa ham, sahifaga qaytib kelinsa ham — bitta so'rov", async () => {
    const request = deferred();
    post.mockReturnValue(request.promise);
    const user = open();
    const button = screen.getByRole("button", { name: "tanlanganlar" });
    act(() => {
      button.click();
      button.click();
    });
    await user.click(button);
    expect(screen.getByTestId("pending")).toHaveTextContent("true");

    await user.click(screen.getByRole("link", { name: "boshqa sahifa" }));
    await user.click(screen.getByRole("link", { name: "buyurtmalar" }));
    expect(screen.getByTestId("pending")).toHaveTextContent("true");
    await user.click(screen.getByRole("button", { name: "tanlanganlar" }));
    await user.click(screen.getByRole("button", { name: "hammasi" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(post).toHaveBeenCalledTimes(1);

    await act(async () => request.resolve(sent()));
    await waitFor(() => expect(screen.getByTestId("pending")).toHaveTextContent("false"));
    post.mockResolvedValue(sent());
    await user.click(screen.getByRole("button", { name: "tanlanganlar" }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    expect(onSent).toHaveBeenCalledTimes(1);
  });
});

describe("jo'natilmaganlar oynasi — hammasi nechta", () => {
  it("⭐ server 50 ta sabab bergan, so'ralgani 83 ta — sarlavhada 83, oxirida «va yana 33 ta»", async () => {
    post.mockRejectedValue(httpError(400, { reason: "nothing_eligible", details: { skipped: rejectedRows(50) } }));
    const user = open();
    await user.click(screen.getByRole("button", { name: "hammasi" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Hammasini jo'natish" }));
    const dialog = await screen.findByRole("dialog", { name: "83 ta buyurtma jo'natilmadi" });
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(51);
    expect(within(dialog).getByText("va yana 33 ta")).toBeInTheDocument();
  });

  it("ro'yxat to'liq — ortiqcha qator yo'q; «hammasi» da sahifadagi son eskirgan bo'lsa ro'yxat ishonchliroq", async () => {
    post.mockRejectedValue(httpError(400, { reason: "changed", details: { skipped: rejectedRows(3) } }));
    const user = open();
    await user.click(screen.getByRole("button", { name: "tanlanganlar" }));
    let dialog = await screen.findByRole("dialog", { name: "3 ta buyurtma jo'natilmadi" });
    expect(within(dialog).queryByText(/va yana/)).toBeNull();
    await user.click(within(dialog).getByText("Yopish"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await user.click(screen.getByRole("button", { name: "hammasi" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Hammasini jo'natish" }));
    dialog = await screen.findByRole("dialog", { name: "3 ta buyurtma jo'natilmadi" });
    expect(within(dialog).queryByText(/va yana/)).toBeNull();
  });
});
