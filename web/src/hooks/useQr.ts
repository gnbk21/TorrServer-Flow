import { useEffect, useState } from "react";

// Keep the SVG paired with its source even on the first render after a
// renewal or address change. Never cache credentials in persistent storage.
export function useQr(source: string) {
  const [result, setResult] = useState<{ source: string; svg: string }>();
  useEffect(() => {
    if (!source) {
      setResult(undefined);
      return;
    }
    let active = true;
    void import("../lib/qr")
      .then(({ generateQrSvg }) => (active ? generateQrSvg(source) : ""))
      .catch(() => "")
      .then((svg) => {
        if (active) setResult({ source, svg });
      });
    return () => {
      active = false;
    };
  }, [source]);
  const current = source && source === result?.source;
  return {
    qr: current ? result.svg : "",
    pending: !!source && !current,
  };
}
