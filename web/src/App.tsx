import { Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth/AuthProvider";
import { SetPassword, SignIn } from "./auth/SignIn";
import { AppNotIncluded } from "./auth/AppNotIncluded";
import { COACH_TOOLS } from "./lib/apps";
import { ClubProvider } from "./club/ClubProvider";
import { Layout } from "./components/Layout";
import { PageErrorBoundary } from "./components/PageErrorBoundary";
import { lazyPage } from "./lib/lazyPage";
import { Attendance } from "./pages/Attendance";
import { Feedback } from "./pages/Feedback";
import { Home } from "./pages/Home";
import { SectionPage } from "./pages/SectionPage";
import { Settings } from "./pages/Settings";
import { Stopwatch } from "./pages/Stopwatch";
import { SwimmerProfile } from "./pages/SwimmerProfile";
import { Swimmers } from "./pages/Swimmers";
import { SquadReviewGate, StatsHub } from "./pages/stats/StatsHub";

// Statistics screens carry Chart.js, so they load only when opened.
const Regression = lazyPage(() => import("./pages/stats/Regression"));
const Compare = lazyPage(() => import("./pages/stats/Compare"));
const SquadReview = lazyPage(() => import("./pages/stats/SquadReview"));
const TestResults = lazyPage(() => import("./pages/stats/TestResults"));
const AwardsProgress = lazyPage(() => import("./pages/stats/AwardsProgress"));
const SquadStanding = lazyPage(() => import("./pages/stats/SquadStanding"));
// Less-used sections load when first opened, keeping the first download small.
const Drills = lazyPage(() => import("./pages/Drills").then(x => ({ default: x.Drills })));
const VocabReview = lazyPage(() => import("./pages/vocab/Review").then(x => ({ default: x.VocabReview })));
const Competitions = lazyPage(() => import("./pages/Competitions").then(x => ({ default: x.Competitions })));
const Timetables = lazyPage(() => import("./pages/timetables/Timetables").then(x => ({ default: x.Timetables })));
const TimetableForm = lazyPage(() => import("./pages/timetables/TimetableForm").then(x => ({ default: x.TimetableForm })));
const Season = lazyPage(() => import("./pages/season/Season").then(x => ({ default: x.Season })));
const Planning = lazyPage(() => import("./pages/season/Planning").then(x => ({ default: x.Planning })));
const CompForm = lazyPage(() => import("./pages/season/CompForm").then(x => ({ default: x.CompForm })));
const MacroForm = lazyPage(() => import("./pages/season/MacroForm").then(x => ({ default: x.MacroForm })));
const Micros = lazyPage(() => import("./pages/season/Micros").then(x => ({ default: x.Micros })));
const PlanList = lazyPage(() => import("./pages/plans/PlanList").then(x => ({ default: x.PlanList })));
const PlanArchive = lazyPage(() => import("./pages/plans/PlanArchive").then(x => ({ default: x.PlanArchive })));
const PlanView = lazyPage(() => import("./pages/plans/PlanView").then(x => ({ default: x.PlanView })));
const PlanEditor = lazyPage(() => import("./pages/plans/PlanEditor").then(x => ({ default: x.PlanEditor })));
const SessionWriter = lazyPage(() => import("./pages/plans/SessionWriter").then(x => ({ default: x.SessionWriter })));
const MeasuresHub = lazyPage(() => import("./pages/measures/Measures").then(x => ({ default: x.MeasuresHub })));
const Library = lazyPage(() => import("./pages/measures/Measures").then(x => ({ default: x.Library })));
const ProtocolPage = lazyPage(() => import("./pages/measures/ProtocolPage").then(x => ({ default: x.ProtocolPage })));
const StartRun = lazyPage(() => import("./pages/measures/StartRun").then(x => ({ default: x.StartRun })));
const RunSession = lazyPage(() => import("./pages/measures/RunSession").then(x => ({ default: x.RunSession })));
const WorkTagList = lazyPage(() => import("./pages/measures/WorkTags").then(x => ({ default: x.WorkTagList })));
const WorkTagPlan = lazyPage(() => import("./pages/measures/WorkTags").then(x => ({ default: x.WorkTagPlan })));
const MmWindows = lazyPage(() => import("./pages/measures/Windows").then(x => ({ default: x.Windows })));
const MmResults = lazyPage(() => import("./pages/measures/Results").then(x => ({ default: x.Results })));
const MonthlyWindow = lazyPage(() => import("./pages/measures/MonthlyWindow").then(x => ({ default: x.MonthlyWindow })));
const StatsMonthlyWindow = lazyPage(() => import("./pages/measures/MonthlyWindow").then(x => ({ default: x.StatsMonthlyWindow })));
const RunTest = lazyPage(() => import("./pages/tests/RunTest").then(x => ({ default: x.RunTest })));
const AwardsHome = lazyPage(() => import("./pages/awards/Awards").then(x => ({ default: x.AwardsHome })));
const SquadAwards = lazyPage(() => import("./pages/awards/Awards").then(x => ({ default: x.SquadAwards })));
const AwardSquadDetail = lazyPage(() => import("./pages/awards/Awards").then(x => ({ default: x.AwardSquadDetail })));
const CriterionMark = lazyPage(() => import("./pages/awards/Awards").then(x => ({ default: x.CriterionMark })));
const SwimmerMark = lazyPage(() => import("./pages/awards/Awards").then(x => ({ default: x.SwimmerMark })));
const MonthlyLogHome = lazyPage(() => import("./pages/monthlylog/MonthlyLog").then(x => ({ default: x.MonthlyLogHome })));
const MonthlyLogEntry = lazyPage(() => import("./pages/monthlylog/MonthlyLog").then(x => ({ default: x.MonthlyLogEntry })));
const MonthlyLogHistory = lazyPage(() => import("./pages/monthlylog/MonthlyLog").then(x => ({ default: x.MonthlyLogHistory })));
const Membership = lazyPage(() => import("./pages/membership/Membership").then(x => ({ default: x.Membership })));
const Users = lazyPage(() => import("./pages/admin/Users").then(x => ({ default: x.Users })));
const AppDev = lazyPage(() => import("./pages/AppDev").then(x => ({ default: x.AppDev })));
const Admin = lazyPage(() => import("./pages/admin/Admin").then(x => ({ default: x.Admin })));
const ManageSquads = lazyPage(() => import("./pages/admin/Admin").then(x => ({ default: x.ManageSquads })));
const AddMember = lazyPage(() => import("./pages/admin/Admin").then(x => ({ default: x.AddMember })));
const MoveSquad = lazyPage(() => import("./pages/admin/Admin").then(x => ({ default: x.MoveSquad })));
const MoveClub = lazyPage(() => import("./pages/admin/Admin").then(x => ({ default: x.MoveClub })));
const Deactivate = lazyPage(() => import("./pages/admin/Admin").then(x => ({ default: x.Deactivate })));
const DataProtection = lazyPage(() => import("./pages/admin/DataProtection").then(x => ({ default: x.DataProtection })));
function PageWait({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  return <PageErrorBoundary resetKey={pathname}><Suspense fallback={<p className="dim">Loading…</p>}>{children}</Suspense></PageErrorBoundary>;
}
const wait = (el: React.ReactNode) => <PageWait>{el}</PageWait>;

/** Old /v2/... links (the preview address) open the same screen at the root. Netlify redirects them too,
 *  but once the app's service worker is installed it answers those links itself. */
function FromV2() {
  const { pathname, search, hash } = useLocation();
  return <Navigate to={(pathname.replace(/^\/v2/, "") || "/") + search + hash} replace />;
}

function Gate() {
  const { ready, session, recovery, accessLoading, clubsWith, featuresError } = useAuth();
  if (!ready) return <div className="loading">Loading…</div>;
  if (session && recovery) return <SetPassword />;
  if (!session) return <SignIn />;
  if (accessLoading) return <div className="loading">Loading your access…</div>;
  const tools = clubsWith(COACH_TOOLS);
  if (featuresError || (tools !== "all" && tools.size === 0)) return <AppNotIncluded />;
  return (
    <ClubProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="settings" element={<Settings />} />
          <Route path="attendance" element={<Attendance />} />
          <Route path="feedback" element={<Feedback />} />
          <Route path="stopwatch" element={<Stopwatch />} />
          <Route path="swimmers" element={<Swimmers />} />
          <Route path="swimmers/:id" element={<SwimmerProfile />} />
          <Route path="sessions" element={wait(<PlanList />)} />
          <Route path="sessions/archive" element={wait(<PlanArchive />)} />
          <Route path="sessions/new" element={wait(<SessionWriter key="new" />)} />
          <Route path="sessions/new/blocks" element={wait(<PlanEditor key="new-blocks" />)} />
          <Route path="sessions/:id" element={wait(<PlanView />)} />
          <Route path="sessions/:id/edit" element={wait(<SessionWriter />)} />
          <Route path="sessions/:id/blocks" element={wait(<PlanEditor />)} />
          <Route path="drills" element={wait(<Drills />)} />
          <Route path="drills/review" element={wait(<VocabReview />)} />
          <Route path="timetables" element={wait(<Timetables />)} />
          <Route path="timetables/new" element={wait(<TimetableForm key="new" />)} />
          <Route path="timetables/:id/edit" element={wait(<TimetableForm />)} />
          <Route path="competitions" element={wait(<Competitions />)} />
          <Route path="season" element={wait(<Season />)} />
          <Route path="season/plan" element={wait(<Planning />)} />
          <Route path="season/competition/new" element={wait(<CompForm key="new" />)} />
          <Route path="season/competition/:id" element={wait(<CompForm />)} />
          <Route path="season/macro/new" element={wait(<MacroForm key="new" />)} />
          <Route path="season/macro/:id" element={wait(<MacroForm />)} />
          <Route path="season/macro/:id/weeks" element={wait(<Micros />)} />
          <Route path="awards" element={wait(<AwardsHome />)} />
          <Route path="awards/squad/:sq" element={wait(<SquadAwards />)} />
          <Route path="awards/squad/:sq/award/:aw" element={wait(<AwardSquadDetail />)} />
          <Route path="awards/squad/:sq/award/:aw/c/:outcome" element={wait(<CriterionMark />)} />
          <Route path="awards/squad/:sq/swimmer/:sw" element={wait(<SwimmerMark />)} />
          <Route path="monthly-log" element={wait(<MonthlyLogHome />)} />
          <Route path="monthly-log/swimmer/:swimmerId" element={wait(<MonthlyLogHistory />)} />
          <Route path="monthly-log/:swimmerId" element={wait(<MonthlyLogEntry />)} />
          <Route path="membership" element={wait(<Membership />)} />
          <Route path="admin" element={wait(<Admin />)} />
          <Route path="admin/squads" element={wait(<ManageSquads />)} />
          <Route path="admin/add-member" element={wait(<AddMember />)} />
          <Route path="admin/move-squad" element={wait(<MoveSquad />)} />
          <Route path="admin/move-club" element={wait(<MoveClub />)} />
          <Route path="admin/deactivate" element={wait(<Deactivate />)} />
          <Route path="admin/users" element={wait(<Users />)} />
          <Route path="admin/data-protection" element={wait(<DataProtection />)} />
          <Route path="appdev" element={wait(<AppDev />)} />
          <Route path="measures" element={wait(<MeasuresHub />)} />
          <Route path="measures/library" element={wait(<Library />)} />
          <Route path="measures/protocol/:id" element={wait(<ProtocolPage />)} />
          <Route path="measures/run" element={wait(<StartRun />)} />
          <Route path="measures/session/:id" element={wait(<RunSession />)} />
          <Route path="measures/results" element={wait(<MmResults />)} />
          <Route path="measures/monthly" element={wait(<MonthlyWindow />)} />
          <Route path="measures/windows" element={wait(<MmWindows />)} />
          <Route path="measures/work" element={wait(<WorkTagList />)} />
          <Route path="measures/work/:id" element={wait(<WorkTagPlan />)} />
          <Route path="statistics/measures" element={<Navigate to="/measures/results" replace />} />
          {/* Test & Assess is retired: old links open Metrics & Measures; archived legacy tests stay viewable. */}
          <Route path="tests" element={<Navigate to="/measures" replace />} />
          <Route path="tests/create" element={<Navigate to="/measures" replace />} />
          <Route path="tests/select" element={<Navigate to="/measures/run" replace />} />
          <Route path="tests/edit" element={<Navigate to="/measures/library" replace />} />
          <Route path="tests/templates/:id" element={<Navigate to="/measures/library" replace />} />
          <Route path="tests/start/:id" element={<Navigate to="/measures/run" replace />} />
          <Route path="tests/run/:id" element={wait(<RunTest />)} />
          <Route path="statistics" element={<StatsHub />} />
          <Route path="statistics/tests" element={wait(<TestResults />)} />
          <Route path="statistics/test-window" element={wait(<StatsMonthlyWindow />)} />
          <Route path="statistics/regression" element={wait(<Regression />)} />
          <Route path="statistics/compare" element={wait(<Compare />)} />
          <Route path="statistics/awards" element={wait(<AwardsProgress />)} />
          <Route path="statistics/standing" element={wait(<SquadStanding />)} />
          <Route path="statistics/squad-review" element={<SquadReviewGate>{wait(<SquadReview />)}</SquadReviewGate>} />
          <Route path="v2/*" element={<FromV2 />} />
          <Route path=":key" element={<SectionPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </ClubProvider>
  );
}

export function App() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  );
}
