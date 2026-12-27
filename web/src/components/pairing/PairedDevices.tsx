import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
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
  const [message, setMessage] = useState("");
  const [code, setCode] = useState<{ id: string; code: string }>();
  const client = useQueryClient();
  const list = useQuery({
    queryKey: ["paired-devices"],
    enabled: open,
    queryFn: ({ signal }) => api.get<{ items: Device[] }>(path, signal),
    refetchInterval: open ? 3000 : false,
    retry: false,
    gcTime: 0,
  });
  async function send(action: string, id?: string) {
    setBusy(true);
    setMessage("");
    try {
      if (action === "import") {
        await api.post("/flow/v1/import", { consent: true }, undefined, true);
        setMessage(t("sync.imported"));
        void client.invalidateQueries({ queryKey: ["viewed"] });
        return;
      }
      const response = await api.post<unknown, { code: string; id: string }>(
        path,
        { action, id },
        undefined,
        true,
      );
      if (action === "create") setCode(response);
      await list.refetch();
    } catch {
      setMessage(t("recent.positionFailed"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="rounded-2xl border border-current/20 p-4"
      onToggle={(e) => {
        setOpen(e.currentTarget.open);
        if (!e.currentTarget.open) setCode(undefined);
      }}
    >
      <summary>{t("sync.devices")}</summary>
      {open && (
        <div className="grid gap-3 pt-3">
          <p>{t("sync.warning")}</p>
          <div className="actions">
            <Button
              disabled={busy || list.isError}
              onClick={() => void send("create")}
            >
              {t("sync.pair")}
            </Button>
            <Button disabled={busy} onClick={() => void send("import")}>
              {t("sync.import")}
            </Button>
          </div>
          {(message || list.isError) && (
            <p role="status">{message || t("recent.positionFailed")}</p>
          )}
          {list.data?.items.map((d) => (
            <section
              key={d.id}
              className="grid gap-2 border-t border-current/20 pt-2"
            >
              <strong className="break-all">
                {d.name || "Flow Player"} · {d.id.slice(0, 8)}
              </strong>
              {code?.id === d.id && d.state === "pending" && (
                <output className="select-all font-mono text-xl tracking-widest">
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
