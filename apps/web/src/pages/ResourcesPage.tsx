import { VOTES } from "@kaizo/shared";
import { Link } from "react-router";

export function ResourcesPage() {
  return (
    <>
      <h1>Resources</h1>
      <section className="resources-section" aria-labelledby="how-tiers-work">
        <h2 id="how-tiers-work">How tiers work</h2>
        <p>
          A tier is a group of stars that are about as hard as each other. Tier 1 is the easiest, and difficulty roughly doubles every four tiers. The
          top is open: a star harder than everything on the list starts a new tier. Stars in the same tier are ties, so the list shows them most-cleared
          first.
        </p>
        <p>
          Tiers come from votes. When you submit a clear, or on the page of a star you’ve cleared, you place it between two stars you’ve cleared,
          harder than one and easier than the other, and pick the tier you think fits. A tight bracket counts for more than a wide one, and a vote far
          from the voter’s own level counts for less. Once {VOTES.minVotes} votes count, the star’s tier is their weighted middle.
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
