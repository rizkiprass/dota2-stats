import { createRootRoute, createRoute, createRouter, lazyRouteComponent } from "@tanstack/react-router";
import { RootLayout } from "./components/RootLayout";
import { Dashboard } from "./components/Dashboard";
import { LeaderboardIndex } from "./components/LeaderboardIndex";
import { Records } from "./components/Records";

const rootRoute = createRootRoute({ component: RootLayout });

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: Dashboard,
});

// Lazily loaded so Recharts and the profile view stay out of the dashboard chunk.
const playerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/player/$playerId",
  component: lazyRouteComponent(() => import("./components/PlayerProfile"), "PlayerProfile"),
});

const leaderboardsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/leaderboards",
  component: LeaderboardIndex,
});

const recordsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/records",
  component: Records,
});

// One generic detail page for every leaderboard category, split out of the
// dashboard chunk the same way the profile route is.
const leaderboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/leaderboard/$category",
  component: lazyRouteComponent(() => import("./components/LeaderboardDetail"), "LeaderboardDetail"),
});

// Match history pulls the per-match payload, so it stays out of the dashboard
// chunk and out of the always-fetched stats payload.
const matchesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/matches",
  component: lazyRouteComponent(() => import("./components/MatchHistory"), "MatchHistory"),
});

const matchDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/matches/$matchId",
  component: lazyRouteComponent(() => import("./components/MatchDetail"), "MatchDetail"),
});

const heroRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/hero/$heroId",
  component: lazyRouteComponent(() => import("./components/HeroDetail"), "HeroDetail"),
});

const highlightsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/highlights",
  component: lazyRouteComponent(() => import("./components/Highlights"), "Highlights"),
});

const trophyCaseRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/trophy-case",
  component: lazyRouteComponent(() => import("./components/TrophyCase"), "TrophyCase"),
});

const trophyDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/trophy-case/$badgeId",
  component: lazyRouteComponent(() => import("./components/TrophyDetail"), "TrophyDetail"),
});

const routeTree = rootRoute.addChildren([trophyDetailRoute, trophyCaseRoute, highlightsRoute, indexRoute, playerRoute, heroRoute, leaderboardsRoute, recordsRoute, leaderboardRoute, matchesRoute, matchDetailRoute]);

export const router = createRouter({ routeTree, defaultPreload: "intent" });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
