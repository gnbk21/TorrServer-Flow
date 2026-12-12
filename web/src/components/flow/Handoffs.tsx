import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { useVisible } from "../../hooks/queries";
import { Button } from "../common/Button";
type Item = {
  id: string;
  name: string;
  kind: string;
  created: string;
  expires: string;
  requested?: string;
  delivered?: string;
  revoked: boolean;
};
export default function Handoffs() {
  const { t } = useTranslation(),
    client = useQueryClient(),
    visible = useVisible();
  const [confirm, setConfirm] = useState("");
  const list = useQuery({
    queryKey: ["handoffs"],
    queryFn: ({ signal }) =>
      api.get<{ items: Item[] }>("/flow/handoffs", signal),
    enabled: visible,
    refetchInterval: visible ? 10000 : false,
    retry: false,
    staleTime: 0,
  });
  const revoke = useMutation({
    mutationFn: (id: string) =>
      api.post("/flow/handoffs/" + encodeURIComponent(id) + "/revoke", {}),
    onSuccess: async (_, id) => {
      setConfirm("");
      client.removeQueries({
        predicate: (q) =>
          q.queryKey[0] === "playback-link" &&
          (q.state.data as { id?: string } | undefined)?.id === id,
      });
      await list.refetch();
    },
  });
  return (
    <div className="space-y-3">
      <p>{t("studio.linkHint")}</p>
      {(list.error || revoke.error) && (
        <p role="alert">{t("status.requestFailed")}</p>
      )}
      {list.isPending
        ? t("Loading")
        : list.data?.items.length === 0
          ? t("studio.noLinks")
          : null}
      {list.data?.items.map((row) => (
        <article className="handoff-row" key={row.id}>
          <div>
            <strong>{row.name}</strong>
            <p>
              {t(
                "studio." +
                  ({
                    phone: "phone",
                    cast: "cast",
                    share: "share",
                    player: "play",
                  }[row.kind] || "play"),
              )}{" "}
              · {new Date(row.created).toLocaleString()} ·{" "}
              {t(
                "studio." +
                  (row.revoked
                    ? "revoked"
                    : row.delivered
                      ? "delivered"
                      : row.requested
                        ? "requested"
                        : "issued"),
              )}
            </p>
            {!row.revoked && (
              <small>
                {t("torrent.linkExpires", {
                  time: new Date(row.expires).toLocaleString(),
                })}
              </small>
            )}
          </div>
          {!row.revoked &&
            (confirm === row.id ? (
              <div className="actions">
                <Button
                  variant="danger"
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate(row.id)}
                >
                  {t("studio.revokeNow")}
                </Button>
                <Button onClick={() => setConfirm("")}>{t("Cancel")}</Button>
              </div>
            ) : (
              <Button onClick={() => setConfirm(row.id)}>
                {t("studio.revoke")}
              </Button>
            ))}
        </article>
      ))}
    </div>
  );
}
