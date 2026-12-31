import type {
  ActivityItem,
  ArchivedStar,
  BannedPlayer,
  LevelEntry,
  BackgroundSlide,
  AuditPage,
  AlphabetEntry,
  Badge,
  BingoCardForReview,
  BingoLevel,
  BingoMonth,
  BossBoard,
  DuelAction,
  DuelDetail,
  DuelInput,
  DuelList,
  LookInput,
  Looks,
  MyBingo,
  MyShop,
  ShopItem,
  TitleAction,
  TitleForReview,
  BountyBoard,
  GuessAnswer,
  GuessDay,
  GuessPick,
  PackAction,
  PackDetail,
  PackForReview,
  PackInput,
  PackSummary,
  MyFirstSteps,
  StarterStar,
  StartersInput,
  EventPick,
  MyGames,
  RewardEntry,
  SeasonBoard,
  StairsEntry,
  StarEvents,
  ClaimForReview,
  LeaderboardEntry,
  HackDetail,
  HackMergeResult,
  HackClearInput,
  HackClearPlan,
  HeaderImageInput,
  SiteHeaders,
  SiteHeaderSlot,
  UploadedImage,
  StarInput,
  NewStarApproval,
  Submission,
  SubmissionForReview,
  SubmissionInput,
  SubmissionStatus,
  ClaimStatus,
  IdentityProvider,
  Me,
  OAuthProvider,
  PlayerDetail,
  PlayerSummary,
  Role,
  StarDetail,
  StarSummary,
  StarVotesForReview,
  TierVote,
  TierVoteInput,
  UserSummary,
  UsageReport,
} from "@kaizo/shared";

export const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:8787").replace(/\/$/, "");

const TOKEN_KEY = "kaizo_token";
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
  window.dispatchEvent(new Event("kaizo-auth"));
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  // A Blob is sent as-is (image uploads); anything else as JSON.
  if (body instanceof Blob) headers["Content-Type"] = body.type;
  else if (body !== undefined) headers["Content-Type"] = "application/json";
  const payload = body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body);
  const res = await fetch(`${API_URL}${path}`, { method, headers, body: payload });
  if (res.status === 401 && token) setToken(null); // expired or revoked session
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new ApiError(res.status, err?.error ?? res.statusText);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

const q = (params: Record<string, string>) => new URLSearchParams(params).toString();

