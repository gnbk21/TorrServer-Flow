/* Local, CSP-compatible first-paint preferences. No network or credentials. */
(() => {
  const root = document.documentElement;
  const read = (key, values, fallback) => {
    try {
      const value = JSON.parse(
        localStorage.getItem(`flow.ui.${key}`) || "null",
      );
      return values.includes(value) ? value : fallback;
    } catch {
      return fallback;
    }
  };
  const theme = read("theme", ["system", "dark", "light", "amoled"], "system");
  if (theme === "amoled") root.dataset.amoled = "true";
  root.dataset.theme =
    theme === "amoled"
      ? "dark"
      : theme === "system"
        ? matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light"
        : theme;
  root.dataset.palette = read(
    "palette",
    [
      "iris",
      "lagoon",
      "rose",
      "azure",
      "fern",
      "honey",
      "coral",
      "plum",
      "stone",
      "adaptive",
      "custom",
    ],
    "adaptive",
  );
  root.dataset.glass = read("glass", ["auto", "on", "off"], "auto");
  root.dataset.skin = read("skin", ["studio", "aurora", "minimal"], "studio");
  if (["custom", "adaptive"].includes(root.dataset.palette)) {
    try {
      const seed = JSON.parse(
        localStorage.getItem(
          root.dataset.palette === "custom"
            ? "flow.ui.color"
            : "flow.ui.lastAccent",
        ) || "null",
      );
      if (typeof seed === "string" && /^#[0-9a-f]{6}$/i.test(seed))
        root.style.setProperty("--flow-seed", seed);
    } catch {
      /* Private browsing can block storage. */
    }
  }
  root.dataset.density = read(
    "density",
    ["comfortable", "compact"],
    "comfortable",
  );
  root.dataset.motion = read("motion", ["auto", "reduce"], "auto");
  root.style.fontSize = `${read("textScale", [100, 125, 150, 200], 100)}%`;
})();
