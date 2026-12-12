import type { ComponentProps } from "react";
import { useProfile } from "../../hooks/profile";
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
              const timing = Object.fromEntries(
                Object.entries(shelf.timing)
                  .filter(([id]) => id !== key)
                  .slice(-499),
              );
              if (value) timing[key] = value;
              save.mutate({ timing });
            }
          : undefined
      }
      series={shelf?.series[hash]}
      subtitleIndex={
        props.subtitleIndex ?? shelf?.subtitles[hash + ":" + index]
      }
      saveFailed={save.isError}
      onRemember={
        shelf && !save.isPending
          ? (preference) => {
              const series = { ...shelf.series };
              if (preference) series[hash] = preference;
              else delete series[hash];
              save.mutate({ series });
            }
          : undefined
      }
    />
  );
}
