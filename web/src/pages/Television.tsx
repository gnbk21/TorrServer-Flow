import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useLibraryPage } from "../hooks/queries";
import { Button } from "../components/common/Button";
import { Loading, RequestError } from "../components/common/RequestState";
import Series from "./Series";
import "../theme/cinema.css";
const focusable =
  "button:not(:disabled),a[href],input,select,summary,textarea,video[controls]";
export default function Television() {
  const { hash } = useParams(),
    navigate = useNavigate();
  useEffect(() => {
    const move = (event: KeyboardEvent) => {
      const focused = document.activeElement;
      const horizontal = ["ArrowLeft", "ArrowRight"].includes(event.key);
      const editing = focused?.matches(
        "input:not([type=checkbox]),select,textarea,video",
      );
      const nativeArrow =
        focused?.matches("textarea,video") ||
        (horizontal
          ? focused?.matches("input:not([type=checkbox])")
          : focused?.matches("select"));
      const dialog = Array.from(
        document.querySelectorAll<HTMLElement>('[role="dialog"]'),
      ).at(-1);
      if (
        !dialog &&
        !editing &&
        ["Escape", "Backspace", "GoBack", "BrowserBack"].includes(event.key)
      ) {
        event.preventDefault();
        navigate(hash ? "/tv" : "/");
        return;
      }
      if (
        nativeArrow ||
        !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(
          event.key,
        ) ||
        event.defaultPrevented
      )
        return;
      const nodes = Array.from(
        (dialog ?? document).querySelectorAll<HTMLElement>(focusable),
      ).filter(
        (v) =>
          v.getClientRects().length &&
          !v.closest("[inert]") &&
          getComputedStyle(v).visibility !== "hidden",
      );
      event.preventDefault();
      if (!focused || !nodes.includes(focused as HTMLElement)) {
        nodes[0]?.focus();
        return;
      }
      const sign = ["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 1;
      function center(node: Element) {
        const r = node.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2] as const;
      }
      const [x, y] = center(focused);
      let winner: HTMLElement | undefined,
        score = Infinity;
      for (const node of nodes) {
        const [cx, cy] = center(node);
        const distance = (horizontal ? cx - x : cy - y) * sign;
        const lateral = Math.abs(horizontal ? cy - y : cx - x);
        if (distance < 5) continue;
        const cost = distance + 2.5 * lateral;
        if (cost < score) {
          score = cost;
          winner = node;
        }
      }
      winner?.focus();
    };
    document.body.classList.add("tv-mode");
    document.addEventListener("keydown", move, true);
    return () => {
      document.removeEventListener("keydown", move, true);
      document.body.classList.remove("tv-mode");
    };
  }, [hash, navigate]);
  return (
    <main className="tv-page">{hash ? <Series tv /> : <TVLibrary />}</main>
  );
}
function TVLibrary() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const library = useLibraryPage(
    { page, limit: 18, sort: "recent", category: "", q: "" },
    30000,
  );
  const items = library.data?.items;
  const ready = !!items?.length;
  useEffect(() => {
    if (ready) document.querySelector<HTMLElement>(".tv-grid a")?.focus();
  }, [page, ready]);
  return (
    <>
      <header>
        <h1>Flow · {t("studio.library")}</h1>
        <Link to="/">{t("studio.overview")}</Link>
      </header>
      {library.isPending && <Loading />}
      {library.error && (
        <RequestError error={library.error} retry={() => library.refetch()} />
      )}
      {items?.length === 0 && <p>{t("search.empty")}</p>}
      <div className="tv-grid">
        {items?.map((v) => (
          <Link key={v.hash} to={"/tv/" + v.hash}>
            {v.poster ? (
              <img
                src={v.poster}
                referrerPolicy="no-referrer"
                loading="lazy"
                alt=""
              />
            ) : (
              <span>▶</span>
            )}
            <strong>{v.title || v.name || v.hash}</strong>
          </Link>
        ))}
      </div>
      <div className="actions">
        <Button disabled={page === 1} onClick={() => setPage(page - 1)}>
          {t("torrent.previousPage")}
        </Button>
        <Button
          disabled={page * 18 >= (library.data?.total ?? 0)}
          onClick={() => setPage(page + 1)}
        >
          {t("torrent.nextPage")}
        </Button>
      </div>
    </>
  );
}
