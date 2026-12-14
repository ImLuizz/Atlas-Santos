import React, { useEffect, useRef, useState } from "react";
import logo from "../../assets/atlas-santos.png";
import AtlasFilters from "./AtlasFilters";
import PhotoWorkspace, { Gallery } from "../photos/PhotoWorkspace";
import Percurso, { ExplorerMap } from "./Percurso";
import Descriptions from "../photos/Descriptions";
import Exports from "../exports/Exports";
import Admin from "../admin/Admin";
import { PhotoDetail, GroupDetail, TeamDirectory } from "../photos/Details";
import { useResource, queryTeam } from "./Screen";
import "./screens.css";
import { profileLabel } from "./TeamMembers";
import "./atlas.css";
import "./navigation.css";
import { atlasDay, atlasPaths, atlasView } from "./paths";
import Conclusion from "../admin/Conclusion";
import Dashboard from "./Dashboard";
import AtlasGuide, { markGuideSeen, readGuideSeen } from "./AtlasGuide";
import { atlasLabels, helpByView } from "./guide-content";

const icons = {
  map: (
    <>
      <path d="m3 6 5-3 8 3 5-3v15l-5 3-8-3-5 3Z" />
      <path d="M8 3v15M16 6v15" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="2" />
      <path d="m21 15-5-5L5 20" />
    </>
  ),
  upload: (
    <>
      <path d="M12 16V4M7 9l5-5 5 5" />
      <path d="M4 15v5h16v-5" />
    </>
  ),
  users: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
    </>
  ),
  book: (
    <path d="M12 5.5C9 3.5 5.5 3.5 2 4.5v14c3.5-1 7-1 10 1 3-2 6.5-2 10-1v-14c-3.5-1-7-1-10 1Zm0 0v14" />
  ),
  download: (
    <>
      <path d="M12 3v12m-5-5 5 5 5-5" />
      <path d="M4 19h16" />
    </>
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
  arrow: <path d="m9 18 6-6-6-6" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
};

function Icon({ name, size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icons[name]}
    </svg>
  );
}

