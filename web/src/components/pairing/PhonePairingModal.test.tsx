import { afterEach, expect, test, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PhonePairingModal } from "./PhonePairingModal";

const mocks = vi.hoisted(() => ({
  status: vi.fn(),
  qr: vi.fn(),
  copy: vi.fn(),
  base: "http://192.168.1.2:8090",
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../common/Modal", () => ({
  Modal: ({
    isOpen,
    children,
  }: {
    isOpen: boolean;
    children: React.ReactNode;
  }) => (isOpen ? <div>{children}</div> : null),
}));
vi.mock("../../hooks/mediaBase", () => ({
  useExternalMediaBase: () => ({ data: mocks.base }),
}));
vi.mock("../../api/certificates", () => ({
  certificatesApi: { status: mocks.status },
}));
vi.mock("../../lib/qr", () => ({ generateQrSvg: mocks.qr }));
vi.mock("../../lib/clipboard", () => ({ copyText: mocks.copy }));

test("changing ports invalidates the QR and late clipboard feedback", async () => {
  mocks.base = "https://192.168.1.2:8091";
  mocks.status.mockResolvedValue({ enabled: false });
  mocks.qr
    .mockResolvedValueOnce('<svg data-testid="old"></svg>')
    .mockResolvedValueOnce("");
  let reject!: () => void;
  mocks.copy.mockImplementation(
    () =>
      new Promise((_, fail) => {
        reject = fail;
      }),
  );
  render(view(true, new QueryClient()));
  await screen.findByTestId("old");
  const input = screen.getByPlaceholderText(mocks.base);
  fireEvent.click(screen.getByText("pairing.copyLampa"));
  fireEvent.change(input, { target: { value: "http://192.168.1.3:8092" } });
  expect(screen.queryByTestId("old")).toBeNull();
  await act(async () => reject());
  expect(screen.queryByText("pairing.copyFailed")).toBeNull();
  expect(screen.queryByRole("textbox", { name: "URL" })).toBeNull();
  await screen.findByText("pairing.qrUnavailable");
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  mocks.base = "http://192.168.1.2:8090";
});
function view(open: boolean, client: QueryClient) {
  return (
    <QueryClientProvider client={client}>
      <PhonePairingModal
        isOpen={open}
        onClose={() => {}}
        serverIps={["192.168.1.2"]}
      />
    </QueryClientProvider>
  );
}
test("HTTP pairing identifies plaintext and does not fetch irrelevant TLS status", async () => {
  mocks.qr.mockResolvedValue("<svg></svg>");
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(view(true, client));
  await screen.findByText("pairing.httpPlaintext");
  expect(screen.getByText("pairing.reachability")).toBeVisible();
  expect(mocks.status).not.toHaveBeenCalled();
  await waitFor(() => expect(mocks.qr).toHaveBeenCalledOnce());
});
test("server certificate trust is explicitly separate from phone trust", async () => {
  mocks.base = "https://192.168.1.2:8091";
  mocks.qr.mockResolvedValue("<svg></svg>");
  mocks.status.mockResolvedValue({ enabled: true, cert: { trusted: true } });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(view(true, client));
  await screen.findByText("pairing.serverTrustOnly");
  expect(screen.getByText("pairing.httpsTrust")).toBeVisible();
  expect(screen.queryByText("pairing.httpPlaintext")).toBeNull();
});
test("closing pairing cancels its certificate request and stops QR work", async () => {
  mocks.base = "https://192.168.1.2:8091";
  mocks.qr.mockResolvedValue("<svg></svg>");
  let signal: AbortSignal | undefined;
  mocks.status.mockImplementation((current: AbortSignal) => {
    signal = current;
    return new Promise(() => {});
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const page = render(view(true, client));
  await waitFor(() => expect(signal).toBeDefined());
  await act(async () => page.rerender(view(false, client)));
  expect(signal?.aborted).toBe(true);
  expect(mocks.qr).toHaveBeenCalledOnce();
  expect(screen.queryByText("pairing.httpsTrust")).toBeNull();
});
test("a failed QR keeps the manual address usable and separates loading from failure", async () => {
  let fail!: (error: Error) => void;
  mocks.qr.mockImplementation(
    () =>
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
  );
  render(
    view(
      true,
      new QueryClient({ defaultOptions: { queries: { retry: false } } }),
    ),
  );
  await waitFor(() => expect(mocks.qr).toHaveBeenCalledOnce());
  expect(screen.getByText("Loading")).toBeVisible();
  expect(screen.queryByText("pairing.qrUnavailable")).not.toBeInTheDocument();
  await act(async () => {
    fail(new Error("owned QR failure"));
  });
  expect(screen.getByText("pairing.qrUnavailable")).toBeVisible();
  expect(
    screen.getByText("http://192.168.1.2:8090", { selector: "p" }),
  ).toBeVisible();
});

test("Lampa extension only renders a second QR when expanded and copies its own URL", async () => {
  mocks.qr.mockResolvedValue("<svg></svg>");
  mocks.copy.mockResolvedValue(undefined);
  render(view(true, new QueryClient()));
  await waitFor(() => expect(mocks.qr).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByText("Flow · Lampa"));
  await waitFor(() => expect(mocks.qr).toHaveBeenCalledTimes(2));
  expect(mocks.qr.mock.calls[1]?.[0]).toBe(mocks.base + "/lampa.js");
  fireEvent.click(screen.getByText("pairing.copyExtension"));
  await waitFor(() => expect(mocks.copy).toHaveBeenCalledWith(mocks.base + "/lampa.js"));
});
