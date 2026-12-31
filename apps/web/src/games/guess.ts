import type { GuessAnswer, GuessDay } from "@kaizo/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api";
import { useAuth } from "../auth";
import { useFeature } from "../features";

const KEY = "kaizo64.guess";

/** A logged-out visitor's answers, which only this browser has. */
function saved(day: string): GuessAnswer[] {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "null") as { day?: string; answers?: GuessAnswer[] } | null;
    return stored?.day === day && Array.isArray(stored.answers) ? stored.answers : [];
  } catch {
    return [];
  }
}

/** Today's clips and your answers so far, from your account or this browser. */
export function useGuessDay(): { query: ReturnType<typeof useQuery<GuessDay>>; day: GuessDay | undefined; answers: GuessAnswer[]; add: (answer: GuessAnswer) => void } {
  const { me, loading } = useAuth();
  const queryClient = useQueryClient();
  const enabled = useFeature("games") && !loading;
  const [, rerender] = useState(0);
  const key = ["games", "guess", me?.id ?? null];
  const query = useQuery({ queryKey: key, queryFn: api.games.guessToday, enabled, retry: false });
  const day = query.data;
  const answers = !day ? [] : me ? day.answers : saved(day.day);
  const add = (answer: GuessAnswer) => {
    if (!day) return;
    const next = [...answers.filter((a) => a.round !== answer.round), answer].sort((a, b) => a.round - b.round);
    if (me) {
      queryClient.setQueryData<GuessDay>(key, { ...day, answers: next });
      // The last clip pays coins and season points.
      if (next.length === day.rounds.length) for (const what of ["me", "rewards", "season"]) void queryClient.invalidateQueries({ queryKey: ["games", what] });
    } else {
      try {
        localStorage.setItem(KEY, JSON.stringify({ day: day.day, answers: next }));
      } catch {
        // Storage is off: the score just isn't kept.
      }
      rerender((n) => n + 1);
    }
  };
  return { query, day, answers, add };
}
