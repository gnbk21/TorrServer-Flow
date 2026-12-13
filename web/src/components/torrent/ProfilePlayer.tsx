import type { ComponentProps } from "react";
import { useProfile } from "../../hooks/profile";
import { isTorrentHash } from "../../lib/torrentLink";
import VideoPlayer from "./VideoPlayer";
type Props = Omit<
  ComponentProps<typeof VideoPlayer>,
  "series" | "onRemember" | "saveFailed"
>;
export default function ProfilePlayer(props: Props) {
  const { shelf, save } = useProfile();
  const { hash, index } = props;
  return (
    <VideoPlayer
      {...props}
      timing={shelf?.timing}
      onTiming={
        shelf && !save.isPending
          ? (key, value) => {
              const timing = new Map(
                Object.entries(shelf.timing)
                  .filter(([id]) => id !== key)
                  .slice(-499),
              );
              if (value) timing.set(key, value);
              save.mutate({ timing: Object.fromEntries(timing) });
            }
          : undefined
      }
      series={isTorrentHash(hash) ? shelf?.series[hash] : undefined}
      subtitleIndex={
        props.subtitleIndex ?? shelf?.subtitles[hash + ":" + index]
      }
      saveFailed={save.isError}
      onRemember={
        shelf && isTorrentHash(hash) && !save.isPending
          ? (preference) => {
              const series = new Map(Object.entries(shelf.series));
              if (preference) series.set(hash, preference);
              else series.delete(hash);
              save.mutate({ series: Object.fromEntries(series) });
            }
          : undefined
      }
    />
  );
}
