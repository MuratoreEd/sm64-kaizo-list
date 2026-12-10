import type { Me } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useState } from "react";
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

  // One quiet line, so it never stands between a returning player and the page.
  return (
    <section className="claim-strip" aria-label="Claim your player name">
      <p>
        <span className="muted">Already on the list?</span>{" "}
        {found.length > 0 ? (
          <>
            {found.map((p, i) => (
              <Fragment key={p.id}>
                {i > 0 && <span className="muted"> or </span>}
                <Link to="/account" state={{ claim: p }}>
                  I’m {p.displayName}
                </Link>
              </Fragment>
            ))}
            <span className="muted"> · </span>
            <Link to="/account" state={{ claimFocus: true }}>
              someone else
            </Link>
          </>
        ) : (
          <Link to="/account" state={{ claimFocus: true }}>
            Claim your player name ›
          </Link>
        )}
      </p>
      <button className="link-button claim-hide" onClick={dismiss} title="You can still claim from your account page">
        Hide
      </button>
    </section>
  );
}
