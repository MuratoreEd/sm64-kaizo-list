import { VOTES } from "@kaizo/shared";
import { Link } from "react-router";

export function ResourcesPage() {
  return (
    <>
      <h1>Resources</h1>
      <section className="resources-section" aria-labelledby="how-tiers-work">
        <h2 id="how-tiers-work">How tiers work</h2>
        <p>
          Tiers are the community sheet’s tiers: 1 is the easiest, difficulty roughly doubles every two tiers, and the top is open, so a star harder
          than everything on the list starts a new tier. Each tier is split into thirds, low, mid and high, written 6−, 6 and 6+ in tight spots. On the
          sheet’s decimal scale, tier 6 runs from 5.5 to 6.49: Low 6 is 5.5–5.83, Mid 6 5.84–6.16 and High 6 6.17–6.49. Stars in the same third are
          ties, so the list shows them most-cleared first.
        </p>
        <p>
          Tiers come from votes. When you submit a clear, or on the page of a star you’ve cleared, you place it between two stars you’ve cleared,
          harder than one and easier than the other, and pick the tier you think fits. A tight bracket counts for more than a wide one, and a vote far
          from the voter’s own level counts for less. Every star starts on the sheet’s rating. Once its votes weigh enough, about two decent votes
          (weight {VOTES.minWeight}), or one from the only player who has cleared it, the star’s tier is their weighted middle.
        </p>
        <h3 id="anchors">Anchors</h3>
        <p>
          Anchors are well-known stars whose tier is agreed: they show what a tier feels like. Mods mark them and lock their tier, so votes don’t move
          them, and the vote form compares against them first.
        </p>
        <p>
          Every star is worth points by its tier. <Link to="/leaderboards">The leaderboard</Link> explains how they add up.
        </p>
      </section>
    </>
  );
}
