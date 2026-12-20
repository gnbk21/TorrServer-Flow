import i18n from "i18next";
import strings from "virtual:flow-en-diagnostics";

// The application initializes the default instance before loading any route.
if (i18n.isInitialized)
  i18n.addResourceBundle("en", "translation", strings, true, false);
else
  i18n.on("initialized", () =>
    i18n.addResourceBundle("en", "translation", strings, true, false),
  );