export const api = {
  stars: () => request<StarSummary[]>("GET", "/stars"),
  star: (slug: string) => request<StarDetail>("GET", `/stars/${encodeURIComponent(slug)}`),
  player: (slug: string) => request<PlayerDetail>("GET", `/players/${encodeURIComponent(slug)}`),
  myVote: (starId: number) => request<TierVote | null>("GET", `/stars/${starId}/my-vote`),
  setMyVote: (starId: number, vote: TierVoteInput) => request<{ ok: true }>("PUT", `/stars/${starId}/my-vote`, vote),
  clearMyVote: (starId: number) => request<void>("DELETE", `/stars/${starId}/my-vote`),
  searchPlayers: (search: string) => request<PlayerSummary[]>("GET", `/players?${q({ search })}`),

  providers: () => request<{ providers: OAuthProvider[]; email: boolean; devLogin: boolean }>("GET", "/auth/providers"),
  me: () => request<Me>("GET", "/auth/me"),
  updateMe: (displayName: string) => request<Me>("PATCH", "/auth/me", { displayName }),
  logout: () => request<void>("DELETE", "/auth/session"),
  linkTicket: () => request<{ ticket: string }>("POST", "/auth/link-ticket"),
  unlinkIdentity: (provider: IdentityProvider) => request<Me>("DELETE", `/auth/identities/${provider}`),
  email: {
    signup: (input: { email: string; password: string; displayName: string }) => request<{ sent: true }>("POST", "/auth/email/signup", input),
    login: (email: string, password: string) => request<{ token: string }>("POST", "/auth/email/login", { email, password }),
    forgot: (email: string) => request<{ sent: true }>("POST", "/auth/email/forgot", { email }),
    /** The link from a confirmation email: a new account's session, or `linked` when it added a login to an account. */
    verify: (token: string) => request<{ token?: string; linked?: true }>("POST", "/auth/email/verify", { token }),
    reset: (token: string, password: string) => request<{ token: string }>("POST", "/auth/email/reset", { token, password }),
    link: (email: string, password: string) => request<{ sent: true }>("POST", "/auth/email/link", { email, password }),
    changePassword: (current: string, password: string) => request<{ ok: true }>("POST", "/auth/email/password", { current, password }),
  },

  claimSuggestions: () => request<PlayerSummary[]>("GET", "/claims/suggestions"),
  createClaim: (playerId: number, note: string) => request<Me>("POST", "/claims", { playerId, note }),
  cancelClaim: (id: number) => request<Me>("DELETE", `/claims/${id}`),
  claims: (status: ClaimStatus) => request<ClaimForReview[]>("GET", `/claims?${q({ status })}`),
  approveClaim: (id: number) => request<{ ok: true }>("POST", `/claims/${id}/approve`),
  rejectClaim: (id: number, reason: string) => request<{ ok: true }>("POST", `/claims/${id}/reject`, { reason }),

  submit: (input: SubmissionInput) => request<{ id: number }>("POST", "/submissions", input),
  mySubmissions: () => request<Submission[]>("GET", "/submissions/mine"),
  withdrawSubmission: (id: number) => request<void>("DELETE", `/submissions/${id}`),
  submissions: (status: SubmissionStatus) => request<SubmissionForReview[]>("GET", `/submissions?${q({ status })}`),
  pendingSubmissionCount: () => request<{ count: number }>("GET", "/submissions/pending-count"),
  hackClearPlan: (hackId: number) => request<HackClearPlan>("GET", `/submissions/hack/${hackId}`),
  submitHack: (input: HackClearInput) => request<{ id: number }>("POST", "/submissions/hack", input),
  /** `starIds`: for a full-hack clear, the stars to add clears for (all when left out). */
  approveSubmission: (id: number, playerId?: number, star?: NewStarApproval, starIds?: number[]) =>
    request<{ ok: true }>("POST", `/submissions/${id}/approve`, { playerId, star, starIds }),
  rejectSubmission: (id: number, reason: string) => request<{ ok: true }>("POST", `/submissions/${id}/reject`, { reason }),

  users: (search: string) => request<UserSummary[]>("GET", `/users?${q({ search })}`),

  hacks: () => request<HackDetail[]>("GET", "/hacks"),
  siteHeaders: () => request<SiteHeaders>("GET", "/site-headers"),
  backgrounds: () => request<BackgroundSlide[]>("GET", "/backgrounds"),
  activity: () => request<ActivityItem[]>("GET", "/activity"),
  leaderboard: () => request<LeaderboardEntry[]>("GET", "/leaderboard"),
  games: {
    events: () => request<StarEvents>("GET", "/games/events"),
    season: (season?: string) => request<SeasonBoard>("GET", `/games/season${season ? `?${q({ season })}` : ""}`),
    alphabet: () => request<AlphabetEntry[]>("GET", "/games/alphabet"),
    stairs: () => request<StairsEntry[]>("GET", "/games/stairs"),
    me: () => request<MyGames>("GET", "/games/me"),
    rewards: () => request<RewardEntry[]>("GET", "/games/rewards"),
    packs: () => request<PackSummary[]>("GET", "/games/packs"),
    myPacks: () => request<PackSummary[]>("GET", "/games/packs/mine"),
    pack: (slug: string) => request<PackDetail>("GET", `/games/packs/${encodeURIComponent(slug)}`),
    createPack: (input: PackInput) => request<{ slug: string }>("POST", "/games/packs", input),
    updatePack: (id: number, input: PackInput) => request<{ slug: string }>("PUT", `/games/packs/${id}`, input),
    publishPack: (id: number) => request<{ ok: true }>("POST", `/games/packs/${id}/publish`),
    deletePack: (id: number) => request<void>("DELETE", `/games/packs/${id}`),
    reportPack: (id: number, reason: string) => request<{ ok: true }>("POST", `/games/packs/${id}/report`, { reason }),
    guessToday: () => request<GuessDay>("GET", "/games/guess/today"),
    guess: (day: string, round: number, guess: number) => request<GuessAnswer>("POST", `/games/guess/${day}/${round}`, { guess }),
    firstSteps: () => request<StarterStar[]>("GET", "/games/first-steps"),
    myFirstSteps: () => request<MyFirstSteps>("GET", "/games/first-steps/me"),
    bounties: () => request<BountyBoard>("GET", "/games/bounties"),
    addBounty: (starId: number, coins: number) => request<{ id: number }>("POST", "/games/bounties", { starId, coins }),
    looks: () => request<Looks>("GET", "/games/looks"),
    shop: () => request<MyShop>("GET", "/games/shop/me"),
    buy: (item: ShopItem) => request<MyShop>("POST", "/games/shop/buy", { item }),
    wear: (look: LookInput) => request<MyShop>("PUT", "/games/shop/look", look),
    boss: () => request<BossBoard>("GET", "/games/boss"),
    bingo: () => request<BingoMonth>("GET", "/games/bingo"),
    myBingo: () => request<MyBingo>("GET", "/games/bingo/me"),
    duels: () => request<DuelList>("GET", "/games/duels"),
    duelTurns: () => request<{ count: number }>("GET", "/games/duels/turns"),
    duelOpponents: () => request<{ slug: string; displayName: string }[]>("GET", "/games/duels/opponents"),
    duel: (id: number) => request<DuelDetail>("GET", `/games/duels/${id}`),
    challenge: (input: DuelInput) => request<{ id: number }>("POST", "/games/duels", input),
    duelAction: (id: number, action: DuelAction) => request<{ ok: true }>("POST", `/games/duels/${id}/${action}`),
    duelPick: (id: number, starId: number) => request<{ ok: true }>("POST", `/games/duels/${id}/pick`, { starId }),
    badges: (playerId: number) => request<Badge[]>("GET", `/games/players/${playerId}/badges`),
  },
  mod: {
    createStar: (input: StarInput) => request<{ id: number; slug: string }>("POST", "/mod/stars", input),
    updateStar: (id: number, patch: Partial<StarInput> & { tierLocked?: boolean; isAnchor?: boolean }) => request<{ ok: true }>("PATCH", `/mod/stars/${id}`, patch),
    votes: (starId?: number) => request<StarVotesForReview[]>("GET", `/mod/votes${starId ? `?${q({ star: String(starId) })}` : ""}`),
    archiveStar: (id: number) => request<{ ok: true }>("POST", `/mod/stars/${id}/archive`),
    restoreStar: (id: number) => request<{ ok: true }>("POST", `/mod/stars/${id}/restore`),
    archivedStars: () => request<ArchivedStar[]>("GET", "/mod/stars/archived"),

    addRecord: (starId: number, input: { playerId?: number; newPlayerName?: string; videoUrl?: string; achievedAt?: string }) =>
      request<unknown>("POST", `/mod/stars/${starId}/records`, input),
    updateRecord: (id: number, patch: { videoUrl?: string | null; achievedAt?: string | null; playerId?: number }) =>
      request<unknown>("PATCH", `/mod/records/${id}`, patch),
    deleteRecord: (id: number) => request<void>("DELETE", `/mod/records/${id}`),
    reorderRecords: (starId: number, recordIds: number[]) => request<unknown>("PUT", `/mod/stars/${starId}/records/order`, { recordIds }),

    updatePlayer: (id: number, patch: { displayName?: string; country?: string | null }) => request<unknown>("PATCH", `/mod/players/${id}`, patch),
    addAlias: (id: number, alias: string) => request<unknown>("POST", `/mod/players/${id}/aliases`, { alias }),
    removeAlias: (id: number, alias: string) => request<unknown>("POST", `/mod/players/${id}/aliases/remove`, { alias }),
    bannedPlayers: () => request<BannedPlayer[]>("GET", "/mod/players/banned"),
    banPlayer: (id: number, reason: string | null) => request<{ ok: true }>("POST", `/mod/players/${id}/ban`, { reason }),
    unbanPlayer: (id: number) => request<{ ok: true }>("POST", `/mod/players/${id}/unban`, {}),
    mergePlayer: (id: number, intoPlayerId: number) => request<{ ok: true; slug: string }>("POST", `/mod/players/${id}/merge`, { intoPlayerId }),

    createHack: (input: { abbreviation: string; name?: string; creators?: string; url?: string }) => request<unknown>("POST", "/mod/hacks", input),
    updateHack: (id: number, patch: { abbreviation?: string; name?: string | null; creators?: string | null; url?: string | null }) =>
      request<unknown>("PATCH", `/mod/hacks/${id}`, patch),
    deleteHack: (id: number) => request<{ ok: true }>("DELETE", `/mod/hacks/${id}`),
    mergeHack: (id: number, intoHackId: number) => request<HackMergeResult>("POST", `/mod/hacks/${id}/merge`, { intoHackId }),

    uploadImage: (image: Blob) => request<UploadedImage>("POST", "/mod/images", image),
    levels: () => request<LevelEntry[]>("GET", "/mod/levels"),
    setStarHeader: (starId: number, input: HeaderImageInput) => request<{ ok: true }>("PUT", `/mod/stars/${starId}/header`, input),
    setSiteHeader: (slot: SiteHeaderSlot, input: HeaderImageInput) => request<{ ok: true }>("PUT", `/mod/site-headers/${slot}`, input),

    events: () => request<EventPick[]>("GET", "/mod/games/events"),
    /** `starId` null: another random star. */
    setEvent: (id: number, starId: number | null) => request<{ ok: true }>("PUT", `/mod/games/events/${id}`, { starId }),
    guessClips: () => request<GuessPick[]>("GET", "/mod/games/guess"),
    /** `starId` null: another random clip. */
    setGuessClip: (day: string, round: number, starId: number | null) => request<{ ok: true }>("PUT", `/mod/games/guess/${day}/${round}`, { starId }),
    packs: () => request<PackForReview[]>("GET", "/mod/games/packs"),
    packAction: (id: number, action: PackAction) => request<{ ok: true }>("POST", `/mod/games/packs/${id}`, { action }),
    setStarters: (stars: StartersInput) => request<{ ok: true }>("PUT", "/mod/games/first-steps", { stars }),
    setBossHealth: (hp: number) => request<{ ok: true }>("PUT", "/mod/games/boss", { hp }),
    bingo: () => request<BingoCardForReview[]>("GET", "/mod/games/bingo"),
    swapSquare: (month: string, level: BingoLevel, index: number) => request<{ ok: true }>("POST", `/mod/games/bingo/${month}/${level}/${index}`),
    titles: () => request<TitleForReview[]>("GET", "/mod/games/titles"),
    titleAction: (userId: number, action: TitleAction) => request<{ ok: true }>("POST", `/mod/games/titles/${userId}`, { action }),
    /** Gives coins, or takes them when negative. Returns the new balance. */
    adjustCoins: (input: { userId: number; coins: number; reason: string }) => request<{ coins: number }>("POST", "/mod/games/coins", input),

    audit: (filter: Record<string, string>) => request<AuditPage>("GET", `/mod/audit?${q(filter)}`),
    revert: (entryId: number) => request<{ ok: true }>("POST", `/mod/audit/${entryId}/revert`),
  },
  admin: {
    usage: (refresh = false) => request<UsageReport>("GET", `/admin/usage${refresh ? "?refresh=1" : ""}`),
  },
  updateUser: (id: number, patch: { role?: Role; playerId?: number | null }) => request<UserSummary>("PATCH", `/users/${id}`, patch),
};

/** Full-page navigation URLs for OAuth (these leave the site and come back to /auth/callback). */
export const authUrls = {
  login: (provider: OAuthProvider) => `${API_URL}/auth/${provider}/start?${q({ redirect: location.origin })}`,
  link: (provider: OAuthProvider, ticket: string) =>
    `${API_URL}/auth/${provider}/start?${q({ redirect: location.origin, ticket })}`,
  dev: (name: string, role: Role) => `${API_URL}/auth/dev?${q({ name, role, redirect: location.origin })}`,
};