export default function AtlasPage({ account, onLogout, leaving, onSessionExpired }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const guideEnabled = Boolean(account.team && account.role !== "administracao");
  const [guideMode, setGuideMode] = useState(() =>
    guideEnabled && !readGuideSeen(account.id) ? "intro" : null
  );
  const helpButton = useRef(null);
  const mainContent = useRef(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [day, setDay] = useState(() =>
    atlasDay(new URLSearchParams(window.location.search).get("dia"))
  );
  const [view, setView] = useState(() => atlasView(window.location.pathname) || "map");
  const mobileButton = useRef(null);
  const closeButton = useRef(null);
  const profileButton = useRef(null);
  const profileMenu = useRef(null);
  const captain = account.role === "capitao";
  const explorer = ["map", "gallery"].includes(view);
  const pageHelp = helpByView[view];

  const admin = account.role === "administracao";
  const management = ["review", "route", "descriptions"].includes(view);
  const gallery = useResource(
    explorer && account.team
      ? "/api/v1/photos" + queryTeam(account.team, day ? Number(day) - 4 : "")
      : null,
    onSessionExpired,
    true
  );
  const visible = gallery.data;
  const id = window.location.pathname.split("/").filter(Boolean).at(-1);
  function closeDrawer() {
    setMenuOpen(false);
    setProfileOpen(false);
    mobileButton.current?.focus();
  }

  useEffect(() => {
    function restore() {
      setView(atlasView(window.location.pathname) || "map");
      setMenuOpen(false);
      setProfileOpen(false);
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);

  useEffect(() => {
    if (menuOpen) closeButton.current?.focus();
    const media = window.matchMedia?.("(max-width: 760px)");
    function resize() {
      if (!media.matches) setMenuOpen(false);
    }
    media?.addEventListener("change", resize);
    return () => media?.removeEventListener("change", resize);
  }, [menuOpen]);

  useEffect(() => {
    function dismiss(event) {
      if (event.key === "Escape") {
        if (profileOpen) {
          setProfileOpen(false);
          profileButton.current?.focus();
        } else if (menuOpen) closeDrawer();
      }
      if (event.type === "pointerdown" && !profileMenu.current?.contains(event.target))
        setProfileOpen(false);
    }
    document.addEventListener("keydown", dismiss);
    document.addEventListener("pointerdown", dismiss);
    return () => {
      document.removeEventListener("keydown", dismiss);
      document.removeEventListener("pointerdown", dismiss);
    };
  }, [menuOpen, profileOpen]);

  function navigate(next) {
    if (window.location.pathname !== atlasPaths[next])
      window.history.pushState(null, "", atlasPaths[next]);
    setView(next);
    setMenuOpen(false);
    setProfileOpen(false);
  }

  function dismissGuide(openPanel = false) {
    markGuideSeen(account.id);
    setGuideMode(null);
    if (openPanel) navigate("dashboard");
    window.requestAnimationFrame(() => {
      (openPanel ? mainContent : helpButton).current?.focus();
    });
  }

  function link(next, label, icon, active = view === next) {
    return (
      <a
        href={atlasPaths[next]}
        className={[icon && "nav-item", active && "active"].filter(Boolean).join(" ")}
        aria-current={active ? "page" : undefined}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          navigate(next);
        }}
      >
        {icon && <Icon name={icon} />}
        <span>{label}</span>
      </a>
    );
  }
  return (
    <div className="team-atlas">
      <div className="mobile-top" inert={menuOpen ? "" : undefined}>
        <button
          ref={mobileButton}
          aria-label="Abrir menu"
          aria-controls="atlas-sidebar"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(true)}
        >
          <Icon name="menu" />
        </button>
        <img src={logo} alt="Atlas Santos" />
      </div>
      <aside id="atlas-sidebar" className={"sidebar" + (menuOpen ? " open" : "")}>
        <div className="brand">
          <a href="/" aria-label="Atlas Santos — início">
            <img src={logo} alt="Atlas Santos" />
          </a>
        </div>
        <button
          className="close-nav"
          ref={closeButton}
          aria-label="Fechar menu"
          onClick={closeDrawer}
        >
          <Icon name="close" />
        </button>
        <nav aria-label="Principal">
          {account.team &&
            link(
              "map",
              atlasLabels.team,
              "map",
              explorer || ["teams", "groupDetail", "photoDetail"].includes(view)
            )}
          {account.team && link("dashboard", atlasLabels.dashboard, "image")}
          {link("conclusion", "Conclusão da viagem", "book")}
          {captain && link("review", "Gestão do grupo", "users", management)}
          {admin && link("admin", "Administração", "users")}
        </nav>
        <div className="profile-menu" ref={profileMenu}>
          <button
            className="profile"
            ref={profileButton}
            aria-expanded={profileOpen}
            aria-controls="atlas-account"
            onClick={() => setProfileOpen(!profileOpen)}
          >
            <div className="avatar" aria-hidden="true">
              {account.name.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <strong>{account.name}</strong>
              <span>
                {profileLabel(account)} · {account.team?.name || "Coordenação"}
              </span>
            </div>
            <Icon name="arrow" size={16} />
          </button>
          {profileOpen && (
            <div className="profile-popover" id="atlas-account">
              <strong>Minha conta</strong>
              <button onClick={onLogout} disabled={leaving}>
                {leaving ? "Saindo…" : "Sair"}
              </button>
            </div>
          )}
        </div>
      </aside>
      {menuOpen && (
        <div className="nav-backdrop" onClick={closeDrawer} aria-hidden="true" />
      )}
      <main
        className="atlas-main atlas-guide-content"
        ref={mainContent}
        tabIndex={-1}
        inert={menuOpen ? "" : undefined}
      >
        <div className="atlas-guide-row">
          <div className="scope-bar">
            {view === "conclusion" ? (
              <>
                <span>Atlas Santos</span>
                <i>/</i>
                <strong>Estudo do meio</strong>
              </>
            ) : (
              <>
                <span>Equipe</span>
                <strong>{account.team?.name || "Coordenação"}</strong>
                <i>/</i>
                <span>Atlas</span>
                <strong>{account.team?.atlas_name || "Atlas Santos"}</strong>
              </>
            )}
          </div>
          {guideEnabled && pageHelp && (
            <button
              type="button"
              ref={helpButton}
              className="atlas-help"
              onClick={() => setGuideMode("help")}
            >
              <span aria-hidden="true">ⓘ</span> Como usar
            </button>
          )}
        </div>
        {explorer && (
          <>
            <header className="atlas-heading">
              <div>
                <p className="atlas-eyebrow">Atlas da equipe</p>
                <h1>{account.team?.atlas_name || "Atlas Santos"}</h1>
                <p>Percursos do estudo do meio em Santos.</p>
              </div>
              <a className="atlas-export" href="/painel/compartilhar">
                <Icon name="download" />
                Compartilhar Atlas
              </a>
            </header>
            <div className="atlas-stats">
              <span>
                <strong>1</strong> equipe
              </span>
              <span>
                <strong>{visible?.length ?? "—"}</strong> registros no filtro
              </span>
              <span>
                <strong>{account.team?.name || "Coordenação"}</strong> equipe responsável
              </span>
            </div>
            <div className="atlas-toolbar">
              <nav className="tabs" aria-label="Visualizações do atlas">
                {link("map", atlasLabels.map)}
                {link("gallery", atlasLabels.gallery)}
                {link("teams", "Equipes")}
              </nav>
              {view !== "teams" && <AtlasFilters day={day} onDayChange={setDay} />}
            </div>
          </>
        )}
        {view === "map" && (
          <ExplorerMap
            team={account.team}
            day={day}
            onSessionExpired={onSessionExpired}
            photos={visible || []}
            resource={gallery}
          />
        )}
        {view === "teams" && (
          <TeamDirectory account={account} onSessionExpired={onSessionExpired} />
        )}
        {view === "groupDetail" && (
          <GroupDetail account={account} id={id} onSessionExpired={onSessionExpired} />
        )}
        {view === "photoDetail" && (
          <PhotoDetail account={account} id={id} onSessionExpired={onSessionExpired} />
        )}
        {view === "admin" && admin && <Admin onSessionExpired={onSessionExpired} />}
        {view === "exports" && (
          <Exports team={account.team} onSessionExpired={onSessionExpired} />
        )}
        {view === "conclusion" && (
          <Conclusion
            review={admin || account.participant_kind === "servidor"}
            onSessionExpired={onSessionExpired}
          />
        )}
        {view === "dashboard" && (
          <Dashboard
            account={account}
            onSessionExpired={onSessionExpired}
            conclusionLink={link("conclusion", "Ler a conclusão da viagem")}
            photosLink={link("mine", atlasLabels.managePhotos)}
            reviewLink={captain && link("review", "Abrir fila")}
          />
        )}
        {management && captain && (
          <nav className="area-tabs" aria-label="Gestão do grupo">
            <div>
              {link("review", "Curadoria")}
              {link("route", "Percurso")}
              {link("descriptions", "Descrições por IA")}
            </div>
            <a className="area-export" href="/painel/compartilhar">
              Compartilhar Atlas
            </a>
          </nav>
        )}
        {view === "route" && captain && (
          <Percurso team={account.team} onSessionExpired={onSessionExpired} />
        )}
        {view === "descriptions" && captain && (
          <Descriptions team={account.team} onSessionExpired={onSessionExpired} />
        )}
        {view === "gallery" && <Gallery resource={gallery} photos={visible || []} />}
        {(view === "mine" || (view === "review" && captain)) && (
          <PhotoWorkspace
            key={view}
            view={view}
            account={account}
            onSessionExpired={onSessionExpired}
          />
        )}
      </main>
      {guideEnabled && guideMode && (
        <AtlasGuide
          pageHelp={guideMode === "help" ? pageHelp : undefined}
          onDismiss={() => dismissGuide()}
          onOpenPanel={() => dismissGuide(true)}
        />
      )}
    </div>
  );
}
