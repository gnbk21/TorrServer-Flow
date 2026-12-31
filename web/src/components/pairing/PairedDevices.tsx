import { SettingsSwitch } from "../settings/SettingsSwitch";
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
  edit_library?: boolean;
  offline?: boolean;
  add_media?: boolean;
  can_remember?: boolean;
  trusted?: boolean;
  remember_until?: string;
  transfer?: boolean;
  control?: boolean;
};
const path = "/flow/v1/devices";
export function PairedDevices() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [extra, setExtra] = useState<Record<string, Partial<Record<"remember" | "transfer" | "control", boolean>>>>({});
  const [add, setAdd] = useState<Record<string, boolean>>({});
  const [offline, setOffline] = useState<Record<string, boolean>>({});
  const [grants, setGrants] = useState<Record<string, boolean>>({});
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
        {
          action,
          id,
          ...(action === "approve" && id ? extra[id] : {}),
          ...(action === "approve" && id && add[id] ? { add_media: true } : {}),
          ...(action === "approve" && id && offline[id] ? { offline: true } : {}),
          ...(action === "approve" && id && grants[id]
            ? { edit_library: true }
            : {}),
        },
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
        setGrants({});
        setExtra({});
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
                {d.state === "claimed" && (["remember", "transfer", "control"] as const).map((grant) =>
                  grant === "remember" && (!d.can_remember || location.protocol !== "https:") ? null : (
                    <label key={grant} className="flex items-center gap-3">
                      <SettingsSwitch
                        disabled={busy}
                        checked={!!extra[d.id]?.[grant]}
                        onChange={(event) => {
                          const on = event.target.checked;
                          setExtra(prev => ({...prev, [d.id]: {...prev[d.id], [grant]:on}}));
                        }}
                      />
                      {t(("sync." + grant) as "sync.remember")}
                    </label>
                  )
                )}
                {d.trusted && d.remember_until && <small>{t("sync.remember")} · {new Date(d.remember_until).toLocaleString()}</small>}
                {d.transfer && <small>{t("sync.transfer")}</small>}
                {d.control && <small>{t("sync.control")}</small>}
                {d.state === "claimed" && (
                  <label className="flex items-center gap-3">
                    <SettingsSwitch
                      disabled={busy}
                      checked={!!grants[d.id]}
                      onChange={(event) => {
                        const on = event.target.checked;
                        setGrants((prev) => ({ ...prev, [d.id]: on }));
                      }}
                    />
                    {t("sync.editLibrary")}
                  </label>
                )}
                {d.state === "approved" && d.edit_library && (
                  <small>{t("sync.editLibrary")}</small>
                )}
                {d.state === "claimed" && (
                  <label className="flex items-center gap-3">
                    <SettingsSwitch
                      disabled={busy}
                      checked={!!offline[d.id]}
                      onChange={(event) => {
                        const on = event.target.checked;
                        setOffline((prev) => ({ ...prev, [d.id]: on }));
                      }}
                    />
                    {t("sync.offline")}
                  </label>
                )}
                {d.state === "approved" && d.offline && (
                  <small>{t("sync.offline")}</small>
                )}
                {d.state === "claimed" && (
                  <label className="flex items-center gap-3">
                    <SettingsSwitch
                      disabled={busy}
                      checked={!!add[d.id]}
                      onChange={(event) => {
                        const on = event.target.checked;
                        setAdd((prev) => ({ ...prev, [d.id]: on }));
                      }}
                    />
                    {t("sync.addMedia")}
                  </label>
                )}
                {d.state === "approved" && d.add_media && (
                  <small>{t("sync.addMedia")}</small>
                )}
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
