import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { bootPromo } from "../boot";
import { navigateTo } from "../navigation";

/**
 * The promo message across the top of every storefront page, set in wp-admin
 * (Appearance → Customize → Vee landing page) and embedded in the page's boot
 * JSON. Hidden when the message is empty.
 */
export default function PromoBar() {
  const [promo] = useState(bootPromo);
  if (!promo) return null;
  const { text, link } = promo;
  const internal = link?.startsWith("/") ?? false;

  return (
    <aside className="promo-bar" aria-label="Announcement">
      {link ? (
        <a
          href={link}
          onClick={internal ? (event) => navigateTo(event, link) : undefined}
          rel={internal ? undefined : "noopener noreferrer"}
        >
          {text}
          <ArrowRight size={14} aria-hidden="true" />
        </a>
      ) : (
        <p>{text}</p>
      )}
    </aside>
  );
}
