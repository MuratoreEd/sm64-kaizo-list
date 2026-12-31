import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Outlet, Route, Routes } from "react-router";
import { AuthProvider } from "./auth";
import { RequireFeature } from "./features";
import { Layout } from "./Layout";
import { AccountPage } from "./pages/AccountPage";
import { AuthCallbackPage } from "./pages/AuthCallbackPage";
import { EmailLinkPage } from "./pages/EmailLinkPage";
import { LoginPage } from "./pages/LoginPage";
import { ArchivedStarsPage } from "./pages/mod/ArchivedStarsPage";
import { BannedPlayersPage } from "./pages/mod/BannedPlayersPage";
import { LevelHeadersPage } from "./pages/mod/LevelHeadersPage";
import { ClaimsPage } from "./pages/mod/ClaimsPage";
import { HacksPage } from "./pages/mod/HacksPage";
import { HistoryPage } from "./pages/mod/HistoryPage";
import { ModGamesPage } from "./pages/mod/ModGamesPage";
import { ModHomePage } from "./pages/mod/ModHomePage";
import { UsersPage } from "./pages/mod/UsersPage";
import { AlphabetPage } from "./pages/games/AlphabetPage";
import { BingoPage } from "./pages/games/BingoPage";
import { BossPage } from "./pages/games/BossPage";
import { BountiesPage } from "./pages/games/BountiesPage";
import { DuelPage } from "./pages/games/DuelPage";
import { DuelsPage } from "./pages/games/DuelsPage";
import { EventStarPage } from "./pages/games/EventStarPage";
import { FirstStepsPage } from "./pages/games/FirstStepsPage";
import { GamesPage } from "./pages/games/GamesPage";
import { GuessPage } from "./pages/games/GuessPage";
import { EditPackPage, NewPackPage } from "./pages/games/PackEditPage";
import { PackPage } from "./pages/games/PackPage";
import { PacksPage } from "./pages/games/PacksPage";
import { RoulettePage } from "./pages/games/RoulettePage";
import { ShopPage } from "./pages/games/ShopPage";
import { StairsPage } from "./pages/games/StairsPage";
import { SeasonPage } from "./pages/games/SeasonPage";
import { LeaderboardsPage } from "./pages/LeaderboardsPage";
import { ListPage } from "./pages/ListPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { PlayerPage } from "./pages/PlayerPage";
import { ResourcesPage } from "./pages/ResourcesPage";
import { StarPage } from "./pages/StarPage";
import { SubmitPage } from "./pages/SubmitPage";
import { SubmissionsPage } from "./pages/mod/SubmissionsPage";
import { SiteHeadersPage } from "./pages/mod/SiteHeadersPage";
import { VotesPage } from "./pages/mod/VotesPage";
import { UsagePage } from "./pages/admin/UsagePage";
import "./styles.css";
import "./theme.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, retry: 1 } },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<ListPage />} />
            <Route path="stars/:slug" element={<StarPage />} />
            <Route path="players/:slug" element={<PlayerPage />} />
            <Route path="leaderboards" element={<LeaderboardsPage />} />
            <Route
              path="games"
              element={
                <RequireFeature feature="games">
                  <Outlet />
                </RequireFeature>
              }
            >
              <Route index element={<GamesPage />} />
              <Route path="roulette" element={<RoulettePage />} />
              <Route path="star" element={<EventStarPage />} />
              <Route path="alphabet" element={<AlphabetPage />} />
              <Route path="stairs" element={<StairsPage />} />
              <Route path="guess" element={<GuessPage />} />
              <Route path="packs" element={<PacksPage />} />
              <Route path="packs/new" element={<NewPackPage />} />
              <Route path="packs/:slug" element={<PackPage />} />
              <Route path="packs/:slug/edit" element={<EditPackPage />} />
              <Route path="bounties" element={<BountiesPage />} />
              <Route path="first-steps" element={<FirstStepsPage />} />
              <Route path="season" element={<SeasonPage />} />
              <Route path="bowser" element={<BossPage />} />
              <Route path="bingo" element={<BingoPage />} />
              <Route path="duels" element={<DuelsPage />} />
              <Route path="duels/:id" element={<DuelPage />} />
              <Route path="shop" element={<ShopPage />} />
            </Route>
            <Route path="resources" element={<ResourcesPage />} />
            <Route path="login" element={<LoginPage />} />
            <Route path="auth/callback" element={<AuthCallbackPage />} />
            <Route path="auth/email" element={<EmailLinkPage />} />
            <Route path="account" element={<AccountPage />} />
            <Route path="mod" element={<ModHomePage />} />
            <Route path="submit" element={<SubmitPage />} />
            <Route path="mod/claims" element={<ClaimsPage />} />
            <Route path="mod/submissions" element={<SubmissionsPage />} />
            <Route path="mod/users" element={<UsersPage />} />
            <Route path="mod/history" element={<HistoryPage />} />
            <Route path="mod/hacks" element={<HacksPage />} />
            <Route path="mod/archived" element={<ArchivedStarsPage />} />
            <Route path="mod/banned" element={<BannedPlayersPage />} />
            <Route path="mod/levels" element={<LevelHeadersPage />} />
            <Route path="mod/headers" element={<SiteHeadersPage />} />
            <Route path="mod/games" element={<ModGamesPage />} />
            <Route path="mod/votes" element={<VotesPage />} />
            <Route path="admin/usage" element={<UsagePage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
