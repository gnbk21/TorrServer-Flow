import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSettings, refreshLibrary } from "../hooks/queries";
import { SearchPanel } from "../components/search/SearchPanel";
import { AddTorrentModal } from "../components/torrent/AddTorrentModal";
import { Button } from "../components/common/Button";
import { RequestError, Loading } from "../components/common/RequestState";
export default function Add() {
  const { t } = useTranslation();
  const settings = useSettings();
  const [source, setSource] = useState("");
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-5">
      <div className="actions add-hero">
        <h1 className="text-2xl font-semibold mr-auto">
          {t("studio.discover")}
        </h1>
        <Button variant="primary" onClick={() => setOpen(true)}>
          {t("Add")}
        </Button>
      </div>
      {settings.isPending ? (
        <Loading />
      ) : settings.error ? (
        <RequestError error={settings.error} retry={() => settings.refetch()} />
      ) : (
        <SearchPanel
          onMagnet={(v) => {
            setSource(v);
            setOpen(true);
          }}
          onTorrentAdded={() => void refreshLibrary()}
          enabledSources={{
            rutor: settings.data?.EnableRutorSearch,
            torznab:
              settings.data?.EnableTorznabSearch &&
              !!settings.data.TorznabUrls?.length,
            jacred:
              settings.data?.EnableJacRedSearch && !!settings.data.JacRedUrl,
          }}
        />
      )}
      {open && (
        <AddTorrentModal
          isOpen
          initialSource={source}
          onClose={() => {
            setSource("");
            setOpen(false);
          }}
          onSuccess={() => void refreshLibrary()}
        />
      )}
    </div>
  );
}
