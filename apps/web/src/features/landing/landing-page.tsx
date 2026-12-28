import "./landing.css";
import { LandingMotion } from "./landing-motion";
import { LANDING_HTML } from "./markup";

const ROOT_ID = "landing";

export function LandingPage() {
  return (
    <>
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: fixed markup written in markup.ts, no visitor input */}
      <div id={ROOT_ID} className="lp" dangerouslySetInnerHTML={{ __html: LANDING_HTML }} />
      <LandingMotion rootId={ROOT_ID} />
    </>
  );
}
