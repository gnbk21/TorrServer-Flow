import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { Loading, RequestError } from "../common/RequestState";
import { Button } from "../common/Button";
type Device = {
  id: string;
  name: string;
  state: "pending" | "claimed" | "approved";
  last: string;
  expires: string;
};
const path = "/flow/v1/devices";
export function PairedDevices() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [message, setMessage] = useState("");
  const [code, setCode] = useState<{ id: string; code: string }>();
  const client = useQueryClient();
  const list = useQuery({
    queryKey: ["paired-devices"],
    enabled: open,
    queryFn: ({ signal }) => api.get<{ items: Device[] }>(path, signal),
    refetchInterval: (q) =>
      !open
        ? false
        : q.state.data?.items.some((d) => d.state !== "approved")
          ? 3000
          : 30000,
    retry: false,
    gcTime: 0,
  });
  async function send(action: string, id?: string) {
    setBusy(true);
    setFailure(undefined);
    setMessage("");
    try {
      if (action === "import") {
        await api.post("/flow/v1/import", { consent: true }, undefined, true);
        setMessage(t("sync.imported"));
        for (const key of ["viewed", "recent", "library"])
          void client.invalidateQueries({ queryKey: [key] });
        return;
      }
      const response = await api.post<unknown, { code: string; id: string }>(
        path,
        { action, id },
        undefined,
        true,
      );
      if (action === "create") setCode(response);
      else if (code?.id === id) setCode(undefined);
      await list.refetch();
    } catch (error) {
      setFailure(error);
      if (action !== "import") await list.refetch();
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="rounded-2xl border border-current/20 p-4"
      onToggle={(e) => {
        setOpen(e.currentTarget.open);
        if (!e.currentTarget.open) {
          setCode(undefined);
          setFailure(undefined);
          setMessage("");
        }
      }}
    >
      <summary>{t("sync.devices")}</summary>
      {open && (
        <div className="grid gap-3 pt-3">
          <p>{t("sync.warning")}</p>
          <div className="actions">
            <Button
              disabled={
                busy ||
                !list.isSuccess ||
                list.data.items.some(
                  (d) => d.id === code?.id && d.state === "pending",
                )
              }
              onClick={() => void send("create")}
            >
              {t("sync.pair")}
            </Button>
            <Button disabled={busy} onClick={() => void send("import")}>
              {t("sync.import")}
            </Button>
          </div>
          {message && <p role="status">{message}</p>}
          {list.isPending && <Loading />}
          {list.isError ? (
            <RequestError
              error={list.error}
              retry={() => void list.refetch()}
            />
          ) : failure ? (
            <RequestError error={failure} />
          ) : null}
          {list.isSuccess && !list.data.items.length && (
            <p role="status">{t("sync.empty")}</p>
          )}
          {list.isSuccess &&
            list.data.items.map((d) => (
              <section
                key={d.id}
                className="grid gap-2 border-t border-current/20 pt-2"
              >
                <strong className="break-words [overflow-wrap:anywhere]">
                  <bdi>{d.name || "Flow Player"}</bdi> ·{" "}
                  <code className="select-all">{d.id.slice(0, 8)}</code>
                </strong>
                {code?.id === d.id && d.state === "pending" && (
                  <output
                    aria-live="polite"
                    className="select-all rounded-xl border border-current/20 p-3 text-center font-mono text-xl tracking-widest"
                  >
                    {code.code}
                  </output>
                )}
                <span>
                  {t(("sync." + d.state) as "sync.pending")} ·{" "}
                  {new Date(d.last).toLocaleString()} →{" "}
                  {new Date(d.expires).toLocaleString()}
                </span>
                <div className="actions">
                  {d.state === "claimed" && (
                    <Button
                      disabled={busy}
                      onClick={() => void send("approve", d.id)}
                    >
                      {t("sync.approve")}
                    </Button>
                  )}
                  <Button
                    disabled={busy}
                    onClick={() => void send("revoke", d.id)}
                  >
                    {t("sync.revoke")}
                  </Button>
                </div>
              </section>
            ))}
        </div>
      )}
    </details>
  );
}
