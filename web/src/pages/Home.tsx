import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { ClubPicker } from "../club/ClubPicker";
import { useClub } from "../club/ClubProvider";
import { allowedItems, panelSpans, PANELS, sizeOf, useHomeLayout, type LayoutItem } from "../home/layout";
import { PANEL_COMPONENTS } from "../home/Panels";
import { SECTIONS } from "../sections";
import { useMinWidth } from "../lib/device";

// Configurable home screen: role-based information panels first, then only the
// section buttons the user has switched on in Settings, both in their chosen order.
export function Home() {
  const { access } = useAuth();
  const { layout, loading } = useHomeLayout();
  const { club } = useClub();
  // Grid columns follow the window: 3 at 1440px and wider, 2 from 1100px, else 1 (A-129).
  const wide3 = useMinWidth(1440);
  const wide2 = useMinWidth(1100);
  const cols = wide3 ? 3 : wide2 ? 2 : 1;
  const { panels, buttons } = allowedItems(layout, access);
  const shownPanels = panels.filter(p => p.visible);
  const shownButtons = buttons.filter(b => b.visible);

  // System-wide panels and club panels are kept in separate groups, so the club
  // picker sits directly above the figures it controls. Each group keeps the
  // user's own order; whichever group has the user's first panel comes first.
  const scopeOf = (p: LayoutItem) => PANELS.find(d => d.id === p.id)?.scope ?? "club";
  const systemPanels = shownPanels.filter(p => scopeOf(p) === "system");
  const clubPanels = shownPanels.filter(p => scopeOf(p) === "club");
  const clubFirst = shownPanels.length > 0 && scopeOf(shownPanels[0]) === "club";

  // Each group is its own grid, so spans (S/M/L plus the fill rule) are worked out per group.
  const renderPanels = (list: LayoutItem[]) => {
    const spans = panelSpans(list.map(sizeOf), cols);
    return (
      <div className="panel-grid">
        {list.map((p, i) => {
          const Panel = PANEL_COMPONENTS[p.id as keyof typeof PANEL_COMPONENTS];
          return <Panel key={p.id} span={spans[i]} />;
        })}
      </div>
    );
  };

  const systemGroup = systemPanels.length > 0 && (
    <section className="panel-group" aria-label="All clubs">{renderPanels(systemPanels)}</section>
  );
  const clubGroup = clubPanels.length > 0 && (
    <section className="panel-group" aria-labelledby="club-group-title">
      <div className="group-head">
        <h2 id="club-group-title" className="group-title">Club{club && <span className="desk-only"> · {club}</span>}</h2>
        <ClubPicker hideLabel />
      </div>
      {renderPanels(clubPanels)}
    </section>
  );

  return (
    <>
      <div className="page-head row">
        <div>
          <h1>Home</h1>
        </div>
        <Link to="/settings" className="btn small">Customise</Link>
      </div>

      {(access?.roles?.length ?? 0) === 0 && (
        <p className="notice warn">Your account doesn't have a role yet. Ask your club admin to give you one.</p>
      )}

      {!loading && (
        <>
          {clubFirst ? <>{clubGroup}{systemGroup}</> : <>{systemGroup}{clubGroup}</>}

          {shownButtons.length > 0 && (
            <>
              <h2 className="section-title">Shortcuts</h2>
              <div className="tile-grid">
                {shownButtons.map(b => {
                  const s = SECTIONS.find(x => x.key === b.id)!;
                  return (
                    <Link key={s.key} to={`/${s.key}`} className="tile">
                      <span className="tile-icon" aria-hidden="true">{s.icon}</span>
                      <span className="tile-text">
                        <strong>{s.label}</strong>
                        <span className="dim">{s.blurb}</span>
                      </span>
                      {!s.migrated && <span className="chip">current app</span>}
                    </Link>
                  );
                })}
              </div>
            </>
          )}

          {shownPanels.length === 0 && shownButtons.length === 0 && (access?.roles?.length ?? 0) > 0 && (
            <div className="card">
              <p>Your home screen is empty. Choose panels and shortcuts in <Link to="/settings">Settings</Link>, or use the menu.</p>
            </div>
          )}
        </>
      )}
    </>
  );
}
