import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useProfile, type Shelf } from "../../hooks/profile";
import { Button } from "../common/Button";
import { Link } from "react-router-dom";
import { RequestError } from "../common/RequestState";

export type Filters = { scope: string; resolution: string; extension: string };
export function Organizer({
  selected,
  filters,
  apply,
}: {
  selected: string[];
  filters: Filters & { sort: string; q: string; category: string };
  apply: (
    value: Partial<Filters> & { sort?: string; q?: string; category?: string },
  ) => void;
}) {
  const { t } = useTranslation();
  const { shelf, login, save } = useProfile();
  const [name, setName] = useState("");
  const [undo, setUndo] = useState<Partial<Shelf>>();
  const [drag, setDrag] = useState<number>();
  if (!shelf) return null;
  const { favorites, collections, queue, filters: saved } = shelf;
  function change(next: Partial<Shelf>) {
    const previous = Object.fromEntries(
      Object.keys(next).map((key) => [key, shelf![key as keyof Shelf]]),
    );
    save.mutate(next, { onSuccess: () => setUndo(previous) });
  }
  function move(from: number, to: number) {
    const copy = [...queue];
    const [entry] = copy.splice(from, 1);
    if (!entry) return;
    if (to >= 0) copy.splice(to, 0, entry);
    change({ queue: copy });
  }
  const collection = filters.scope.startsWith("collection:")
    ? filters.scope.slice(11)
    : "";
  const target = collection ? collections[collection] || [] : favorites;
  const remove = selected.every((hash) => target.includes(hash));
  return (
    <section className="panel space-y-3">
      <div className="actions">
        <select
          aria-label={t("studio.filter")}
          value={filters.scope}
          onChange={(e) => apply({ scope: e.target.value })}
        >
          {[
            "",
            "favorites",
            "progress",
            "completed",
            "unwatched",
            "added",
            "active",
          ].map((key) => (
            <option key={key} value={key}>
              {t("studio." + (key || "all"))}
            </option>
          ))}
          {Object.keys(collections).map((k) => (
            <option key={k} value={"collection:" + k}>
              {k}
            </option>
          ))}
        </select>
        {(["resolution", "extension"] as const).map((k) => (
          <select
            key={k}
            aria-label={t("studio." + k)}
            value={filters[k]}
            onChange={(e) => apply({ [k]: e.target.value })}
          >
            <option value="">{t("studio." + k)}</option>
            {(k === "resolution"
              ? ["2160p", "1080p", "720p", "480p"]
              : ["mkv", "mp4", "avi", "m2ts", "webm", "ts"]
            ).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        ))}
        {login && <small>{login}</small>}
        {selected.length > 0 && (
          <Button
            disabled={save.isPending}
            onClick={() => {
              const next = remove
                ? target.filter((v) => !selected.includes(v))
                : [...new Set([...target, ...selected])];
              change(
                collection
                  ? { collections: { ...collections, [collection]: next } }
                  : { favorites: next },
              );
            }}
          >
            {remove ? "− " : "+ "}
            {collection || t("studio.favorites")} ({selected.length})
          </Button>
        )}
        {undo && (
          <Button
            onClick={() =>
              save.mutate(undo, { onSuccess: () => setUndo(undefined) })
            }
          >
            {t("studio.undo")}
          </Button>
        )}
      </div>
      <details>
        <summary>{t("studio.organize")}</summary>
        <div className="actions">
          <input
            maxLength={60}
            value={name}
            placeholder={t("studio.name")}
            aria-label={t("studio.name")}
            onChange={(e) => setName(e.target.value.trimStart())}
          />
          <Button
            disabled={!name || !selected.length || save.isPending}
            onClick={() =>
              change({
                collections: {
                  ...collections,
                  [name]: [
                    ...new Set([
                      ...(Object.hasOwn(collections, name)
                        ? collections[name]!
                        : []),
                      ...selected,
                    ]),
                  ],
                },
              })
            }
          >
            + {t("studio.collection")}
          </Button>
          <Button
            disabled={!name || save.isPending}
            onClick={() =>
              change({
                filters: { ...saved, [name]: filters },
                sort: filters.sort,
              })
            }
          >
            {t("studio.saveFilter")}
          </Button>
          {collection && (
            <Button
              onClick={() => {
                const next = { ...collections };
                delete next[collection];
                change({ collections: next });
                apply({ scope: "" });
              }}
            >
              − {collection}
            </Button>
          )}
        </div>
        {Object.entries(saved).map(([key, value]) => (
          <div key={key} className="actions">
            <Button onClick={() => apply(value)}>{key}</Button>
            <Button
              onClick={() => {
                const next = { ...saved };
                delete next[key];
                change({ filters: next });
              }}
            >
              − {key}
            </Button>
          </div>
        ))}
      </details>
      {!!queue.length && (
        <details>
          <summary>
            {t("studio.queue")} · {queue.length}
          </summary>
          {queue.map((item, i) => (
            <div
              className="actions"
              key={item.hash + ":" + item.index}
              draggable
              onDragStart={() => setDrag(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (drag !== undefined) move(drag, i);
                setDrag(undefined);
              }}
            >
              <Link
                className="flex-1 break-words"
                to={"/torrents?prepare=" + item.hash + "&file=" + item.index}
              >
                {item.title}
              </Link>
              <Button disabled={!i} onClick={() => move(i, i - 1)}>
                ↑
              </Button>
              <Button
                disabled={i === queue.length - 1}
                onClick={() => move(i, i + 1)}
              >
                ↓
              </Button>
              <Button onClick={() => move(i, -1)}>×</Button>
            </div>
          ))}
        </details>
      )}
      {save.error && <RequestError error={save.error} />}
    </section>
  );
}
