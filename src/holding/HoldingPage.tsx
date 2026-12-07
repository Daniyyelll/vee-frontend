import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight, Check } from "lucide-react";
import { fallbackLandingImages } from "../api/landing";
import type { HoldingData } from "../boot";
import PolicyLinks from "../components/PolicyLinks";
import { joinLaunchList, SignupError } from "./signup";
import "./holding.css";

const hero = fallbackLandingImages.hero;

/** Enough to catch typos; the server checks properly. */
function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

/**
 * "Opening soon": what guests see on every storefront URL while the holding page
 * is on (Appearance → Customize → Vee opening soon). The server sends it with HTTP
 * 503 and embeds nothing about the store, so it is the whole page.
 */
export default function HoldingPage({ holding }: { holding: HoldingData }) {
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [joined, setJoined] = useState(false);

  useEffect(() => {
    document.title = "Vee — Opening soon";
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = email.trim();
    if (!looksLikeEmail(address)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!consent) {
      setError("Please tick the box so we can email you.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await joinLaunchList(address, consent, website);
      setJoined(true);
    } catch (caught) {
      setError(
        caught instanceof SignupError
          ? caught.message
          : "We couldn’t add you just now. Please try again in a moment.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="holding">
      <main id="main" className="holding-main">
        <div className="holding-media" aria-hidden="true">
          <img
            src={hero.imageUrl}
            srcSet={`${hero.smallImageUrl} 640w, ${hero.imageUrl} 1024w`}
            sizes="(max-width: 800px) 100vw, 50vw"
            alt=""
            style={{ objectPosition: `${hero.focalX}% ${hero.focalY}%` }}
          />
        </div>
        <section className="holding-copy" aria-labelledby="holding-title">
          <p className="holding-wordmark">Vee</p>
          <p className="holding-eyebrow">Opening soon</p>
          <h1 id="holding-title">{holding.headline}</h1>
          {holding.text && <p className="holding-text">{holding.text}</p>}

          {joined ? (
            <p className="holding-joined" role="status">
              <Check size={18} aria-hidden="true" />
              <span>
                You’re on the list. We’ll email you once, when Vee opens.
              </span>
            </p>
          ) : (
            <form
              className="holding-form"
              aria-label="Join the launch list"
              noValidate
              onSubmit={submit}
            >
              <label htmlFor="holding-email">Email address</label>
              <div className="holding-field">
                <input
                  id="holding-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  maxLength={254}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  aria-invalid={error === "Please enter a valid email address."}
                />
                <button type="submit" disabled={busy}>
                  {busy ? "Adding you…" : "Notify me"}
                  {!busy && <ArrowRight size={16} aria-hidden="true" />}
                </button>
              </div>
              <label className="holding-consent">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                />
                <span>
                  {holding.consent} See our{" "}
                  <a href="/privacy-policy">Privacy policy</a>.
                </span>
              </label>
              {/* People never see or reach this; bots that fill it are ignored. */}
              <div className="holding-trap" aria-hidden="true">
                <input
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(event) => setWebsite(event.target.value)}
                />
              </div>
              {error && (
                <p className="holding-error" role="alert">
                  {error}
                </p>
              )}
            </form>
          )}

          {holding.links.length > 0 && (
            <nav className="holding-links" aria-label="Vee elsewhere">
              {holding.links.map((link) => (
                <a
                  key={link.url}
                  href={link.url}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  {link.label}
                </a>
              ))}
            </nav>
          )}
        </section>
      </main>
      <footer className="holding-footer">
        <span>© {new Date().getFullYear()} Vee</span>
        <PolicyLinks className="policy-links" />
      </footer>
    </div>
  );
}
