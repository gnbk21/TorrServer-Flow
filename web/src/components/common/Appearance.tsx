import { Check, ImagePlus, Palette } from "lucide-react";
import { palettes, isColor, wallpaperColor } from "../../theme/color";
import { useAccent } from "../../theme/useAccent";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePreference } from "../../hooks/preferences";

export function Appearance() {
  const { t } = useTranslation();
  const [theme, setTheme] = usePreference(
    "theme",
    "system",
    (value): value is string =>
      typeof value === "string" &&
      ["dark", "light", "system", "amoled"].includes(value),
  );
  const [density, setDensity] = usePreference(
    "density",
    "comfortable",
    (value): value is string => value === "comfortable" || value === "compact",
  );
  const [palette, setPalette] = usePreference(
    "palette",
    "adaptive",
    (v): v is string =>
      typeof v === "string" && [...palettes, "custom", "adaptive"].includes(v),
  );
  const [skin, setSkin] = usePreference(
    "skin",
    "studio",
    (v): v is string => v === "studio" || v === "aurora" || v === "minimal",
  );
  const [glass, setGlass] = usePreference(
    "glass",
    "auto",
    (v): v is string => v === "auto" || v === "on" || v === "off",
  );
  const [color, setColor] = usePreference("color", "#6c63d9", isColor);
  const { source, seed } = useAccent(palette, color);
  const [draft, setDraft] = useState<string>();
  const [failed, setFailed] = useState(false);
  const request = useRef(0);
  function choose(next: string) {
    request.current++;
    setDraft(undefined);
    setFailed(false);
    setPalette(next);
  }
  async function sample(file: File) {
    const id = ++request.current;
    setFailed(false);
    try {
      const next = await wallpaperColor(file);
      if (id === request.current) {
        setColor(next);
        choose("custom");
      }
    } catch {
      if (id === request.current) setFailed(true);
    }
  }
  const [scale, setScale] = usePreference(
    "textScale",
    100,
    (v): v is number =>
      typeof v === "number" && [100, 125, 150, 200].includes(v),
  );
  const [motion, setMotion] = usePreference(
    "motion",
    "auto",
    (v): v is string => v === "auto" || v === "reduce",
  );
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.palette = palette;
    root.dataset.skin = skin;
    root.dataset.glass = glass;
    root.dataset.motion = motion;
    root.style.fontSize = `${scale}%`;
  }, [palette, scale, motion, skin, glass]);
  useLayoutEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const update = () => {
      const root = document.documentElement;
      root.dataset.amoled = String(theme === "amoled");
      document.documentElement.dataset.theme =
        theme === "amoled"
          ? "dark"
          : theme === "system"
            ? media.matches
              ? "dark"
              : "light"
            : theme;
      const meta = document.querySelector<HTMLMetaElement>(
        'meta[name="theme-color"]',
      );
      if (meta) meta.content = getComputedStyle(document.body).backgroundColor;
    };
    update();
    if (media.addEventListener) {
      media.addEventListener("change", update);
      return () => media.removeEventListener("change", update);
    }
    media.addListener(update);
    return () => media.removeListener(update);
  }, [theme, palette, skin, seed]);
  useLayoutEffect(() => {
    document.documentElement.dataset.density = density;
  }, [density]);
  function swatchName(name: string) {
    return t(
      (["iris", "rose", "lagoon"].includes(name)
        ? "app.expressive."
        : "look.") + name,
    );
  }
  return (
    <details className="relative" data-appearance>
      <summary>{t("app.appearance")}</summary>
      <div className="panel absolute right-0 top-full z-40 min-w-56 space-y-3">
        <label className="field">
          {t("app.theme")}
          <select
            value={theme}
            onChange={(event) => setTheme(event.target.value)}
          >
            {["dark", "light", "system", "amoled"].map((value) => (
              <option key={value} value={value}>
                {value === "amoled" ? "AMOLED" : t("app." + value)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {t("look.skin")}
          <select value={skin} onChange={(e) => setSkin(e.target.value)}>
            {["studio", "aurora", "minimal"].map((v) => (
              <option key={v} value={v}>
                {t("look." + v)}
              </option>
            ))}
          </select>
        </label>
        {skin === "aurora" && (
          <label className="field">
            {t("look.glass")}
            <select value={glass} onChange={(e) => setGlass(e.target.value)}>
              <option value="auto">{t("app.system")}</option>
              <option value="on">{t("look.glassOn")}</option>
              <option value="off">{t("look.glassOff")}</option>
            </select>
          </label>
        )}
        <fieldset className="colors">
          <legend>{t("app.expressive.palette")}</legend>
          <button
            type="button"
            className="auto-accent"
            aria-pressed={palette === "adaptive"}
            onClick={() => choose("adaptive")}
          >
            <Palette size={18} aria-hidden />
            {t("look.adaptive")}
            {palette === "adaptive" && <Check size={18} aria-hidden />}
          </button>
          {palette === "adaptive" && (
            <p className="color-note" role="status">
              {t("look." + source)} {seed?.toUpperCase()}
            </p>
          )}
          <div className="swatches">
            {palettes.map((v) => (
              <button
                type="button"
                key={v}
                data-swatch={v}
                aria-label={swatchName(v)}
                title={swatchName(v)}
                aria-pressed={palette === v}
                onClick={() => choose(v)}
              >
                {palette === v && <Check size={18} aria-hidden />}
              </button>
            ))}
            <button
              type="button"
              data-swatch="custom"
              aria-label={t("look.custom")}
              title={t("look.custom")}
              aria-pressed={palette === "custom"}
              onClick={() => choose("custom")}
              style={{ backgroundColor: color }}
            >
              {palette === "custom" && <Check size={18} aria-hidden />}
            </button>
          </div>
          <div className="color-tools">
            <label>
              <input
                type="color"
                aria-label={t("look.custom")}
                value={color}
                onChange={(e) => {
                  setColor(e.target.value);
                  choose("custom");
                }}
              />
              {t("look.custom")}
            </label>
            <label>
              <ImagePlus aria-hidden size={18} />
              {t("look.wallpaper")}
              <input
                className="sr-only"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void sample(file);
                }}
              />
            </label>
          </div>
          {palette === "custom" && (
            <input
              className="hex-field"
              type="text"
              aria-label={t("look.custom") + " HEX"}
              autoComplete="off"
              spellCheck={false}
              maxLength={7}
              placeholder="#6C63D9"
              value={draft ?? color.toUpperCase()}
              onChange={(e) => {
                const value = e.target.value;
                const hex = value.startsWith("#") ? value : "#" + value;
                setDraft(value);
                if (isColor(hex)) setColor(hex.toLowerCase());
              }}
              onBlur={() => setDraft(undefined)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
            />
          )}
          <p className="color-note" role={failed ? "alert" : undefined}>
            {t(failed ? "look.invalid" : "look.private")}
          </p>
        </fieldset>
        <label className="field">
          {t("app.density")}
          <select
            value={density}
            onChange={(event) => setDensity(event.target.value)}
          >
            {["comfortable", "compact"].map((value) => (
              <option key={value} value={value}>
                {t(`app.${value}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {t("app.expressive.textScale")}
          <select
            value={scale}
            onChange={(e) => setScale(Number(e.target.value))}
          >
            {[100, 125, 150, 200].map((v) => (
              <option key={v} value={v}>
                {v}%
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {t("app.expressive.motion")}
          <select value={motion} onChange={(e) => setMotion(e.target.value)}>
            <option value="auto">{t("app.system")}</option>
            <option value="reduce">{t("app.expressive.reduced")}</option>
          </select>
        </label>
      </div>
    </details>
  );
}
