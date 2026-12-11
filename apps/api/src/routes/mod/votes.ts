import type { StarVotesForReview } from "@kaizo/shared";
import { Hono } from "hono";
import type { AppEnv } from "../../app";
import { evaluateStars } from "../../votes";

/**
 * GET /mod/votes: every star that has tier votes, with each vote weighed against today's tiers.
 * Flagged stars (strong votes whose brackets don't overlap) come first. ?star=<id> for one star.
 */
export const modVotesRoute = new Hono<AppEnv>().get("/", async (c) => {
  const one = Number(c.req.query("star"));
  const evaluated = await evaluateStars(c.var.db, Number.isInteger(one) && one > 0 ? [one] : null);
  const body: StarVotesForReview[] = [...evaluated.values()]
    .filter((e) => !e.star.archivedAt)
    .map((e) => ({
      star: { id: e.star.id, slug: e.star.slug, stage: e.star.stage, name: e.star.name, tier: e.star.tier, tierLocked: e.star.tierLocked, anchor: e.star.isAnchor },
      consensus: e.consensus,
      weight: e.weight,
      needed: e.needed,
      flagged: e.flagged,
      votes: e.votes,
    }))
    .sort((a, b) => Number(b.flagged) - Number(a.flagged) || b.star.tier - a.star.tier || b.votes.length - a.votes.length);
  return c.json(body);
});
