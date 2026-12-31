import type { BossFight } from "@kaizo/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { useAuth } from "../auth";
import { useFeature } from "../features";

// Both fail quietly while the API is older than the site, during a deploy.

export function useBoss() {
  const enabled = useFeature("games");
  return useQuery({ queryKey: ["games", "boss"], queryFn: api.games.boss, enabled, retry: false });
}

/** This month's cards, and your ticks when you're logged in. */
export function useBingo() {
  const { me } = useAuth();
  const enabled = useFeature("games");
  const month = useQuery({ queryKey: ["games", "bingo"], queryFn: api.games.bingo, enabled, retry: false });
  const mine = useQuery({ queryKey: ["games", "bingo", "me", me?.id], queryFn: api.games.myBingo, enabled: enabled && !!me, retry: false });
  return { month, mine };
}

/** "January 2027" */
export const monthName = (month: string) => new Date(`${month}-01`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const count = new Intl.NumberFormat("en-US");
export const formatCount = (n: number) => count.format(n);
export const healthLeft = (f: Pick<BossFight, "hp" | "damage" | "defeatedAt">) => (f.defeatedAt ? 0 : Math.max(0, f.hp - f.damage));

/** Bowser's health, in three parts: one for each throw. */
export function HealthBar({ fight }: { fight: BossFight }) {
  const left = healthLeft(fight);
  const share = left / fight.hp;
  return (
    <div className="health" role="meter" aria-label="Bowser’s health" aria-valuemin={0} aria-valuemax={fight.hp} aria-valuenow={left} aria-valuetext={`${formatCount(left)} of ${formatCount(fight.hp)} left`}>
      {[0, 1, 2].map((i) => (
        <span key={i}>
          <span style={{ width: `${Math.min(1, Math.max(0, share * 3 - i)) * 100}%` }} />
        </span>
      ))}
    </div>
  );
}
