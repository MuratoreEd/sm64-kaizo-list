import type { Me } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLocation } from "react-router";
import { api } from "./api";
import { useAuth } from "./auth";

const dismissKey = (me: Me) => `kaizo_claim_prompt_dismissed_${me.id}`;

/** Players whose names look like this account's, for claiming. Only asked while it can matter. */
export function useClaimSuggestions(me: Me | null) {
  return useQuery({
    queryKey: ["claim-suggestions", me?.id],
    queryFn: api.claimSuggestions,
    enabled: !!me && !me.player && !me.pendingClaim,
    staleTime: 10 * 60_000,
  });
}

/**
 * Shown on every page to someone logged in who isn't linked to a player yet and hasn't asked to be:
 * new people don't find the Player section on their account page by themselves.
 */
export function ClaimPrompt() {
  const { me } = useAuth();
  const location = useLocation();
  const [, rerender] = useState(0);
  const hidden =
    !me || !!me.player || !!me.pendingClaim || localStorage.getItem(dismissKey(me)) === "1" || location.pathname === "/account";
  const suggestions = useClaimSuggestions(hidden ? null : me);
  if (hidden) return null;

  const dismiss = () => {
    localStorage.setItem(dismissKey(me), "1");
    rerender((n) => n + 1);
  };
  const found = suggestions.data ?? [];

  return (
    <section className="card claim-prompt" aria-label="Claim your player name">
      <h2>Claim your player name</h2>
      <p>
        Already on the list? Claim your player so your clears are tied to this account. A mod checks each claim.
      </p>
      {found.length > 0 && (
        <div className="row claim-suggestions">
          <span className="muted">{found.length === 1 ? "Is this you?" : "Is one of these you?"}</span>
          {found.map((p) => (
            <Link key={p.id} className="button" to="/account" state={{ claim: p }}>
              I’m {p.displayName}
            </Link>
          ))}
        </div>
      )}
      <div className="row">
        <Link className={found.length ? "button secondary" : "button"} to="/account" state={{ claimFocus: true }}>
          {found.length ? "Someone else, find my name" : "Find my name"}
        </Link>
        <button className="link-button" onClick={dismiss}>
          I’m not on the list yet
        </button>
      </div>
    </section>
  );
}
