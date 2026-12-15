import { useTranslation } from "react-i18next";
import {
  ArrowUpRight,
  Monitor,
  Wifi,
  Waves,
  ExternalLink,
  ScrollText,
  GitBranch,
} from "lucide-react";
import { useVersion } from "../hooks/queries";
const repo = "https://github.com/gnbk21/TorrServer-Flow";
export default function About() {
  const { t } = useTranslation();
  const version = useVersion();
  return (
    <div className="flow-about">
      <section className="about-banner">
        <Waves aria-hidden className="about-wave" strokeWidth={0.8} />
        <h1>{t("aboutFlow.title")}</h1>
        <p>{t("aboutFlow.lead")}</p>
        <code>{version.data || "TorrServer-Flow"}</code>
      </section>
      <section className="about-connect">
        <h2>{t("aboutFlow.connect")}</h2>
        <div>
          {[
            { key: "local", Icon: Monitor },
            { key: "lan", Icon: Wifi },
          ].map(({ key, Icon }) => (
            <article className="panel" key={key}>
              <Icon aria-hidden />
              <h3>{t("aboutFlow." + key)}</h3>
              <p>{t("aboutFlow." + key + "Hint")}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="panel about-project">
        <h2>{t("aboutFlow.project")}</h2>
        <p>{t("aboutFlow.origin")}</p>
        <div>
          {[
            { href: repo, label: "GitHub", Icon: GitBranch },
            {
              href: repo + "/releases",
              label: t("aboutFlow.releases"),
              Icon: ArrowUpRight,
            },
            {
              href: repo + "/issues",
              label: t("aboutFlow.issues"),
              Icon: ExternalLink,
            },
            {
              href: repo + "/blob/develop/LICENSE",
              label: "GPL v3",
              Icon: ScrollText,
            },
            {
              href: "/THIRD_PARTY_NOTICES.txt",
              label: t("aboutFlow.notices"),
              Icon: ScrollText,
            },
          ].map(({ href, label, Icon }) => (
            <a key={href} href={href} target="_blank" rel="noopener noreferrer">
              <Icon size={18} aria-hidden />
              {label}
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
