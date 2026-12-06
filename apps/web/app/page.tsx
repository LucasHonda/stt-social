"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  rows,
  setCsrf,
  upload,
  when,
  label,
  money,
  publicationView,
  mediaWorkflow,
  livePhotoChoices,
  replaceLivePhotoSelection,
  type Row,
} from "../lib/client";
import {
  eligibleMedia,
  normalizeTimeline,
  moveClip,
  removeClip,
  appendClip,
  trimClip,
  timelineDuration,
  timelineMediaIds,
  contentPatch,
  type EditorMedia,
  type EditorTimeline,
} from "../lib/editor";
type Act = (job: () => Promise<unknown>, success?: string) => Promise<void>;
type Shared = {
  project: string;
  projects: Row[];
  act: Act;
  refresh: number;
  openRun: (id: string) => void;
};
const nav = [
  ["home", "Visão geral", "home"],
  ["library", "Biblioteca", "grid"],
  ["studio", "Criar conteúdo", "plus"],
  ["workspace", "Workspace", "film"],
  ["agent", "Agente editorial", "spark"],
  ["calendar", "Calendário", "calendar"],
  ["activity", "Atividade", "activity"],
  ["projects", "Projetos", "folder"],
  ["settings", "Configurações", "settings"],
];
function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, React.ReactNode> = {
    back: <path d="m15 5-7 7 7 7" />,
    home: (
      <>
        <path d="m3 10 9-7 9 7v10H3Z" />
        <path d="M9 20v-7h6v7" />
      </>
    ),
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </>
    ),
    plus: <path d="M12 4v16M4 12h16" />,
    film: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4" />
      </>
    ),
    spark: (
      <>
        <path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z" />
      </>
    ),
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M3 10h18M7 2v6M17 2v6M7 14h3M14 14h3" />
      </>
    ),
    activity: <path d="M2 12h5l3-8 4 16 3-8h5" />,
    folder: <path d="M3 6h7l2 3h9v11H3Z" />,
    settings: (
      <>
        <path d="m9 3-1 3-3 1-2 4 2 3v4l4 3 3-1 3 1 4-3v-4l2-3-2-4-3-1-1-3Z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    search: (
      <>
        <circle cx="10" cy="10" r="6" />
        <path d="m15 15 6 6" />
      </>
    ),
    close: <path d="m5 5 14 14M19 5 5 19" />,
    arrow: <path d="m9 5 7 7-7 7" />,
    check: <path d="m4 12 5 5L20 6" />,
    upload: (
      <>
        <path d="M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6" />
      </>
    ),
    star: <path d="m12 3 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z" />,
    play: <path d="m8 4 12 8-12 8Z" />,
    logout: (
      <>
        <path d="M9 4H3v16h6M13 7l5 5-5 5M8 12h13" />
      </>
    ),
    menu: <path d="M3 5h18M3 12h18M3 19h18" />,
    refresh: (
      <>
        <path d="M20 9a8 8 0 1 0 0 7M20 3v6h-6" />
      </>
    ),
    image: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <circle cx="8" cy="8" r="1" />
        <path d="m3 18 6-6 4 4 3-4 5 6" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] || paths.film}
    </svg>
  );
}
function Empty({
  title,
  children,
  icon = "grid",
}: {
  title: string;
  children?: React.ReactNode;
  icon?: string;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon name={icon} size={32} />
      </span>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}
function Status({ value }: { value: unknown }) {
  return (
    <span className={"status " + String(value || "").toLowerCase()}>
      {label(value)}
    </span>
  );
}
function Field({
  label: caption,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="field">
      <span>{caption}</span>
      {children}
    </label>
  );
}
function JsonView({ value }: { value: unknown }) {
  return <pre className="json">{JSON.stringify(value, null, 2)}</pre>;
}
function useData(path: string, refresh = 0, pollMs = 0) {
  const [data, setData] = useState<any>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError("");
    let running = false;
    const load = async () => {
      if (running) return;
      running = true;
      try { const value = await api(path); if (live) { setData(value); setError(""); } }
      catch (e) { if (live) setError(e instanceof Error ? e.message : "Falha ao atualizar"); }
      finally { running = false; if (live) setLoading(false); }
    };
    void load();
    const timer = pollMs ? setInterval(() => void load(), pollMs) : null;
    return () => {
      live = false;
      if (timer) clearInterval(timer);
    };
  }, [path, refresh, pollMs]);
  return { data, error, loading };
}
function Problem({ error }: { error: string }) {
  return error ? (
    <div role="alert" className="problem">
      {error}
    </div>
  ) : null;
}
function Heading({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      <div className="actions">{children}</div>
    </header>
  );
}
function MediaImage({ media, onClick }: { media: Row; onClick?: () => void }) {
  const [imageFailed,setImageFailed]=useState(false);
  useEffect(()=>setImageFailed(false),[media.id,media.thumbnail_remote,media.updated_at]);
  const visual = !imageFailed && Boolean(
    media.thumbnail_remote ||
    media.preview_remote ||
    media.assets?.thumbnail ||
    media.assets?.thumbnailBase64,
  );
  return (
    <button
      className="media-image"
      onClick={onClick}
      aria-label={"Abrir " + media.name}
    >
      {visual ? (
        <img
          src={"/api/editorial/media/" + media.id + "/thumbnail"}
          alt={media.name}
          loading="lazy"
          onError={(e) => {
            setImageFailed(true);
          }}
        />
      ) : (
        <div className="unprocessed">
          <Icon
            name={
              String(media.type).toLowerCase().includes("video")
                ? "film"
                : "image"
            }
            size={32}
          />
          <span>{imageFailed ? "Falha ao carregar preview" : mediaWorkflow(media).preview}</span>
        </div>
      )}
      {String(media.type).toLowerCase().includes("video") && (
        <span className="play-badge">
          <Icon name="play" size={16} />
        </span>
      )}
      <Status value={media.status} />
    </button>
  );
}
export default function StudioApp() {
  const [authenticated, setAuthenticated] = useState(false),
    [checking, setChecking] = useState(true),
    [password, setPassword] = useState(""),
    [view, setView] = useState("home"),
    [project, setProject] = useState(""),
    [projects, setProjects] = useState<Row[]>([]),
    [refresh, setRefresh] = useState(0),
    [busy, setBusy] = useState(false),
    [toast, setToast] = useState(""),
    [fault, setFault] = useState(""),
    [runId, setRunId] = useState(""),
    [mobile, setMobile] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestLock = useRef(false);
  useEffect(() => {
    let previous: HTMLElement | null = null;
    const sync = () => {
      const modal = document.querySelector<HTMLElement>('[role="dialog"]');
      if (modal && !previous) {
        previous = document.activeElement as HTMLElement;
        modal
          .querySelector<HTMLElement>("button,input,textarea,select")
          ?.focus();
      } else if (!modal && previous) {
        previous.focus();
        previous = null;
      }
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true });
    const trap = (e: KeyboardEvent) => {
      const modal = document.querySelector<HTMLElement>('[role="dialog"]');
      if (!modal) return;
      if (e.key === "Escape") {
        modal
          .querySelector<HTMLButtonElement>('button[aria-label^="Fechar"]')
          ?.click();
        return;
      }
      if (e.key !== "Tab") return;
      const items = Array.from(
        modal.querySelectorAll<HTMLElement>(
          'button:not(:disabled),input:not(:disabled):not([type="hidden"]),textarea:not(:disabled),select:not(:disabled),a[href],summary',
        ),
      ).filter((el) => el.getClientRects().length > 0);
      if (!items.length) return;
      const first = items[0],
        last = items.at(-1)!;
      if (
        e.shiftKey &&
        (document.activeElement === first ||
          !modal.contains(document.activeElement))
      ) {
        e.preventDefault();
        last.focus();
      } else if (
        !e.shiftKey &&
        (document.activeElement === last ||
          !modal.contains(document.activeElement))
      ) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", trap);
    return () => {
      observer.disconnect();
      document.removeEventListener("keydown", trap);
    };
  }, []);
  useEffect(() => {
    api("auth/session")
      .then((s) => {
        setCsrf(s.csrf);
        setAuthenticated(true);
      })
      .catch(() => {})
      .finally(() => setChecking(false));
    const expired = () => setAuthenticated(false);
    window.addEventListener("session-expired", expired);
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    const v = new URLSearchParams(location.search).get("view");
    if (nav.some((n) => n[0] === v)) setView(v!);
    return () => window.removeEventListener("session-expired", expired);
  }, []);
  useEffect(() => {
    if (authenticated)
      api("editorial/projects")
        .then((v) => {
          const p = rows(v);
          setProjects(p);
          setProject((current) =>
            p.some((x) => x.id === current && x.status !== "ARCHIVED")
              ? current
              : p.find((x) => x.status !== "ARCHIVED")?.id || "",
          );
        })
        .catch((e) => setFault(e.message));
  }, [authenticated, refresh]);
  const act: Act = useCallback(async (job, success = "Alteração salva") => {
    if (requestLock.current) return;
    requestLock.current = true;
    setBusy(true);
    setFault("");
    try {
      await job();
      setRefresh((v) => v + 1);
      setToast(success);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setToast(""), 5000);
    } catch (e) {
      setFault(e instanceof Error ? e.message : "Não foi possível concluir");
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  }, []);
  const go = (v: string) => {
    setView(v);
    setMobile(false);
    history.replaceState(null, "", "/?view=" + v);
    setFault("");
  };
  const openRun = (id: string) => {
    setRunId(id);
    go("workspace");
  };
  const shared = { project, projects, act, refresh, openRun };
  if (checking)
    return (
      <main className="login">
        <div className="loading-line" />
        <p>Conectando ao seu estúdio…</p>
      </main>
    );
  if (!authenticated)
    return (
      <main className="login">
        <div className="login-art" aria-hidden="true">
          <div className="aperture">
            <span />
            <span />
            <span />
          </div>
          <p>Acervo. Curadoria. Histórias.</p>
        </div>
        <form
          className="login-form"
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              const s = await api("auth/login", "POST", { password });
              setCsrf(s.csrf);
              setAuthenticated(true);
              setPassword("");
            }, "Bem-vindo ao estúdio");
          }}
        >
          <img src="/icon.svg" alt="" width="48" height="48" />
          <h1>
            Seu próximo
            <br />
            capítulo começa aqui.
          </h1>
          <p>
            Entre no STT Social para cuidar do seu acervo e das histórias que
            você quer contar.
          </p>
          <Field label="Senha do estúdio">
            <input
              autoFocus
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <Problem error={fault} />
          <button className="primary" disabled={busy}>
            {busy ? "Entrando…" : "Entrar no estúdio"}
            <Icon name="arrow" />
          </button>
          <small>Acesso pessoal protegido</small>
        </form>
      </main>
    );
  return (
    <div className="app">
      <aside className={"sidebar " + (mobile ? "mobile-open" : "")}>
        <a
          className="brand"
          href="/"
          onClick={(e) => {
            e.preventDefault();
            go("home");
          }}
        >
          <img src="/icon.svg" alt="" width="34" height="34" />
          <span>
            STT <strong>Social</strong>
          </span>
        </a>
        <div className="project-picker">
          <label htmlFor="project">Projeto ativo</label>
          <select
            id="project"
            value={project}
            onChange={(e) => {
              setProject(e.target.value);
              setRunId("");
            }}
          >
            <option value="" disabled>
              Selecione um projeto
            </option>
            {projects.map((p) => (
              <option
                key={p.id}
                value={p.id}
                disabled={p.status === "ARCHIVED"}
              >
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <nav aria-label="Principal">
          {nav.map(([id, name, icon]) => (
            <button
              key={id}
              className={view === id ? "active" : ""}
              onClick={() => go(id)}
              aria-current={view === id ? "page" : undefined}
            >
              <Icon name={icon} />
              <span>{name}</span>
              {id === "studio" && <span className="nav-key">+</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <p>Seu acervo, no seu tempo.</p>
          <button
            onClick={() =>
              void act(async () => {
                await api("auth/logout", "POST", {});
                setAuthenticated(false);
                setCsrf("");
              }, "Sessão encerrada")
            }
          >
            <Icon name="logout" />
            Sair do estúdio
          </button>
        </div>
      </aside>
      {mobile && (
        <button
          className="nav-shade"
          onClick={() => setMobile(false)}
          aria-label="Fechar navegação"
        />
      )}
      <div className="main-area">
        <div className="topbar">
          <button
            className="icon-button mobile-menu"
            onClick={() => setMobile((v) => !v)}
            aria-label="Abrir navegação"
          >
            <Icon name="menu" />
          </button>
          <span className="breadcrumb">
            Estúdio pessoal <Icon name="arrow" size={14} />{" "}
            {nav.find((n) => n[0] === view)?.[1]}
          </span>
          <div className="topbar-right">
            <span className="private-label">Espaço privado</span>
            <button
              className="icon-button"
              onClick={() => setRefresh((v) => v + 1)}
              aria-label="Atualizar dados"
            >
              <Icon name="refresh" size={17} />
            </button>
            <span className="avatar">STT</span>
          </div>
        </div>
        <main className="content" aria-busy={busy}>
          <Problem error={fault} />
          {busy && (
            <div className="working" role="status">
              Salvando no estúdio…
            </div>
          )}
          {view === "home" && <Home {...shared} navigate={go} />}{" "}
          {view === "library" && <Library {...shared} />}{" "}
          {view === "studio" && <Create {...shared} />}{" "}
          {view === "workspace" && (
            <Workspace {...shared} runId={runId} setRunId={setRunId} />
          )}{" "}
          {view === "agent" && <Agent {...shared} />}{" "}
          {view === "calendar" && <Calendar {...shared} />}{" "}
          {view === "activity" && <Activity {...shared} />}{" "}
          {view === "projects" && <Projects {...shared} />}{" "}
          {view === "settings" && <Settings {...shared} />}
        </main>
        <footer className="app-footer">
          STT Social <span>Crie com intenção.</span>
        </footer>
      </div>
      {toast && (
        <div className="toast" role="status">
          <Icon name="check" />
          {toast}
        </div>
      )}
    </div>
  );
}
function Home(p: Shared & { navigate: (v: string) => void }) {
  const { data, error, loading } = useData(
    "editorial/overview" +
      (p.project ? "?projectId=" + encodeURIComponent(p.project) : ""),
    p.refresh,
  );
  const recent = rows(data?.recentMedia),
    runs = rows(data?.runs),
    approvals = rows(data?.approvals),
    calendar = rows(data?.calendar),
    events = rows(data?.activity);
  return (
    <>
      <Heading
        title="Histórias em movimento."
        description={
          p.projects.find((x) => x.id === p.project)?.name ||
          "Seu estúdio editorial pessoal"
        }
      >
        <button className="primary" onClick={() => p.navigate("studio")}>
          <Icon name="plus" />
          Criar conteúdo
        </button>
      </Heading>
      <Problem error={error} />
      <section className="overview-strip">
        <div>
          <span>Acervo</span>
          <strong>
            {loading || !data ? "—" : (data?.counts?.media ?? recent.length)}
          </strong>
          <small>mídias catalogadas</small>
        </div>
        <div>
          <span>Em criação</span>
          <strong>
            {loading || !data ? "—" : (data?.counts?.runs ?? runs.length)}
          </strong>
          <small>execuções no estúdio</small>
        </div>
        <div>
          <span>Para revisar</span>
          <strong>{loading || !data ? "—" : approvals.length}</strong>
          <small>aguardando seu olhar</small>
        </div>
        <div>
          <span>Estimativa de API</span>
          <strong>
            {loading || !data?.costs
              ? "—"
              : money(data?.costs?.totalUsd ?? data?.costs?.total_usd)}
          </strong>
          <small>valor estimado, sem fatura</small>
        </div>
      </section>
      <section className="section">
        <div className="section-title">
          <h2>Últimas entradas</h2>
          <button className="text-button" onClick={() => p.navigate("library")}>
            Abrir biblioteca <Icon name="arrow" size={16} />
          </button>
        </div>
        {recent.length ? (
          <div className="media-grid home-media">
            {recent.slice(0, 6).map((m) => (
              <article className="media-card" key={m.id}>
                <MediaImage media={m} onClick={() => p.navigate("library")} />
                <div className="media-caption">
                  <h3>{m.name}</h3>
                  <small>{when(m.created_at)}</small>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <Empty
            title={
              loading ? "Carregando acervo…" : "O começo de uma boa história"
            }
          >
            Importe fotos e vídeos na biblioteca. Seus arquivos aparecerão aqui.
          </Empty>
        )}
      </section>
      <div className="two-columns">
        <section className="section">
          <div className="section-title">
            <h2>Na mesa de edição</h2>
            <span>{runs.length}</span>
          </div>
          {runs.length ? (
            runs.slice(0, 5).map((r) => (
              <button
                key={r.id}
                className="run-row"
                onClick={() => p.openRun(r.id)}
              >
                <span className="run-icon">
                  <Icon name={r.type === "PHOTO" ? "image" : "film"} />
                </span>
                <span>
                  <strong>{r.goal}</strong>
                  <small>
                    {r.type} / {when(r.created_at)}
                  </small>
                </span>
                <Status value={r.status} />
                <Icon name="arrow" size={16} />
              </button>
            ))
          ) : (
            <Empty title="A mesa está livre" icon="film">
              Crie um Reel, carrossel ou publicação para começar.
            </Empty>
          )}
        </section>
        <section className="section">
          <div className="section-title">
            <h2>Próximas publicações</h2>
            <button
              className="text-button"
              onClick={() => p.navigate("calendar")}
            >
              Calendário
            </button>
          </div>
          {calendar.length ? (
            calendar.slice(0, 4).map((c) => (
              <div className="event-row" key={c.id}>
                <Icon name="calendar" />
                <div>
                  <strong>
                    {c.plan?.caption ||
                      c.goal ||
                      c.type ||
                      "Conteúdo editorial"}
                  </strong>
                  <small>
                    {when(c.scheduled_at || c.plan?.schedule?.scheduledAt)}{" "}
                    <Status value={c.status} />
                  </small>
                </div>
              </div>
            ))
          ) : (
            <Empty title="Seu calendário está aberto" icon="calendar">
              Os conteúdos agendados aparecem aqui após revisão.
            </Empty>
          )}
        </section>
      </div>
      <div className="two-columns">
        <section className="section">
          <div className="section-title">
            <h2>Atividade recente</h2>
          </div>
          {events.length ? (
            events.slice(0, 4).map((e, i) => (
              <div className="event-row" key={e.id || i}>
                <Icon name="activity" />
                <div>
                  <strong>{label(e.event || e.kind)}</strong>
                  <small>{when(e.created_at)}</small>
                </div>
              </div>
            ))
          ) : (
            <p className="muted">Nenhuma atividade registrada ainda.</p>
          )}
        </section>
        <section className="section">
          <div className="section-title">
            <h2>Estúdio conectado</h2>
          </div>
          <div className="health-summary">
            <Status value={data?.health?.status || "Não verificado"} />
            <p>
              {data?.health?.publication?.operational
                ? "Motor de publicação operacional"
                : "Consulte as configurações para revisar conexões e permissões."}
            </p>
            <button
              className="text-button"
              onClick={() => p.navigate("settings")}
            >
              Ver conexões <Icon name="arrow" size={15} />
            </button>
          </div>
          {rows(data?.notifications)
            .filter((n) => !n.read_at)
            .slice(0, 3)
            .map((n) => (
              <div className="notice" key={n.id}>
                <strong>{label(n.kind)}</strong>
                <p>
                  {n.data?.message ||
                    n.data?.title ||
                    "Abra as configurações para revisar este aviso."}
                </p>
                <button
                  onClick={() =>
                    void p.act(
                      () =>
                        api(
                          "editorial/notifications/" + n.id + "/read",
                          "POST",
                          {},
                        ),
                      "Aviso lido",
                    )
                  }
                >
                  Marcar como lido
                </button>
              </div>
            ))}
        </section>
      </div>
    </>
  );
}
function CatalogProgress({project,refresh}:{project:string;refresh:number}) {
 const {data,error}=useData("editorial/catalog/progress?"+new URLSearchParams(project?{projectId:project}:{}),refresh,10000);
 if(!data)return <p className="catalog-progress" role="status">{error ? "Não foi possível atualizar o progresso do catálogo." : "Carregando progresso do catálogo…"}</p>;
 return <section className="catalog-progress" aria-label="Progresso do catálogo"><div><strong>{data.previewReady} de {data.total} previews prontos</strong><span>{data.queued} na fila · {data.processing} em processamento{data.failed ? ` · ${data.failed} com erro` : ''}</span></div><progress aria-label="Previews técnicos prontos" value={data.previewReady} max={Math.max(1,data.total)} /><p>{data.aiComplete} arquivos com análise de IA concluída. Preview técnico e análise de IA são etapas separadas. Atualização automática a cada 10 segundos.</p></section>;
}
function Library(p: Shared) {
  const [readyOnly,setReadyOnly]=useState(false);
  const [variants, setVariants] = useState<Record<string, Row>>({});
  const [search, setSearch] = useState(""),
    [type, setType] = useState(""),
    [status, setStatus] = useState(""),
    [favorite, setFavorite] = useState(false),
    [unused, setUnused] = useState(false),
    [sort, setSort] = useState("recent"),
    [selected, setSelected] = useState<string[]>([]),
    [preview, setPreview] = useState<Row | null>(null),
    [offset, setOffset] = useState(0);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setSelected([]);
    setVariants({});
    setPreview(null);
    setOffset(0);
  }, [p.project]);
  const query = new URLSearchParams({
    readyOnly:String(readyOnly),
    groupLivePhotos: "true",
    limit: "48",
    offset: String(offset),
    ...(p.project ? { projectId: p.project } : {}),
    ...(search ? { search } : {}),
    ...(type ? { type } : {}),
    ...(status ? { status } : {}),
    ...(favorite ? { favorite: "true" } : {}),
    ...(unused ? { unused: "true" } : {}),
  });
  const { data, error, loading } = useData(
    "editorial/media?" + query,
    p.refresh,
    10000,
  );
  let media = rows(data);
  if (sort === "name")
    media = [...media].sort((a, b) => a.name.localeCompare(b.name));
  if (sort === "oldest") media = [...media].reverse();
  const pick = (id: string) =>
    setSelected((s) =>
      s.includes(id) ? s.filter((x) => x !== id) : [...s, id],
    );
  return (
    <>
      <Heading
        title="Seu acervo."
        description="Cada arquivo guarda uma possibilidade."
      >
        <button
          disabled={!p.project}
          onClick={() =>
            void p.act(
              () => api("editorial/scan", "POST", { projectId: p.project }),
              "Varredura solicitada",
            )
          }
        >
          <Icon name="refresh" />
          Sincronizar MEGA
        </button>
        <button
          className="primary"
          disabled={!p.project}
          onClick={() => file.current?.click()}
        >
          <Icon name="upload" />
          Importar mídia
        </button>
        <input
          type="file"
          multiple
          accept="image/*,video/*"
          hidden
          ref={file}
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            void p.act(async () => {
              for (const f of files) await upload(f, p.project);
            }, "Arquivos recebidos. Transferência MEGA na fila.");
            e.target.value = "";
          }}
        />
      </Heading>
      <div className="toolbar library-toolbar">
        <label className="search">
          <Icon name="search" size={18} />
          <input
            type="search"
            placeholder="Buscar no acervo"
            aria-label="Buscar no acervo"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setOffset(0);
            }}
          />
        </label>
        <select
          aria-label="Tipo de mídia"
          value={type}
          onChange={(e) => {
            setType(e.target.value);
            setOffset(0);
          }}
        >
          <option value="">Todos os tipos</option>
          <option value="IMAGE">Fotos</option>
          <option value="VIDEO">Vídeos</option>
        </select>
        <select
          aria-label="Status da mídia"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setOffset(0);
          }}
        >
          <option value="">Todos os estados</option>
          {[
            "DISCOVERED",
            "IMPORTING",
            "INSPECTING",
            "ANALYZING",
            "READY",
            "REQUIRES_REVIEW",
            "QUARANTINED",
            "FAILED",
          ].map((state) => (
            <option key={state} value={state}>
              {label(state)}
            </option>
          ))}
        </select>
        <button
          className={favorite ? "selected" : ""}
          aria-pressed={favorite}
          onClick={() => setFavorite((v) => !v)}
        >
          <Icon name="star" size={17} />
          Favoritos
        </button>
        <button
          className={unused ? "selected" : ""}
          aria-pressed={unused}
          onClick={() => setUnused((v) => !v)}
        >
          Não utilizadas
        </button>
        <select
          aria-label="Ordenar mídias"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="recent">Mais recentes</option>
          <option value="oldest">Mais antigas</option>
          <option value="name">Nome</option>
        </select>
      </div>
      <CatalogProgress project={p.project} refresh={p.refresh} />
      <button className="preview-filter" aria-pressed={readyOnly} onClick={()=>{setReadyOnly(v=>!v);setOffset(0);setStatus("");}}>{readyOnly ? "Mostrar toda a fila" : "Mostrar previews prontos"}</button>
      <Problem error={error} />
      <div className="library-meta">
        <span>
          {data?.total ?? media.length} itens {loading && " / Atualizando…"}
        </span>
        <span>
          {selected.length
            ? selected.length + " selecionados"
            : "Selecione para organizar ou criar"}
        </span>
      </div>
      {selected.length > 0 && (
        <div className="selection-bar">
          <strong>{selected.length} selecionados</strong>
          <button
            onClick={() =>
              void p.act(async () => {
                for (const id of selected)
                  await api("editorial/media/" + id, "PATCH", {
                    favorite: true,
                  });
              }, "Favoritos atualizados")
            }
          >
            Favoritar
          </button>
          <button
            onClick={() => {
              const tags = prompt("Tags separadas por vírgula");
              if (tags !== null)
                void p.act(async () => {
                  for (const id of selected)
                    await api("editorial/media/" + id, "PATCH", {
                      tags: tags
                        .split(",")
                        .map((t: string) => t.trim())
                        .filter(Boolean),
                    });
                }, "Tags atualizadas");
            }}
          >
            Editar tags
          </button>
          <button
            onClick={() =>
              void p.act(async () => {
                for (const id of selected)
                  await api("editorial/media/" + id + "/analyze", "POST", {});
              }, "Análise solicitada")
            }
          >
            Analisar
          </button>
          <button className="text-button" onClick={() => setSelected([])}>
            Limpar seleção
          </button>
        </div>
      )}
      {media.length ? (
        <div className="media-grid">
          {media.map((base) => { const m = variants[base.id] || base; const choices = livePhotoChoices(base); return (
            <article
              className={
                "media-card " + (selected.includes(m.id) ? "is-selected" : "")
              }
              key={base.id}
            >
              <div className="media-frame">
                <MediaImage media={m} onClick={() => setPreview(m)} />
                <input
                  className="media-checkbox"
                  type="checkbox"
                  aria-label={"Selecionar " + m.name}
                  checked={selected.includes(m.id)}
                  onChange={() => pick(m.id)}
                />
                <button
                  className={
                    "favorite-button " + (m.favorite ? "favorited" : "")
                  }
                  aria-label={
                    (m.favorite ? "Remover favorito " : "Favoritar ") + m.name
                  }
                  onClick={() =>
                    void p.act(
                      () =>
                        api("editorial/media/" + m.id, "PATCH", {
                          favorite: !m.favorite,
                        }),
                      "Favorito atualizado",
                    )
                  }
                >
                  <Icon name="star" size={17} />
                </button>
              </div>
              <div className="media-caption">
                <h3 title={m.name}>{m.name}</h3>
                <small>
                  {m.metadata?.duration
                    ? Number(m.metadata.duration).toFixed(1) + " s"
                    : m.type}{" "}
                  / {when(m.created_at)}
                </small>
                {m.metadata?.livePhoto?.contentIdentifier && <small>{m.type === "VIDEO" ? "Live Photo · movimento" : "Live Photo · foto"}{m.live_photo_companions?.length ? " · par identificado" : " · par ainda não catalogado"}</small>}
                {choices.length === 2 && <div className="actions" aria-label={"Live Photo " + base.name}>
                  {choices.map(choice => <button key={choice.id} aria-pressed={m.id === choice.id} onClick={() => void p.act(async () => {
                    const next = choice.id === base.id ? base : await api("editorial/media/" + choice.id);
                    if (next.id !== choice.id || next.project_id !== base.project_id) throw Error("Par de Live Photo indisponível");
                    setVariants(current => ({...current,[base.id]:next}));
                    setSelected(ids => replaceLivePhotoSelection(ids,m.id,next.id));
                  }, choice.type === "VIDEO" ? "Movimento da Live Photo selecionado" : "Foto da Live Photo selecionada")}>
                    {choice.type === "VIDEO" ? "Usar movimento" : "Usar foto"}
                  </button>)}
                </div>}
                <div className="media-workflow"><span>{mediaWorkflow(m).preview}</span><span>{mediaWorkflow(m).ai}</span></div>
                {m.tags?.length > 0 && (
                  <div className="tags">
                    {m.tags.slice(0, 3).map((t: string) => (
                      <span key={t}>{t}</span>
                    ))}
                  </div>
                )}
              </div>
            </article>
          ); })}
        </div>
      ) : (
        <Empty
          title={
            loading ? "Carregando mídias…" : "Ainda não há mídias nesta seleção"
          }
        >
          Importe arquivos ou sincronize as pastas do projeto no MEGA.
        </Empty>
      )}
      <div className="pagination">
        <button
          disabled={offset === 0}
          onClick={() => setOffset((v) => Math.max(0, v - 48))}
        >
          Anterior
        </button>
        <span>Página {Math.floor(offset / 48) + 1}</span>
        <button
          disabled={media.length < 48}
          onClick={() => setOffset((v) => v + 48)}
        >
          Próxima
        </button>
      </div>
      {preview && (
        <MediaPreview
          media={preview}
          close={() => setPreview(null)}
          act={p.act}
          refresh={p.refresh}
        />
      )}
    </>
  );
}
function MediaPreview({
  media,
  close,
  act,
  refresh,
}: {
  media: Row;
  close: () => void;
  act: Act;
  refresh: number;
}) {
  const { data, error } = useData("editorial/media/" + media.id, refresh, 10000),
    { data: similar } = useData(
      "editorial/media/" + media.id + "/similar",
      refresh,
    );
  const m = data || media;
  const [name, setName] = useState(media.name),
    [tags, setTags] = useState((media.tags || []).join(", "));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);
  const video = String(m.type).toLowerCase().includes("video");
  return (
    <div className="modal-backdrop">
      <section
        className="preview-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="preview-title"
      >
        <header>
          <h2 id="preview-title">{m.name}</h2>
          <button
            className="icon-button"
            onClick={close}
            aria-label="Fechar preview"
            autoFocus
          >
            <Icon name="close" />
          </button>
        </header>
        <div className="preview-layout">
          <div className="preview-canvas">
            {m.preview_remote || m.thumbnail_remote ? (
              video ? (
                <video
                  controls
                  playsInline
                  preload="metadata"
                  poster={
                    m.thumbnail_remote
                      ? "/api/editorial/media/" + m.id + "/thumbnail"
                      : undefined
                  }
                  src={"/api/editorial/media/" + m.id + "/preview"}
                />
              ) : (
                <img
                  src={"/api/editorial/media/" + m.id + "/preview"}
                  alt={m.name}
                />
              )
            ) : (
              <Empty
                title="Preview ainda não disponível"
                icon={video ? "film" : "image"}
              >
                {mediaWorkflow(m).preview}. O preview é gerado no NAS e não depende da análise por IA.
              </Empty>
            )}
          </div>
          <aside className="inspector">
            <Status value={m.status} />
            <p>{mediaWorkflow(m).preview} · {mediaWorkflow(m).ai}</p>
            <Problem error={error} />
            <Field label="Nome">
              <input value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Tags">
              <input value={tags} onChange={(e) => setTags(e.target.value)} />
            </Field>
            <button
              onClick={() =>
                void act(
                  () =>
                    api("editorial/media/" + m.id, "PATCH", {
                      name,
                      tags: tags
                        .split(",")
                        .map((t: string) => t.trim())
                        .filter(Boolean),
                    }),
                  "Mídia atualizada",
                )
              }
            >
              Salvar informações
            </button>
            <button
              onClick={() =>
                void act(
                  () =>
                    api("editorial/media/" + m.id + "/analyze", "POST", {
                      force: true,
                    }),
                  "Reanálise solicitada",
                )
              }
            >
              Solicitar reanálise
            </button>
            <details open>
              <summary>Análise editorial</summary>
              {m.analysis ? (
                <JsonView value={m.analysis} />
              ) : (
                <p className="muted">Análise ainda não realizada.</p>
              )}
            </details>
            <details>
              <summary>Metadados e segmentos</summary>
              <JsonView value={m.metadata} />
            </details>
            <details>
              <summary>Utilização e duplicatas</summary>
              <JsonView
                value={{
                  usage: m.usage || [],
                  similar: rows(similar).map((s) => ({
                    id: s.id,
                    name: s.name,
                    similarity: s.similarity,
                  })),
                }}
              />
            </details>
            {m.error && (
              <Problem error={m.error.message || "Falha no processamento"} />
            )}
          </aside>
        </div>
      </section>
    </div>
  );
}
function Create(p: Shared) {
  const [sourceSearch, setSourceSearch] = useState("");
  const [sourceOffset, setSourceOffset] = useState(0);
  const [readyOnly, setReadyOnly] = useState(true);
  const [type, setType] = useState("REEL"),
    [goal, setGoal] = useState(""),
    [instructions, setInstructions] = useState(""),
    [duration, setDuration] = useState(30),
    [preset, setPreset] = useState("travel_cinematic"),
    [automatic, setAutomatic] = useState(false),
    [selected, setSelected] = useState<string[]>([]);
  useEffect(() => setSelected([]), [p.project, type]);
  useEffect(() => setSourceOffset(0), [p.project,type,sourceSearch,readyOnly]);
  const { data, error } = useData(
    "editorial/media?" +
      new URLSearchParams({ projectId: p.project, limit: "12", offset:String(sourceOffset), type:type === "REEL" ? "VIDEO" : "IMAGE", readyOnly:String(readyOnly), ...(type !== "REEL" ? {groupLivePhotos:"true"} : {}), ...(sourceSearch ? {search:sourceSearch} : {}) }),
    p.refresh,
    10000,
  );
  const media = rows(data);
  return (
    <>
      <Heading
        title="O que vamos contar?"
        description="Escolha o formato. Dê uma direção. Faça do seu jeito."
      />
      <div className="create-layout">
        <form
          className="create-form"
          onSubmit={(e) => {
            e.preventDefault();
            void p.act(async () => {
              const r = await api("editorial/runs", "POST", {
                projectId: p.project,
                type,
                goal,
                mediaIds: automatic ? [] : selected,
                duration: type === "REEL" ? duration : undefined,
                preset,
                instructions,
                manual: !automatic,
              });
              p.openRun(r.id);
            }, "Conteúdo criado");
          }}
        >
          <div className="format-choices">
            {[
              ["REEL", "Reel", "film"],
              ["CAROUSEL", "Photo dump", "grid"],
              ["PHOTO", "Publicação", "image"],
            ].map(([id, name, icon]) => (
              <button
                type="button"
                key={id}
                aria-pressed={type === id}
                className={type === id ? "selected" : ""}
                onClick={() => setType(id)}
              >
                <Icon name={icon} size={26} />
                <strong>{name}</strong>
                <small>
                  {id === "REEL"
                    ? "História em movimento"
                    : id === "CAROUSEL"
                      ? "Uma sequência de olhares"
                      : "Um momento, uma imagem"}
                </small>
              </button>
            ))}
          </div>
          <Field label="Objetivo">
            <input
              required
              maxLength={2000}
              placeholder="Qual história você quer contar?"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
            />
          </Field>
          <div className="form-row">
            <Field label="Preset">
              <select
                value={preset}
                onChange={(e) => setPreset(e.target.value)}
              >
                <option value="travel_cinematic">Viagem cinematográfica</option>
                <option value="travel_dynamic">Viagem dinâmica</option>
                <option value="documentary">Documental</option>
                <option value="photo_dump">Photo dump</option>
                <option value="minimal">Minimal</option>
              </select>
            </Field>
            {type === "REEL" && (
              <Field label="Duração desejada">
                <select
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                >
                  {[15, 30, 45, 60, 90].map((n) => (
                    <option value={n} key={n}>
                      {n} segundos
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          <Field label="Direção editorial">
            <textarea
              rows={5}
              placeholder="Ritmo, momentos importantes, tom da legenda, áudio ambiente…"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
            />
          </Field>
          <label className="check-field">
            <input
              type="checkbox"
              checked={automatic}
              onChange={(e) => setAutomatic(e.target.checked)}
            />
            <span>
              Solicitar curadoria do agente
              <small>
                Depende de um provedor de IA configurado e autorizado.
              </small>
            </span>
          </label>
          <div className="form-end">
            <span>
              {automatic
                ? "Seleção automática solicitada"
                : selected.length + " mídias selecionadas"}
            </span>
            <button
              className="primary"
              disabled={
                !p.project || !goal.trim() || (!automatic && !selected.length)
              }
            >
              <Icon name="plus" />
              Criar{" "}
              {type === "REEL"
                ? "Reel"
                : type === "CAROUSEL"
                  ? "photo dump"
                  : "publicação"}
            </button>
          </div>
        </form>
        <section className="source-picker">
          <div className="section-title">
            <h2>Mídias do projeto</h2>
            <span>{selected.length} selecionadas</span>
          </div>
          <CatalogProgress project={p.project} refresh={p.refresh} />
          <div className="source-controls">
            <input aria-label="Buscar mídias para criação" placeholder="Buscar por nome…" value={sourceSearch} onChange={e=>setSourceSearch(e.target.value)} />
            <select aria-label="Disponibilidade das mídias" value={String(readyOnly)} onChange={e=>setReadyOnly(e.target.value==='true')}><option value="true">Prontas para usar</option><option value="false">Todas, incluindo a fila</option></select>
          </div>
          <p className="source-help">Selecione as imagens pelos cartões. Itens sem preview técnico ficam indisponíveis até o processamento terminar.</p>
          <Problem error={error} />
          {media.length ? (
            <div className="source-grid">
              {media.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={
                    "source-tile " + (selected.includes(m.id) ? "selected" : "")
                  }
                  disabled={automatic || !eligibleMedia(type,m as EditorMedia)}
                  aria-pressed={selected.includes(m.id)}
                  onClick={() =>
                    setSelected((s) =>
                      s.includes(m.id)
                        ? s.filter((id) => id !== m.id)
                        : [...s, m.id],
                    )
                  }
                >
                  <span className="source-visual">
                    {m.thumbnail_remote || m.assets?.thumbnailBase64 ? <img src={"/api/editorial/media/"+m.id+"/thumbnail"} alt="" loading="lazy" /> : <span className="source-empty"><Icon name={m.type === "VIDEO" ? "film" : "image"} size={28} /><span>{mediaWorkflow(m).preview}</span></span>}
                  </span>
                  <span className="source-details"><strong title={m.name}>{m.name}</strong><span>{mediaWorkflow(m).preview}</span><span>{mediaWorkflow(m).ai}</span></span>
                  {selected.includes(m.id) && (
                    <span className="source-check">
                      <Icon name="check" size={14} />
                    </span>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <Empty title={readyOnly ? "Nenhuma mídia pronta nesta seleção" : "Nenhuma mídia encontrada"}>
              {readyOnly ? "Os arquivos podem estar na fila de preview. Escolha Todas, incluindo a fila, para acompanhar." : "Ajuste a busca ou importe arquivos na biblioteca."}
            </Empty>
          )}
          <div className="pagination"><button disabled={sourceOffset===0} onClick={()=>setSourceOffset(v=>Math.max(0,v-12))}>Anterior</button><span>Página {Math.floor(sourceOffset/12)+1} · {data?.total ?? 0} itens</span><button disabled={sourceOffset+12>=(data?.total??0)} onClick={()=>setSourceOffset(v=>v+12)}>Próxima</button></div>
        </section>
      </div>
    </>
  );
}
function Workspace(
  p: Shared & { runId: string; setRunId: (s: string) => void },
) {
  const { data: list, error: listError } = useData(
    "editorial/runs?" + new URLSearchParams({ projectId: p.project }),
    p.refresh,
  );
  const listRows = rows(list).filter((run) => run.type !== "CHAT");
  const id = listRows.some((run) => run.id === p.runId)
    ? p.runId
    : listRows[0]?.id;
  return (
    <>
      <Heading
        title="Mesa de edição."
        description="Revise cada detalhe antes de aprovar."
      />
      <Problem error={listError} />
      <div className="workspace-layout">
        <aside className="run-list">
          <h2>Conteúdos</h2>
          {listRows.length ? (
            listRows.map((r) => (
              <button
                key={r.id}
                className={id === r.id ? "selected" : ""}
                onClick={() => p.setRunId(r.id)}
              >
                <span>{r.goal}</span>
                <small>
                  {r.type} / versão {r.version}
                </small>
                <Status value={r.status} />
              </button>
            ))
          ) : (
            <p className="muted">Nenhum conteúdo criado.</p>
          )}
        </aside>
        {id ? (
          <RunEditor key={id} {...p} id={id} />
        ) : (
          <Empty title="Uma mesa para suas ideias" icon="film">
            Crie um conteúdo no Studio para revisar mídias, legenda e timeline.
          </Empty>
        )}
      </div>
    </>
  );
}
function RunEditor(p: Shared & { id: string }) {
  const [poll, setPoll] = useState(0);
  const {
    data: run,
    error,
    loading,
  } = useData("editorial/runs/" + p.id, p.refresh + poll);
  const { data: mediaList } = useData(
    "editorial/media?" +
      new URLSearchParams({ projectId: p.project, limit: "100" }),
    p.refresh,
  );
  const { data: accounts } = useData("social/accounts", p.refresh);
  const projectRecord = p.projects.find((x) => x.id === p.project);
  const [accountId, setAccountId] = useState(
    projectRecord?.settings?.accountId || "",
  );
  const [caption, setCaption] = useState(""),
    [captionGenerating, setCaptionGenerating] = useState(false),
    [captionError, setCaptionError] = useState(""),
    [ids, setIds] = useState<string[]>([]),
    [timeline, setTimeline] = useState<EditorTimeline | null>(null),
    [feedback, setFeedback] = useState(""),
    [scope, setScope] = useState("CONTENT"),
    [slide, setSlide] = useState(0),
    [tab, setTab] = useState("edit");
  useEffect(() => {
    if (!run) return;
    setCaption(run.plan?.caption ?? run.result?.caption ?? "");
    setIds(
      run.plan?.selected?.map((s: Row) => s.mediaId) ||
        run.selected_media ||
        [],
    );
    const t = run.result?.timeline || run.plan?.timeline;
    setTimeline(t && Array.isArray(t.timeline) ? normalizeTimeline(t) : null);
    setSlide(0);
  }, [run]);
  useEffect(() => {
    if (
      run &&
      [
        "QUEUED",
        "RUNNING",
        "PLANNING",
        "REVIEWING",
        "SUBMITTING_RENDER",
        "RENDERING",
      ].includes(run.status)
    ) {
      const t = setInterval(() => setPoll((x) => x + 1), 5000);
      return () => clearInterval(t);
    }
  }, [run?.status]);
  if (loading && !run) return <p className="muted">Abrindo conteúdo…</p>;
  if (!run) return <Problem error={error} />;
  const media = rows(mediaList) as EditorMedia[],
    reel = run.type === "REEL",
    segments = timeline?.timeline || [],
    selected: Row[] = reel
      ? segments.map(
          (clip) =>
            media.find((m) => m.remote_path === clip.source.path) || {
              id: clip.id,
              name: "Mídia indisponível",
              type: "VIDEO",
              unavailable: true,
            },
        )
      : (ids
          .map((id) => media.find((m) => m.id === id))
          .filter(Boolean) as Row[]);
  const editable = [
    "PLANNED",
    "COMPLETED",
    "AWAITING_APPROVAL",
    "REQUIRES_REVIEW",
  ].includes(run.status);
  const save = () =>
    api(
      "editorial/runs/" + p.id + "/content",
      "PATCH",
      contentPatch(run.type, caption, ids, timeline, media),
    );
  const mutate = (action: string, body: Row = {}) =>
    void p.act(
      () => api("editorial/runs/" + p.id + "/" + action, "POST", body),
      action === "render"
        ? "Renderização solicitada"
        : "Solicitação registrada",
    );
  const reorder = (i: number, dir: number) => {
    if (reel) {
      setTimeline((t) => (t ? moveClip(t, i, dir) : t));
      setSlide(0);
      return;
    }
    setIds((old) => {
      const next = [...old];
      const at = i + dir;
      if (at >= 0 && at < next.length)
        [next[i], next[at]] = [next[at], next[i]];
      return next;
    });
  };
  const removeAt = (index: number) => {
    if (reel) setTimeline((t) => (t ? removeClip(t, index) : t));
    else setIds((current) => current.filter((_, at) => at !== index));
    setSlide(0);
  };
  return (
    <section className="editor">
      <div className="editor-title">
        <div>
          <h2>{run.goal}</h2>
          <div className="inline-meta">
            <Status value={run.status} />
            <span>{run.type}</span>
            <span>Versão {run.version}</span>
            <span>Estimativa: {money(run.cost_usd)}</span>
          </div>
        </div>
        <div className="actions">
          <button
            onClick={() => mutate("render")}
            disabled={!selected.length || !editable}
          >
            Renderizar
          </button>
          <button
            className="primary"
            disabled={
              !run.render_job_id ||
              !["COMPLETED", "REQUIRES_REVIEW", "AWAITING_APPROVAL"].includes(
                run.status,
              )
            }
            onClick={() => {
              if (
                confirm(
                  "Aprovar esta versão editorial? Isso não publica no Instagram.",
                )
              )
                mutate("approve", { confirm: true });
            }}
          >
            <Icon name="check" />
            Aprovar conteúdo
          </button>
        </div>
      </div>
      <Problem error={error} />
      {run.error && (
        <Problem
          error={run.error.message || "A execução encontrou uma falha"}
        />
      )}
      <div className="editor-preview-row">
        <div
          className={"edit-preview " + (run.type === "REEL" ? "vertical" : "")}
        >
          {run.render_job_id && run.result?.render ? (
            run.type === "REEL" ? (
              <video
                controls
                playsInline
                preload="metadata"
                poster={
                  "/api/editorial/runs/" + p.id + "/preview?kind=thumbnail"
                }
                src={"/api/editorial/runs/" + p.id + "/preview?kind=video"}
              />
            ) : (
              <img
                src={
                  "/api/editorial/runs/" +
                  p.id +
                  "/preview?kind=carousel&index=" +
                  slide
                }
                alt={"Slide " + (slide + 1)}
              />
            )
          ) : selected[slide] && !selected[slide].unavailable ? (
            String(selected[slide].type).toLowerCase().includes("video") ? (
              <video
                key={selected[slide].id}
                controls
                playsInline
                preload="metadata"
                src={"/api/editorial/media/" + selected[slide].id + "/preview"}
              />
            ) : (
              <img
                src={"/api/editorial/media/" + selected[slide].id + "/preview"}
                alt={selected[slide].name}
              />
            )
          ) : (
            <Empty title="Seu preview aparece aqui" icon="play">
              Selecione mídias e solicite uma renderização.
            </Empty>
          )}
          {selected.length > 1 && (
            <div className="slide-controls">
              <button
                disabled={slide === 0}
                onClick={() => setSlide((v) => v - 1)}
              >
                Anterior
              </button>
              <span>
                {slide + 1} / {selected.length}
              </span>
              <button
                disabled={slide >= selected.length - 1}
                onClick={() => setSlide((v) => v + 1)}
              >
                Próximo
              </button>
            </div>
          )}
        </div>
        <aside className="editor-caption">
          <Field label="Legenda">
            <textarea
              rows={9}
              disabled={!editable}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="A legenda da sua história…"
            />
          </Field>
          <small>{caption.length} caracteres</small>
          {!caption.trim() && <p>Legenda vazia. A seleção manual não gera texto automaticamente.</p>}
          <Problem error={captionError} />
          <div className="actions">
          {[false, true].map((newTry) => <button key={String(newTry)} disabled={!editable || captionGenerating || (newTry && !caption.trim())} onClick={async () => {
            setCaptionGenerating(true); setCaptionError("");
            try {
              const generated = await api("editorial/runs/" + p.id + "/generate-caption", "POST", newTry ? {newTry:true,attemptId:crypto.randomUUID(),previousCaption:caption} : {});
              setCaption(generated.caption);
            }
            catch (e) { setCaptionError(e instanceof Error ? e.message : "Não foi possível gerar a legenda"); }
            finally { setCaptionGenerating(false); }
          }}>{captionGenerating ? "Gerando legenda…" : newTry ? "Nova tentativa" : "Gerar legenda com IA"}</button>)}
          </div>
          <small>Legenda e hashtags: até 300 caracteres. Nova tentativa solicita outra geração e consome a cota do provider.</small>
          <small>Revise e salve a legenda antes de preparar o rascunho. Fotos são enquadradas sem bordas; confira o recorte no preview.</small>

          <button
            disabled={!editable || !selected.length}
            onClick={() =>
              void p.act(
                save,
                "Conteúdo salvo. Aprovações anteriores precisam ser refeitas.",
              )
            }
          >
            Salvar alterações
          </button>
          <button
            onClick={() =>
              void p.act(async () => {
                const r = await api("editorial/runs", "POST", {
                  projectId: run.project_id,
                  type: run.type,
                  goal: run.goal,
                  mediaIds:
                    reel && timeline ? timelineMediaIds(timeline, media) : ids,
                  manual: true,
                  duration: run.request?.duration,
                  preset: run.request?.preset,
                  instructions: run.request?.instructions || "",
                });
                p.openRun(r.id);
              }, "Conteúdo duplicado")
            }
          >
            Duplicar conteúdo
          </button>
          <Field label="Conta para publicação">
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
            >
              <option value="">Selecione uma conta conectada</option>
              {rows(accounts)
                .filter((a) => a.status === "CONNECTED")
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    @{a.username || a.display_name || a.id}
                  </option>
                ))}
            </select>
          </Field>
          {!rows(accounts).some((a) => a.status === "CONNECTED") && (
            <small>Conecte uma conta em Configurações, Instagram.</small>
          )}
          <button
            disabled={!run.render_job_id || !accountId || !projectRecord}
            onClick={() =>
              void p.act(async () => {
                await api("editorial/projects/" + p.project, "PATCH", {
                  settings: { ...projectRecord!.settings, accountId },
                });
                await api(
                  "editorial/runs/" + p.id + "/prepare-publication",
                  "POST",
                  {},
                );
              }, "Rascunho preparado para a conta selecionada")
            }
          >
            Preparar rascunho de publicação
          </button>
          {run.publication_id && (
            <PublicationReview
              id={run.publication_id}
              act={p.act}
              refresh={p.refresh}
              zone={
                p.projects.find((x) => x.id === p.project)?.timezone ||
                "America/Sao_Paulo"
              }
            />
          )}
        </aside>
      </div>
      <div className="tabs">
        {[
          ["edit", "Mídias e timeline"],
          ["plan", "Plano editorial"],
          ["events", "Execução"],
          ["versions", "Versões"],
          ["feedback", "Feedback"],
        ].map(([t, n]) => (
          <button
            key={t}
            className={tab === t ? "active" : ""}
            onClick={() => setTab(t)}
          >
            {n}
          </button>
        ))}
      </div>
      {tab === "edit" && (
        <>
          <div className="timeline-header">
            <h3>{run.type === "REEL" ? "Timeline" : "Ordem das mídias"}</h3>
            <select
              aria-label="Adicionar mídia ao conteúdo"
              disabled={!editable || (reel && !timeline)}
              value=""
              onChange={(e) => {
                const source = media.find((m) => m.id === e.target.value);
                if (!source) return;
                if (reel)
                  setTimeline((t) =>
                    t
                      ? appendClip(t, source, "clip-" + crypto.randomUUID())
                      : t,
                  );
                else
                  setIds((v) =>
                    run.type === "PHOTO" ? [source.id] : [...v, source.id],
                  );
                setSlide(0);
              }}
            >
              <option value="">Adicionar mídia…</option>
              {media
                .filter(
                  (m) =>
                    eligibleMedia(run.type, m) && (reel || !ids.includes(m.id)),
                )
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
            </select>
          </div>
          {reel && (
            <p className="muted">
              Cada vídeo adicionado começa com até 5 segundos. Ajuste os trechos
              abaixo.
            </p>
          )}
          <div className="timeline-ruler">
            <span>00:00</span>
            <span>Sequência editorial</span>
            <span>
              {(timeline ? timelineDuration(timeline) : 0).toFixed(1)} s
            </span>
          </div>
          <div className="clip-strip">
            {selected.map((m, i) => (
              <div
                className="clip"
                key={reel ? segments[i].id : m.id + "-" + i}
              >
                {(m.thumbnail_remote || m.assets?.thumbnailBase64) && (
                  <img
                    src={"/api/editorial/media/" + m.id + "/thumbnail"}
                    alt=""
                  />
                )}
                <strong>
                  {i + 1}. {m.name}
                </strong>
                <div>
                  <button
                    aria-label={"Mover " + m.name + " para antes"}
                    disabled={!editable || i === 0}
                    onClick={() => reorder(i, -1)}
                  >
                    <Icon name="back" size={16} />
                  </button>
                  <button
                    aria-label={"Mover " + m.name + " para depois"}
                    disabled={!editable || i === selected.length - 1}
                    onClick={() => reorder(i, 1)}
                  >
                    <Icon name="arrow" size={16} />
                  </button>
                  <button
                    aria-label={"Remover " + m.name}
                    disabled={!editable}
                    onClick={() => removeAt(i)}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
          {segments.length > 0 && (
            <div className="segment-list">
              {segments.map((s: Row, i: number) => (
                <div className="segment" key={s.id || i}>
                  <span>Segmento {i + 1}</span>
                  <Field label="Entrada (s)">
                    <input
                      type="number"
                      min="0"
                      max={s.end - 0.1 * (s.speed ?? 1)}
                      step="0.1"
                      disabled={!editable}
                      value={s.start}
                      onChange={(e) =>
                        setTimeline((t) =>
                          t
                            ? trimClip(
                                t,
                                i,
                                { start: Number(e.target.value) },
                                Number(
                                  media.find(
                                    (m) => m.remote_path === s.source.path,
                                  )?.metadata?.duration,
                                ),
                              )
                            : t,
                        )
                      }
                    />
                  </Field>
                  <Field label="Saída (s)">
                    <input
                      type="number"
                      min={s.start + 0.1 * (s.speed ?? 1)}
                      max={Number(
                        media.find((m) => m.remote_path === s.source.path)
                          ?.metadata?.duration,
                      )}
                      step="0.1"
                      disabled={!editable}
                      value={s.end}
                      onChange={(e) =>
                        setTimeline((t) =>
                          t
                            ? trimClip(
                                t,
                                i,
                                { end: Number(e.target.value) },
                                Number(
                                  media.find(
                                    (m) => m.remote_path === s.source.path,
                                  )?.metadata?.duration,
                                ),
                              )
                            : t,
                        )
                      }
                    />
                  </Field>
                  <button disabled={!editable} onClick={() => removeAt(i)}>
                    Remover segmento
                  </button>
                </div>
              ))}
            </div>
          )}
          <p className="muted">
            Alterações na legenda, fontes ou timeline exigem nova revisão e
            aprovação.
          </p>
        </>
      )}
      {tab === "plan" && (
        <div className="plan-document">
          <h3>Intenção editorial</h3>
          <p>
            {run.plan?.summary ||
              run.plan?.rationale ||
              run.plan?.goal ||
              run.goal}
          </p>
          {run.result?.review && (
            <>
              <h3>Revisão do conteúdo</h3>
              <dl className="facts">
                <div>
                  <dt>Técnica</dt>
                  <dd>
                    {run.result.review.technical?.passed
                      ? "Verificada"
                      : "Revisão pendente"}
                  </dd>
                </div>
                <div>
                  <dt>Editorial</dt>
                  <dd>
                    {run.result.review.editorial?.passed
                      ? "Verificada"
                      : "Revisão pendente"}
                  </dd>
                </div>
                <div>
                  <dt>Privacidade</dt>
                  <dd>
                    {run.result.review.privacy?.requiresReview
                      ? "Requer seu olhar"
                      : "Consulte os alertas"}
                  </dd>
                </div>
                <div>
                  <dt>Aprovação humana</dt>
                  <dd>
                    {run.result.review.humanApproved
                      ? "Aprovada nesta versão"
                      : "Pendente"}
                  </dd>
                </div>
              </dl>
              {rows(run.result.review.privacy?.flags).map((f, i) => (
                <p key={i}>
                  {String(f.message || f.kind || "Revisar privacidade")}
                </p>
              ))}
            </>
          )}
          <details>
            <summary>Plano, justificativas e revisão detalhada</summary>
            <JsonView value={{ plan: run.plan, review: run.result?.review }} />
          </details>
        </div>
      )}
      {tab === "events" && <Events events={rows(run.events)} />}{" "}
      {tab === "versions" && (
        <div>
          {rows(run.versions).length ? (
            rows(run.versions).map((v, i) => (
              <details key={i}>
                <summary>
                  Versão {v.version} / {when(v.created_at)}
                </summary>
                <JsonView value={v.document} />
              </details>
            ))
          ) : (
            <p className="muted">Histórico de versões ainda vazio.</p>
          )}
        </div>
      )}
      {tab === "feedback" && (
        <div className="feedback-panel">
          <Field label="Seu feedback">
            <textarea
              rows={3}
              placeholder="O que funcionou? O que você mudaria?"
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
            />
          </Field>
          <Field label="Aplicar a">
            <select value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="CONTENT">Somente este conteúdo</option>
              <option value="PROJECT">Preferências deste projeto</option>
              <option value="GLOBAL">Preferências globais</option>
            </select>
          </Field>
          <div className="actions">
            {[
              ["LIKE", "Gostei"],
              ["DISLIKE", "Não gostei"],
              ["CHANGE", "Solicitar ajuste"],
              ["REJECT", "Rejeitar"],
            ].map(([kind, n]) => (
              <button
                key={kind}
                onClick={() =>
                  void p.act(
                    () =>
                      api("editorial/runs/" + p.id + "/feedback", "POST", {
                        kind,
                        comment: feedback,
                        scope,
                        explicit: scope !== "CONTENT",
                      }),
                    "Feedback registrado",
                  )
                }
              >
                {n}
              </button>
            ))}
          </div>
          <div className="actions">
            <label htmlFor="rating">Avaliação</label>
            <select
              id="rating"
              defaultValue=""
              onChange={(e) => {
                const rating = Number(e.target.value);
                if (rating)
                  void p.act(
                    () =>
                      api("editorial/runs/" + p.id + "/feedback", "POST", {
                        kind: "RATING",
                        comment: feedback,
                        scope,
                        rating,
                        explicit: scope !== "CONTENT",
                      }),
                    "Avaliação registrada",
                  );
              }}
            >
              <option value="">Escolher…</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </div>
          {rows(run.feedback).map((f, i) => (
            <div className="feedback-row" key={f.id || i}>
              <Status value={f.kind} />
              <p>{f.comment}</p>
              <small>{when(f.created_at)}</small>
            </div>
          ))}
        </div>
      )}
      <div className="editor-bottom">
        <button
          onClick={() => mutate("cancel")}
          disabled={
            ![
              "QUEUED",
              "RUNNING",
              "PLANNING",
              "REVIEWING",
              "RENDERING",
            ].includes(run.status)
          }
        >
          Cancelar execução
        </button>
        <button
          onClick={() => mutate("retry")}
          disabled={
            !["FAILED", "CANCELLED", "WAITING_CONFIGURATION"].includes(
              run.status,
            )
          }
        >
          Tentar novamente
        </button>
        <button
          onClick={() => {
            const instructions = prompt("Descreva a revisão desejada");
            if (instructions) mutate("revise", { instructions });
          }}
        >
          Solicitar nova versão
        </button>
      </div>
    </section>
  );
}
function Events({ events }: { events: Row[] }) {
  return events.length ? (
    <ol className="event-timeline">
      {events.map((e, i) => (
        <li key={e.id || i}>
          <time>{when(e.created_at)}</time>
          <div>
            <strong>{label(e.event || e.kind)}</strong>
            {e.details && (
              <details>
                <summary>Ferramentas, decisões e resultado</summary>
                <JsonView value={e.details} />
              </details>
            )}
          </div>
        </li>
      ))}
    </ol>
  ) : (
    <Empty title="Nenhum evento registrado" icon="activity">
      As operações executadas aparecerão nesta linha do tempo.
    </Empty>
  );
}
function Agent(p: Shared) {
  const { data, error } = useData(
    "editorial/runs?" + new URLSearchParams({ projectId: p.project }),
    p.refresh,
  );
  const [message, setMessage] = useState(""),
    [active, setActive] = useState("");
  const chats = rows(data).filter((r) => r.type === "CHAT");
  useEffect(() => setActive(""), [p.project]);
  const id = active || chats[0]?.id;
  const [tick, setTick] = useState(0);
  const { data: run } = useData(
    id ? "editorial/runs/" + id : "editorial/runs?projectId=" + p.project,
    p.refresh + tick,
  );
  useEffect(() => {
    if (
      [
        "RUNNING",
        "QUEUED",
        "PLANNING",
        "REVIEWING",
        "SUBMITTING_RENDER",
        "RENDERING",
      ].includes(run?.status)
    ) {
      const t = setInterval(() => setTick((v) => v + 1), 5000);
      return () => clearInterval(t);
    }
  }, [run?.status]);
  return (
    <>
      <Heading
        title="Uma boa história começa com uma conversa."
        description="Converse sobre seu acervo e acompanhe o que foi realmente executado."
      />
      <Problem error={error} />
      <div className="agent-layout">
        <aside className="run-list">
          <h2>Conversas</h2>
          <button
            onClick={() => setActive("new")}
            className={active === "new" ? "selected" : ""}
          >
            <Icon name="plus" />
            Nova conversa
          </button>
          {chats.map((r) => (
            <button
              key={r.id}
              className={id === r.id ? "selected" : ""}
              onClick={() => setActive(r.id)}
            >
              <span>{r.goal}</span>
              <Status value={r.status} />
            </button>
          ))}
        </aside>
        <section className="conversation">
          {id && active !== "new" && run?.id ? (
            <>
              <div className="message user">
                <span>Você</span>
                <p>{run.goal}</p>
              </div>
              <div className="message agent">
                <span>
                  <Icon name="spark" size={16} />
                  Agente editorial
                </span>
                <Status value={run.status} />
                {run.result?.message || run.result?.summary ? (
                  <p>{run.result.message || run.result.summary}</p>
                ) : (
                  <p className="muted">
                    {run.status === "FAILED"
                      ? "A execução foi interrompida. Consulte o erro abaixo."
                      : "O resultado será exibido quando o agente concluir as ferramentas."}
                  </p>
                )}
                {run.error && (
                  <Problem error={run.error.message || "Execução falhou"} />
                )}
                <Events events={rows(run.events)} />
                {run.result && (
                  <details>
                    <summary>Artefatos e resultado</summary>
                    <JsonView value={run.result} />
                  </details>
                )}
                <button
                  className="text-button"
                  onClick={() => p.openRun(run.id)}
                >
                  Abrir no workspace <Icon name="arrow" size={16} />
                </button>
                {[
                  "RUNNING",
                  "QUEUED",
                  "PLANNING",
                  "REVIEWING",
                  "RENDERING",
                ].includes(run.status) && (
                  <button
                    onClick={() =>
                      void p.act(
                        () =>
                          api(
                            "editorial/runs/" + run.id + "/cancel",
                            "POST",
                            {},
                          ),
                        "Cancelamento solicitado",
                      )
                    }
                  >
                    Cancelar execução
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="conversation-empty">
              <Icon name="spark" size={42} />
              <h2>
                Olhe para seu acervo
                <br />
                com outra perspectiva.
              </h2>
              <p>Peça uma seleção, explore uma ideia ou crie um conteúdo.</p>
              <div className="suggestions">
                {[
                  "Quais vídeos ainda não utilizamos?",
                  "Crie um Reel com os vídeos mais recentes.",
                  "Selecione fotos para um photo dump.",
                ].map((s) => (
                  <button key={s} onClick={() => setMessage(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              void p.act(async () => {
                const r = await api("editorial/runs", "POST", {
                  projectId: p.project,
                  type: "CHAT",
                  goal: message,
                  instructions: message,
                });
                setActive(r.id);
                setMessage("");
              }, "Solicitação enviada ao agente");
            }}
          >
            <textarea
              rows={2}
              aria-label="Mensagem para o agente"
              placeholder="O que você quer criar ou descobrir?"
              value={message}
              maxLength={6000}
              onChange={(e) => setMessage(e.target.value)}
            />
            <button
              className="primary"
              disabled={!p.project || !message.trim()}
              aria-label="Enviar ao agente"
            >
              <Icon name="arrow" />
            </button>
          </form>
          <small className="muted">
            O agente propõe. Aprovações, permissões e publicação dependem de
            você.
          </small>
        </section>
      </div>
    </>
  );
}
function dateKey(d: Date, zone: string) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}
function zonedIso(value: string, zone: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw Error("Informe data e hora válidas");
  const [, y, m, d, h, min] = match;
  const local = Date.UTC(+y, +m - 1, +d, +h, +min);
  let guess = local;
  const format = (time: number) =>
    new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .format(new Date(time))
      .replace(" ", "T");
  for (let i = 0; i < 3; i++) {
    const parts = format(guess)
      .replace("T", "-")
      .replace(":", "-")
      .split("-")
      .map(Number);
    const seen = Date.UTC(parts[0], parts[1] - 1, parts[2], parts[3], parts[4]);
    guess += local - seen;
  }
  if (format(guess) !== value)
    throw Error("Esse horário não existe neste fuso. Escolha outro horário.");
  return new Date(guess).toISOString();
}
function Calendar(p: Shared) {
  const { data, error } = useData(
    "editorial/calendar" + (p.project ? "?projectId=" + p.project : ""),
    p.refresh,
  );
  const [mode, setMode] = useState("month"),
    [anchor, setAnchor] = useState(() => new Date()),
    [zone, setZone] = useState(
      p.projects.find((x) => x.id === p.project)?.timezone ||
        "America/Sao_Paulo",
    ),
    [active, setActive] = useState("");
  useEffect(
    () =>
      setZone(
        p.projects.find((x) => x.id === p.project)?.timezone ||
          "America/Sao_Paulo",
      ),
    [p.project, p.projects],
  );
  const records = rows(data);
  const year = anchor.getFullYear(),
    month = anchor.getMonth(),
    first = new Date(year, month, 1, 12),
    start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7));
  const weekStart = new Date(anchor);
  weekStart.setDate(anchor.getDate() - ((anchor.getDay() + 6) % 7));
  const days = Array.from({ length: mode === "week" ? 7 : 42 }, (_, i) => {
    const d = new Date(mode === "week" ? weekStart : start);
    d.setDate(d.getDate() + i);
    return d;
  });
  const dateOf = (r: Row) =>
    r.scheduled_at ||
    r.plan?.schedule?.scheduledAt ||
    r.plan?.scheduledAt ||
    r.created_at;
  const title = (r: Row) => r.plan?.caption || r.goal || r.type || "Publicação";
  return (
    <>
      <Heading
        title="Histórias no tempo."
        description="Planeje o ritmo das próximas publicações."
      />
      <Problem error={error} />
      <div className="calendar-toolbar">
        <div className="actions">
          <button
            aria-label="Período anterior"
            onClick={() =>
              setAnchor((d) => {
                const n = new Date(d);
                if (mode === "week") n.setDate(n.getDate() - 7);
                else n.setMonth(n.getMonth() - 1);
                return n;
              })
            }
          >
            <Icon name="back" size={16} />
          </button>
          <h2>
            {new Intl.DateTimeFormat("pt-BR", {
              month: "long",
              year: "numeric",
            }).format(anchor)}
          </h2>
          <button
            aria-label="Próximo período"
            onClick={() =>
              setAnchor((d) => {
                const n = new Date(d);
                if (mode === "week") n.setDate(n.getDate() + 7);
                else n.setMonth(n.getMonth() + 1);
                return n;
              })
            }
          >
            <Icon name="arrow" size={16} />
          </button>
          <button onClick={() => setAnchor(new Date())}>Hoje</button>
        </div>
        <div className="actions">
          <select
            aria-label="Fuso do calendário"
            value={zone}
            onChange={(e) => setZone(e.target.value)}
          >
            {Array.from(
              new Set([zone, "America/Sao_Paulo", "Europe/Rome", "UTC"]),
            ).map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
          <div className="segmented">
            {[
              ["month", "Mês"],
              ["week", "Semana"],
              ["list", "Lista"],
            ].map(([v, n]) => (
              <button
                key={v}
                className={mode === v ? "selected" : ""}
                onClick={() => setMode(v)}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      </div>
      {mode === "list" ? (
        <section className="calendar-list">
          {records.length ? (
            records.map((r) => (
              <button
                className="run-row"
                key={r.id}
                onClick={() => setActive(r.id)}
              >
                <Icon name="calendar" />
                <span>
                  <strong>{title(r)}</strong>
                  <small>{when(dateOf(r), zone)}</small>
                </span>
                <Status value={r.status} />
                <Icon name="arrow" />
              </button>
            ))
          ) : (
            <Empty title="O calendário está aberto" icon="calendar">
              Prepare um rascunho no workspace para planejar sua publicação.
            </Empty>
          )}
        </section>
      ) : (
        <div
          className={"calendar-grid " + (mode === "week" ? "week" : "")}
          role="grid"
          aria-label={"Calendário em " + zone}
        >
          {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((n) => (
            <div className="weekday" key={n}>
              {n}
            </div>
          ))}
          {days.map((day, i) => {
            const k = dateKey(day, zone),
              today = k === dateKey(new Date(), zone);
            return (
              <div
                className={
                  "calendar-day " +
                  (day.getMonth() !== month ? "outside " : "") +
                  (today ? "today" : "")
                }
                key={i}
                role="gridcell"
              >
                <time dateTime={k}>{day.getDate()}</time>
                {records
                  .filter(
                    (r) =>
                      dateOf(r) && dateKey(new Date(dateOf(r)), zone) === k,
                  )
                  .map((r) => (
                    <button
                      key={r.id}
                      className="calendar-event"
                      onClick={() => setActive(r.id)}
                    >
                      <small>
                        {when(dateOf(r), zone).split(" ").slice(-1)}
                      </small>
                      <strong>{title(r)}</strong>
                      <Status value={r.status} />
                    </button>
                  ))}
              </div>
            );
          })}
        </div>
      )}
      {mode !== "list" && !records.length && (
        <p className="muted">
          Nenhum conteúdo neste calendário. Todos os horários são exibidos em{" "}
          {zone}.
        </p>
      )}
      {active && (
        <div className="modal-backdrop">
          <section
            className="publication-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="publication-title"
          >
            <header>
              <h2 id="publication-title">Revisar publicação</h2>
              <button
                className="icon-button"
                onClick={() => setActive("")}
                aria-label="Fechar publicação"
              >
                <Icon name="close" />
              </button>
            </header>
            <PublicationReview
              id={active}
              act={p.act}
              refresh={p.refresh}
              zone={zone}
            />
          </section>
        </div>
      )}
    </>
  );
}
function PublicationReview({
  id,
  act,
  refresh,
  zone,
}: {
  id: string;
  act: Act;
  refresh: number;
  zone: string;
}) {
  const { data: preview, error } = useData("publications/" + id + "/preview", refresh),
    { data: current, error: statusError } = useData("publications/" + id + "/status", refresh, 3000),
    { data: settings } = useData("publishing/settings", refresh),
    { data: accounts } = useData("social/accounts", refresh);
  const [schedule, setSchedule] = useState(""),
    [caption, setCaption] = useState(""),
    [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (preview) setCaption(preview.plan?.caption ?? preview.caption ?? "");
  }, [preview?.id, preview?.version]);
  if (!preview) return <Problem error={error} />;
  const data = publicationView(preview, current);
  const plan = data.plan || {},
    hash = data.planHash || data.plan_hash,
    version = data.version;
  const account = rows(accounts).find((a) => a.id === plan.accountId);
  const confirmBody = { confirm: true, version, planHash: hash };
  const change = async (action: string, extra: Row = {}) =>
    api("publications/" + id + "/" + action, "POST", {
      ...confirmBody,
      ...extra,
    });
  return (
    <div className="publication-review">
      <Problem error={error || statusError} />
      <p aria-live="polite">Status da publicação: {label(data.status)}. Atualização automática a cada 3 segundos.</p>
      {data.error && <Problem error={data.error.message || data.error.code || "Falha na publicação"} />}
      {data.status === "PUBLISHED" && <p className="notice">Publicação confirmada pelo Instagram. Este envio não será repetido.</p>}
      <div className="inline-meta">
        <Status value={data.status} />
        <span>Versão {version}</span>
        <span>
          {data.approved ? "Aprovação válida" : "Nova aprovação necessária"}
        </span>
      </div>
      <dl className="facts">
        <div>
          <dt>Conta</dt>
          <dd>
            {account?.username ||
              account?.display_name ||
              plan.accountId ||
              "Não definida"}
          </dd>
        </div>
        <div>
          <dt>Visibilidade</dt>
          <dd>{plan.visibility || "Conforme configuração da conta"}</dd>
        </div>
        <div>
          <dt>Formato</dt>
          <dd>{plan.type || plan.format || "Não informado"}</dd>
        </div>
        <div>
          <dt>Publicação</dt>
          <dd>
            {settings?.mode === "TEST"
              ? "Modo de teste"
              : label(settings?.mode)}{" "}
            / {settings?.enabled ? "Habilitada" : "Pausada"}
          </dd>
        </div>
      </dl>
      <Field label="Legenda">
        <textarea
          rows={4}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
        />
      </Field>
      <button
        onClick={() =>
          void act(
            () =>
              api("publications/drafts/" + id, "PATCH", { ...plan, caption }),
            "Legenda salva. É necessário aprovar a nova versão.",
          )
        }
      >
        Salvar legenda
      </button>
      <details>
        <summary>Mídias, ordem e revisão</summary>
        <JsonView
          value={{
            media: plan.media || plan.items || plan.sources,
            review: data.review || data.preparedArtifacts,
            version,
            planHash: hash,
          }}
        />
      </details>
      <Field label={"Agendar em " + zone}>
        <input
          type="datetime-local"
          value={schedule}
          onChange={(e) => setSchedule(e.target.value)}
        />
      </Field>
      <button
        disabled={!schedule || !hash}
        onClick={() =>
          void act(async () => {
            const scheduledAt = zonedIso(schedule, zone);
            await change(
              data.status === "SCHEDULED" ? "reschedule" : "schedule",
              { scheduledAt, timezone: zone },
            );
          }, "Agenda alterada. Revise e aprove a nova versão antes de publicar.")
        }
      >
        Salvar agenda
      </button>
      <div className="actions">
        <button
          disabled={!hash || !["DRAFT", "AWAITING_APPROVAL", "APPROVED", "VALIDATION_FAILED", "REJECTED", "TEST_COMPLETED"].includes(data.status)}
          onClick={() => {
            if (
              confirm(
                "Aprovar versão " +
                  version +
                  " para a conta " +
                  (account?.username || plan.accountId) +
                  "? Revise legenda, mídias e privacidade antes de continuar.",
              )
            )
              void act(() => change("approve"), "Versão aprovada");
          }}
        >
          Aprovar esta versão
        </button>
        <button
          onClick={() =>
            void act(
              () => api("publications/" + id + "/reject", "POST", {}),
              "Publicação rejeitada",
            )
          }
        >
          Rejeitar
        </button>
        <button
          onClick={() => {
            if (confirm("Cancelar esta publicação?"))
              void act(
                () => api("publications/" + id + "/cancel", "POST", {}),
                "Publicação cancelada",
              );
          }}
        >
          Cancelar publicação
        </button>
      </div>
      <button
        className="primary"
        disabled={!settings?.enabled || !data.canPublish || !hash}
        onClick={() => setConfirming(true)}
      >
        {settings?.mode === "TEST"
          ? "Executar publicação de teste"
          : "Revisar e publicar"}
      </button>
      {confirming && (
        <div className="notice">
          <h3>
            {settings.mode === "TEST"
              ? "Confirmar simulação"
              : "Confirmar publicação no Instagram"}
          </h3>
          <p>Conta: {account?.username || plan.accountId}</p>
          <p>Visibilidade: {plan.visibility || "Conforme a conta"}</p>
          <p className="caption-confirm">{caption}</p>
          <p>
            Versão {version}.{" "}
            {settings.mode === "TEST"
              ? "Nenhuma postagem real será enviada."
              : "Esta ação envia o conteúdo para a conta indicada."}
          </p>
          <div className="actions">
            <button onClick={() => setConfirming(false)}>Voltar</button>
            <button
              className="primary"
              onClick={() => {
                setConfirming(false);
                void act(
                  () => change("publish"),
                  settings.mode === "TEST"
                    ? "Teste solicitado"
                    : "Publicação solicitada",
                );
              }}
            >
              Confirmar {settings.mode === "TEST" ? "teste" : "publicação"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
function Activity(p: Shared) {
  const { data, error } = useData(
      "editorial/activity" + (p.project ? "?projectId=" + p.project : ""),
      p.refresh,
    ),
    { data: runs } = useData(
      "editorial/runs?projectId=" + p.project,
      p.refresh,
    );
  const [filter, setFilter] = useState("");
  const items = rows(data).filter(
    (e) =>
      !filter ||
      String(e.event || "")
        .toLowerCase()
        .includes(filter.toLowerCase()),
  );
  return (
    <>
      <Heading
        title="Tudo o que aconteceu."
        description="Decisões, ferramentas e resultados registrados pelo estúdio."
      />
      <Problem error={error} />
      <div className="toolbar">
        <label className="search">
          <Icon name="search" />
          <input
            type="search"
            placeholder="Filtrar eventos"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </label>
        <span className="muted">{items.length} eventos</span>
      </div>
      <div className="activity-layout">
        <section>
          <Events events={items} />
        </section>
        <aside className="activity-runs">
          <h2>Execuções</h2>
          {rows(runs).map((r) => (
            <div className="activity-run" key={r.id}>
              <button className="text-button" onClick={() => p.openRun(r.id)}>
                {r.goal}
              </button>
              <Status value={r.status} />
              <dl className="facts">
                <div>
                  <dt>Custo estimado</dt>
                  <dd>{money(r.cost_usd)}</dd>
                </div>
                <div>
                  <dt>Iterações</dt>
                  <dd>{r.iterations ?? 0}</dd>
                </div>
                <div>
                  <dt>Renders</dt>
                  <dd>{r.render_attempts ?? 0}</dd>
                </div>
                <div>
                  <dt>Atualizado</dt>
                  <dd>{when(r.updated_at)}</dd>
                </div>
              </dl>
              <div className="actions">
                <button
                  disabled={
                    ![
                      "QUEUED",
                      "RUNNING",
                      "PLANNING",
                      "REVIEWING",
                      "RENDERING",
                    ].includes(r.status)
                  }
                  onClick={() =>
                    void p.act(
                      () =>
                        api("editorial/runs/" + r.id + "/cancel", "POST", {}),
                      "Cancelamento solicitado",
                    )
                  }
                >
                  Cancelar
                </button>
                <button
                  disabled={
                    !["FAILED", "CANCELLED", "WAITING_CONFIGURATION"].includes(
                      r.status,
                    )
                  }
                  onClick={() =>
                    void p.act(
                      () =>
                        api("editorial/runs/" + r.id + "/retry", "POST", {}),
                      "Nova tentativa solicitada",
                    )
                  }
                >
                  Retry
                </button>
              </div>
            </div>
          ))}
        </aside>
      </div>
    </>
  );
}
function Projects(p: Shared) {
  const [editing, setEditing] = useState<Row | null>(null);
  return (
    <>
      <Heading
        title="Um espaço para cada história."
        description="Organize acervos, perfis editoriais e preferências por projeto."
      >
        <button
          className="primary"
          onClick={() =>
            setEditing({
              name: "",
              description: "",
              timezone: "America/Sao_Paulo",
              folders: [],
              profile: {},
              budget: {},
              travel: { enabled: false },
              settings: {},
            })
          }
        >
          <Icon name="plus" />
          Novo projeto
        </button>
      </Heading>
      <div className="project-grid">
        {p.projects.map((project) => (
          <article className="project-card" key={project.id}>
            <span className="project-symbol">
              <Icon name="folder" size={28} />
            </span>
            <h2>{project.name}</h2>
            <p>{project.description || "Sem descrição editorial."}</p>
            <div className="tags">
              <span>{project.timezone}</span>
              <span>{(project.folders || []).length} pastas</span>
            </div>
            <div className="actions">
              <button onClick={() => setEditing(project)}>
                Editar projeto
              </button>
              <button
                className="text-button danger-text"
                onClick={() => {
                  if (
                    confirm(
                      "Arquivar o projeto " +
                        project.name +
                        "? Os arquivos originais não serão excluídos.",
                    )
                  )
                    void p.act(
                      () => api("editorial/projects/" + project.id, "DELETE"),
                      "Projeto arquivado",
                    );
                }}
              >
                Arquivar
              </button>
            </div>
          </article>
        ))}
      </div>
      {!p.projects.length && (
        <Empty title="Dê um lugar à sua primeira história" icon="folder">
          Crie um projeto e conecte as pastas do seu acervo.
        </Empty>
      )}
      {editing && (
        <div className="modal-backdrop">
          <section
            className="project-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-title"
          >
            <header>
              <h2 id="project-title">
                {editing.id ? "Editar projeto" : "Novo projeto"}
              </h2>
              <button
                className="icon-button"
                onClick={() => setEditing(null)}
                aria-label="Fechar projeto"
              >
                <Icon name="close" />
              </button>
            </header>
            <ProjectForm
              value={editing}
              save={(v) =>
                void p.act(async () => {
                  await api(
                    "editorial/projects" + (editing.id ? "/" + editing.id : ""),
                    editing.id ? "PATCH" : "POST",
                    v,
                  );
                  setEditing(null);
                }, "Projeto salvo")
              }
            />
          </section>
        </div>
      )}
    </>
  );
}
function ProjectForm({ value, save }: { value: Row; save: (v: Row) => void }) {
  const [name, setName] = useState(value.name),
    [description, setDescription] = useState(value.description || ""),
    [zone, setZone] = useState(value.timezone || "America/Sao_Paulo"),
    [folders, setFolders] = useState((value.folders || []).join("\n")),
    [profile, setProfile] = useState<Row>({
      language: "pt-BR",
      tone: "personal_natural",
      themes: [],
      visualStyle: "travel_cinematic",
      preferredReelDuration: { min: 20, max: 45 },
      captionStyle: {
        length: "medium",
        emojiUsage: "minimal",
        hashtags: "moderate",
      },
      avoid: [],
      ...value.profile,
    }),
    [budget, setBudget] = useState<Row>({
      daily: 0,
      monthly: 0,
      project: 0,
      run: 0,
      ...value.budget,
    }),
    [error, setError] = useState("");
  return (
    <form
      className="settings-form"
      onSubmit={(e) => {
        e.preventDefault();
        try {
          save({
            name,
            description,
            timezone: zone,
            folders: folders
              .split("\n")
              .map((s: string) => s.trim())
              .filter(Boolean),
            profile,
            budget,
          });
        } catch {
          setError("Confira o perfil e orçamento.");
        }
      }}
    >
      <Field label="Nome">
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={200}
        />
      </Field>
      <Field label="Descrição">
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
        />
      </Field>
      <Field label="Fuso horário">
        <select value={zone} onChange={(e) => setZone(e.target.value)}>
          {Array.from(
            new Set([zone, "America/Sao_Paulo", "Europe/Rome", "UTC"]),
          ).map((z) => (
            <option key={z}>{z}</option>
          ))}
        </select>
      </Field>
      <Field label="Pastas MEGA (uma por linha)">
        <textarea
          rows={3}
          placeholder="library/viagem"
          value={folders}
          onChange={(e) => setFolders(e.target.value)}
        />
      </Field>
      <details open>
        <summary>Perfil editorial</summary>
        <div className="settings-form">
          <div className="form-row">
            <Field label="Idioma">
              <select
                value={profile.language || "pt-BR"}
                onChange={(e) =>
                  setProfile((v) => ({ ...v, language: e.target.value }))
                }
              >
                <option value="pt-BR">Português brasileiro</option>
                <option value="en">Inglês</option>
                <option value="it">Italiano</option>
              </select>
            </Field>
            <Field label="Tom de comunicação">
              <select
                value={profile.tone || "personal_natural"}
                onChange={(e) =>
                  setProfile((v) => ({ ...v, tone: e.target.value }))
                }
              >
                <option value="personal_natural">Pessoal e natural</option>
                <option value="contemplative">Contemplativo</option>
                <option value="documentary">Documental</option>
                <option value="playful">Leve e descontraído</option>
              </select>
            </Field>
          </div>
          <Field label="Temas (separados por vírgula)">
            <input
              value={(profile.themes || []).join(", ")}
              onChange={(e) =>
                setProfile((v) => ({
                  ...v,
                  themes: e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                }))
              }
            />
          </Field>
          <div className="form-row">
            <Field label="Estilo visual">
              <select
                value={profile.visualStyle || "travel_cinematic"}
                onChange={(e) =>
                  setProfile((v) => ({ ...v, visualStyle: e.target.value }))
                }
              >
                {[
                  "travel_cinematic",
                  "travel_dynamic",
                  "documentary",
                  "photo_dump",
                  "minimal",
                ].map((k) => (
                  <option key={k} value={k}>
                    {label(k)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Frequência desejada (posts/semana)">
              <input
                type="number"
                min="0"
                max="21"
                value={profile.postsPerWeek ?? 0}
                onChange={(e) =>
                  setProfile((v) => ({ ...v, postsPerWeek: +e.target.value }))
                }
              />
            </Field>
          </div>
          <div className="form-row">
            <Field label="Duração mínima de Reel (s)">
              <input
                type="number"
                min="3"
                max="90"
                value={profile.preferredReelDuration?.min ?? 20}
                onChange={(e) =>
                  setProfile((v) => ({
                    ...v,
                    preferredReelDuration: {
                      ...v.preferredReelDuration,
                      min: +e.target.value,
                    },
                  }))
                }
              />
            </Field>
            <Field label="Duração máxima de Reel (s)">
              <input
                type="number"
                min="3"
                max="90"
                value={profile.preferredReelDuration?.max ?? 45}
                onChange={(e) =>
                  setProfile((v) => ({
                    ...v,
                    preferredReelDuration: {
                      ...v.preferredReelDuration,
                      max: +e.target.value,
                    },
                  }))
                }
              />
            </Field>
          </div>
          <Field label="Preferência de áudio">
            <select
              value={profile.audioPreference || "ambient"}
              onChange={(e) =>
                setProfile((v) => ({ ...v, audioPreference: e.target.value }))
              }
            >
              <option value="ambient">Preservar áudio ambiente</option>
              <option value="silent">Sem áudio</option>
              <option value="licensed">Somente músicas autorizadas</option>
            </select>
          </Field>
          <div className="form-row">
            {[
              ["length", "Tamanho da legenda", ["short", "medium", "long"]],
              ["emojiUsage", "Emojis", ["none", "minimal", "moderate"]],
              ["hashtags", "Hashtags", ["none", "minimal", "moderate"]],
            ].map(([key, caption, options]) => (
              <Field key={String(key)} label={String(caption)}>
                <select
                  value={profile.captionStyle?.[String(key)] || ""}
                  onChange={(e) =>
                    setProfile((v) => ({
                      ...v,
                      captionStyle: {
                        ...v.captionStyle,
                        [String(key)]: e.target.value,
                      },
                    }))
                  }
                >
                  <option value="">Sem preferência</option>
                  {(options as string[]).map((o) => (
                    <option key={o} value={o}>
                      {
                        (
                          {
                            short: "Curta",
                            medium: "Média",
                            long: "Longa",
                            none: "Nenhum",
                            minimal: "Poucos",
                            moderate: "Moderados",
                          } as Row
                        )[o]
                      }
                    </option>
                  ))}
                </select>
              </Field>
            ))}
          </div>
          <Field label="Evitar (uma restrição por linha)">
            <textarea
              rows={3}
              value={(profile.avoid || []).join("\n")}
              onChange={(e) =>
                setProfile((v) => ({
                  ...v,
                  avoid: e.target.value.split("\n").filter(Boolean),
                }))
              }
            />
          </Field>
          <Field label="Objetivos pessoais">
            <textarea
              rows={2}
              value={profile.personalGoals || ""}
              onChange={(e) =>
                setProfile((v) => ({ ...v, personalGoals: e.target.value }))
              }
            />
          </Field>
        </div>
      </details>
      <details>
        <summary>Orçamento do projeto</summary>
        <div className="form-row">
          {[
            ["daily", "Diário"],
            ["monthly", "Mensal"],
            ["project", "Total do projeto"],
            ["run", "Por execução"],
          ].map(([k, n]) => (
            <Field label={n + " (USD)"} key={k}>
              <input
                type="number"
                min="0"
                step="0.01"
                value={budget[k] ?? 0}
                onChange={(e) =>
                  setBudget((v) => ({ ...v, [k]: +e.target.value }))
                }
              />
            </Field>
          ))}
        </div>
      </details>
      <Problem error={error} />
      <button className="primary">Salvar projeto</button>
    </form>
  );
}
function Settings(p: Shared) {
  const [tab, setTab] = useState("instagram");
  return (
    <>
      <Heading
        title="O estúdio, do seu jeito."
        description="Conexões, preferências e limites sob seu controle."
      />
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Categorias de configuração">
          {[
            ["instagram", "Instagram"],
            ["ai", "Inteligência artificial"],
            ["editorial", "Perfil e memória"],
            ["storage", "Armazenamento"],
            ["automation", "Automação"],
            ["travel", "Viagem e privacidade"],
            ["audio", "Áudio e licenças"],
            ["health", "Infraestrutura"],
          ].map(([id, n]) => (
            <button
              key={id}
              className={tab === id ? "active" : ""}
              onClick={() => setTab(id)}
            >
              {n}
            </button>
          ))}
        </nav>
        <section className="settings-panel">
          {tab === "instagram" && <Instagram {...p} />}{" "}
          {tab === "ai" && <AISettings {...p} />}{" "}
          {tab === "editorial" && <EditorialSettings {...p} />}{" "}
          {tab === "storage" && <Storage {...p} />}{" "}
          {tab === "automation" && <Automation {...p} />}{" "}
          {tab === "travel" && <Travel {...p} />}{" "}
          {tab === "audio" && <Audio {...p} />}{" "}
          {tab === "health" && <Health {...p} />}
        </section>
      </div>
    </>
  );
}
function Instagram(p: Shared) {
  const { data, error } = useData("social/accounts", p.refresh);
  const [connection, setConnection] = useState("");
  return (
    <>
      <h2>Instagram</h2>
      <p className="muted">
        Conecte a conta para revisar permissões e preparar publicações.
      </p>
      <Problem error={error} />
      {rows(data).length ? (
        rows(data).map((a) => (
          <article className="account" key={a.id}>
            <div className="section-title">
              <h3>@{a.username || a.display_name || a.id}</h3>
              <Status value={a.status} />
            </div>
            <dl className="facts">
              <div>
                <dt>Tipo</dt>
                <dd>{a.account_type || "Não informado"}</dd>
              </div>
              <div>
                <dt>Token válido até</dt>
                <dd>{when(a.token_expires_at)}</dd>
              </div>
              <div>
                <dt>Última validação</dt>
                <dd>{when(a.last_validated_at)}</dd>
              </div>
              <div>
                <dt>Publicação da conta</dt>
                <dd>{a.publishing_enabled ? "Habilitada" : "Desabilitada"}</dd>
              </div>
            </dl>
            <details>
              <summary>Permissões concedidas</summary>
              <JsonView value={a.permissions || []} />
            </details>
            <AccountLimits id={a.id} refresh={p.refresh} />
            <div className="actions">
              <button
                onClick={() =>
                  void p.act(
                    () =>
                      api("social/accounts/" + a.id + "/validate", "POST", {}),
                    "Conta validada",
                  )
                }
              >
                Validar conexão
              </button>
              <button
                onClick={() =>
                  void p.act(
                    () =>
                      api("social/accounts/" + a.id + "/refresh", "POST", {}),
                    "Renovação solicitada",
                  )
                }
              >
                Renovar token
              </button>
              <button
                onClick={() => {
                  if (
                    confirm(
                      "Desconectar @" +
                        a.username +
                        "? As credenciais locais serão removidas.",
                    )
                  )
                    void p.act(
                      () =>
                        api(
                          "social/accounts/" + a.id + "/disconnect",
                          "POST",
                          {},
                        ),
                      "Conta desconectada",
                    );
                }}
              >
                Desconectar
              </button>
            </div>
          </article>
        ))
      ) : (
        <Empty title="Nenhuma conta conectada" icon="image">
          O Instagram solicita as permissões na sua própria página.
        </Empty>
      )}
      <button
        className="primary"
        onClick={() =>
          void p.act(async () => {
            const r = await api(
              "social/accounts/instagram/connect",
              "POST",
              {},
            );
            const url = r.url || r.authorizationUrl;
            if (url) {
              const u = new URL(url);
              if (
                u.protocol !== "https:" ||
                ![
                  "www.instagram.com",
                  "api.instagram.com",
                  "www.facebook.com",
                ].includes(u.hostname)
              )
                throw Error("URL de autorização inválida");
              setConnection(u.href);
            } else
              throw Error(
                "Autorização indisponível. Revise a configuração Meta.",
              );
          }, "Link de conexão preparado")
        }
      >
        Conectar Instagram
      </button>
      {connection && (
        <p>
          <a
            className="button primary"
            href={connection}
            rel="noopener noreferrer"
            target="_blank"
          >
            Continuar no Instagram
          </a>
        </p>
      )}
    </>
  );
}
function AccountLimits({ id, refresh }: { id: string; refresh: number }) {
  const { data, error } = useData("social/accounts/" + id + "/limits", refresh);
  return (
    <details>
      <summary>Limites e quota real</summary>
      <Problem error={error} />
      {data && <JsonView value={data} />}
    </details>
  );
}
function AISettings(p: Shared) {
  const { data, error } = useData("editorial/ai/settings", p.refresh);
  const [provider, setProvider] = useState("claude_code");
  useEffect(() => {
    if (data?.provider) setProvider(data.provider);
  }, [data?.provider]);
  return (
    <>
      <h2>Inteligência artificial</h2>
      <p className="muted">
        Escolha como o estúdio executa a curadoria. Nenhum provedor alternativo
        é usado automaticamente.
      </p>
      <Problem error={error} />
      <div className="settings-form">
        <Field label="Provedor">
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
          >
            <option value="claude_code">
              Claude Code — assinatura pessoal Pro
            </option>
            <option value="openai">
              OpenAI API — opcional, cobrança separada
            </option>
            <option disabled value="anthropic_api">
              Anthropic API — não implementado
            </option>
            <option disabled value="gemini">
              Gemini — não implementado
            </option>
            <option disabled value="ollama">
              Ollama — não implementado
            </option>
            <option disabled value="heuristic">
              Heurístico — não implementado
            </option>
          </select>
        </Field>
        <div className="inline-meta">
          <span>
            Seleção salva:{" "}
            {data?.provider === "claude_code"
              ? "Claude Code"
              : data?.provider === "openai"
                ? "OpenAI API"
                : "Não configurada"}
          </span>
        </div>
        <button
          disabled={!data || provider === data.provider}
          onClick={() =>
            void p.act(
              () =>
                api("editorial/ai/settings", "PUT", {
                  provider,
                  paidEnabled: false,
                }),
              "Provedor selecionado. Cobrança por API continua desabilitada.",
            )
          }
        >
          Usar este provedor
        </button>
      </div>
      {provider === "claude_code" ? (
        <ClaudeSettings {...p} />
      ) : (
        <OpenAISettings {...p} />
      )}
    </>
  );
}
function ClaudeSettings(p: Shared) {
  const { data, error } = useData("editorial/claude/status", p.refresh),
    { data: history, error: historyError } = useData(
      "editorial/claude/history",
      p.refresh,
    );
  const [enabled, setEnabled] = useState(false),
    [subscription, setSubscription] = useState(false),
    [extraOff, setExtraOff] = useState(false),
    [timeout, setTimeout] = useState(180),
    [attempts, setAttempts] = useState(2),
    [connection, setConnection] = useState<Row | null>(null);
  useEffect(() => {
    if (data) {
      setEnabled(Boolean(data.enabled));
      setSubscription(Boolean(data.subscriptionOnlyConfirmed));
      setExtraOff(Boolean(data.extraUsageDisabledConfirmed));
      setTimeout(data.timeoutSeconds || 180);
      setAttempts(data.maxAttempts || 2);
    }
  }, [data]);
  const loggedIn = data?.auth?.loggedIn === true;
  const eligible = data?.subscriptionEligible === true;
  const isolated = data?.isolationReady === true;
  const canEnable =
    loggedIn &&
    eligible &&
    isolated &&
    subscription &&
    extraOff &&
    data?.limitReached !== true;
  const reset = data?.resetAt;
  return (
    <section className="provider-detail">
      <h3>Claude Code</h3>
      <p className="muted">
        Execuções pessoais pelo CLI oficial, usando a cota da assinatura. Sem
        chave de API neste painel.
      </p>
      <Problem error={error} />
      <div className="connection-state">
        <Icon name="spark" />
        <span>Assinatura pessoal</span>
        <Status
          value={
            loggedIn
              ? "Autenticada"
              : data
                ? "Autenticação pendente"
                : "Não verificada"
          }
        />
      </div>
      <dl className="facts">
        <div>
          <dt>Plano informado pelo CLI</dt>
          <dd>{data?.auth?.subscriptionType || "Não informado"}</dd>
        </div>
        <div>
          <dt>Método de autenticação</dt>
          <dd>{data?.auth?.authMethod || "Não informado"}</dd>
        </div>
        <div>
          <dt>Assinatura elegível</dt>
          <dd>{eligible ? "Verificada" : "Verificação pendente"}</dd>
        </div>
        <div>
          <dt>Isolamento do runner</dt>
          <dd>{isolated ? "Verificado" : "Verificação pendente"}</dd>
        </div>
        <div>
          <dt>Execuções disponíveis</dt>
          <dd>
            {data?.availableForGeneration === true
              ? "Disponíveis"
              : "Aguardando configuração ou disponibilidade"}
          </dd>
        </div>
        <div>
          <dt>Modelo solicitado</dt>
          <dd>{data?.modelAlias || "sonnet"}</dd>
        </div>
        <div>
          <dt>Último modelo resolvido</dt>
          <dd>{data?.lastResolvedModel || "Ainda não executado"}</dd>
        </div>
        <div>
          <dt>Disponibilidade da cota</dt>
          <dd>
            {data?.limitReached
              ? "Limite atingido"
              : "Não informada pelo provedor"}
          </dd>
        </div>
        <div>
          <dt>Renovação oficial da cota</dt>
          <dd>{reset ? when(reset) : "Não informada"}</dd>
        </div>
        <div>
          <dt>Próxima verificação operacional</dt>
          <dd>
            {data?.nextCheckAt
              ? when(data.nextCheckAt)
              : "Sem verificação programada"}
          </dd>
        </div>
        <div>
          <dt>Fila pendente</dt>
          <dd>
            {typeof data?.pending === "number" ? data.pending : "Não informada"}
          </dd>
        </div>
      </dl>
      {!loggedIn && (
        <div className="notice">
          <h3>Autentique no terminal do NAS</h3>
          <p>
            Execute o assistente oficial e conclua a autenticação na sua conta.
            Não informe senha, código ou token do Claude neste painel.
          </p>
          <code>./scripts/claude-auth.sh</code>
          <p>A senha do STT Social é independente da conta Claude.</p>
        </div>
      )}
      <form
        className="settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (
            enabled &&
            !confirm(
              "Ativar execuções pessoais do Claude Code com a cota da assinatura e extra usage desativado na conta oficial?",
            )
          )
            return;
          void p.act(
            () =>
              api("editorial/claude/settings", "PUT", {
                enabled,
                model: "sonnet",
                timeoutSeconds: timeout,
                maxAttempts: attempts,
                subscriptionOnlyConfirmed: subscription,
                extraUsageDisabledConfirmed: extraOff,
              }),
            "Configuração do Claude Code salva",
          );
        }}
      >
        <Field label="Modelo">
          <select value="sonnet" disabled>
            <option value="sonnet">Sonnet (alias oficial)</option>
          </select>
        </Field>
        <div className="form-row">
          <Field label="Tempo máximo por execução (segundos)">
            <input
              type="number"
              min="30"
              max="600"
              value={timeout}
              onChange={(e) => setTimeout(+e.target.value)}
            />
          </Field>
          <Field label="Tentativas máximas">
            <input
              type="number"
              min="1"
              max="2"
              value={attempts}
              onChange={(e) => setAttempts(+e.target.value)}
            />
          </Field>
        </div>
        <label className="check-field">
          <input
            type="checkbox"
            checked={subscription}
            onChange={(e) => setSubscription(e.target.checked)}
          />
          <span>
            Confirmo o uso somente da minha assinatura pessoal
            <small>
              Não configurar chave de API nem fallback com cobrança separada.
            </small>
          </span>
        </label>
        <label className="check-field">
          <input
            type="checkbox"
            checked={extraOff}
            onChange={(e) => setExtraOff(e.target.checked)}
          />
          <span>
            Confirmei que extra usage está desligado na conta oficial
            <small>
              Verifique em claude.ai, Settings, Usage. Esta confirmação não
              altera nenhuma configuração de cobrança externa.
            </small>
          </span>
        </label>
        <label className="check-field">
          <input
            type="checkbox"
            checked={enabled}
            disabled={!enabled && !canEnable}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          <span>
            Habilitar execuções do Claude Code
            <small>
              Autenticação, assinatura elegível, isolamento e as duas
              confirmações são necessários.
            </small>
          </span>
        </label>
        <div className="actions">
          <button
            className="primary"
            disabled={!data || (enabled && !canEnable)}
          >
            Salvar Claude Code
          </button>
          <button
            type="button"
            onClick={() =>
              void p.act(
                async () =>
                  setConnection(
                    await api("editorial/claude/connection", "POST", {}),
                  ),
                "Estado de autenticação consultado",
              )
            }
          >
            Verificar autenticação
          </button>
          <button
            type="button"
            disabled={!data?.limitReached}
            onClick={() => {
              if (
                confirm(
                  "Solicitar nova verificação de disponibilidade? Isso não altera cobrança nem garante renovação da cota.",
                )
              )
                void p.act(
                  () =>
                    api("editorial/claude/resume", "POST", { confirm: true }),
                  "Nova verificação solicitada",
                );
            }}
          >
            Verificar disponibilidade novamente
          </button>
        </div>
      </form>
      {connection && (
        <details open>
          <summary>Resultado da verificação</summary>
          <JsonView value={connection} />
        </details>
      )}
      {data?.lastError && (
        <div className="problem">
          {typeof data.lastError === "string"
            ? data.lastError
            : data.lastError.message ||
              data.lastError.code ||
              "Falha na última execução"}
        </div>
      )}
      <details>
        <summary>Capacidades e isolamento verificados</summary>
        <JsonView
          value={{
            isolationReady: data?.isolationReady ?? null,
            capabilities: data?.capabilities ?? null,
          }}
        />
      </details>
      <details open>
        <summary>Histórico de execuções pessoais</summary>
        <p className="muted">
          Estimativas monetárias eventualmente informadas pelo CLI são
          equivalentes de API. Não representam cobrança, saldo ou fatura da
          assinatura Pro.
        </p>
        <Problem error={historyError} />
        {rows(history).length ? (
          rows(history).map((job, i) => (
            <div className="feedback-row" key={job.id || i}>
              <div className="inline-meta">
                <Status value={job.status} />
                <span>{when(job.created_at || job.createdAt)}</span>
                <span>
                  {job.model || job.modelAlias || "Modelo não informado"}
                </span>
              </div>
              {job.error && (
                <p>
                  {typeof job.error === "string"
                    ? job.error
                    : job.error.message || job.error.code}
                </p>
              )}
              <details>
                <summary>Registro da execução</summary>
                <JsonView value={job} />
              </details>
            </div>
          ))
        ) : (
          <p className="muted">Nenhuma execução registrada.</p>
        )}
      </details>
    </section>
  );
}
function OpenAISettings(p: Shared) {
  const { data, error } = useData("editorial/ai/settings", p.refresh),
    { data: usage } = useData("editorial/ai/usage", p.refresh);
  const [key, setKey] = useState(""),
    [models, setModels] = useState<Row>({}),
    [budgets, setBudgets] = useState<Row>({
      daily: 0,
      monthly: 0,
      project: 0,
      run: 0,
    }),
    [enabled, setEnabled] = useState(false),
    [iterations, setIterations] = useState(4),
    [renders, setRenders] = useState(2),
    [result, setResult] = useState<Row | null>(null);
  useEffect(() => {
    if (data) {
      setModels(data.taskModels || {});
      setBudgets(data.budgets || {});
      setEnabled(Boolean(data.paidEnabled));
      setIterations(data.maxIterations || 4);
      setRenders(data.maxRenders || 2);
    }
  }, [data]);
  return (
    <>
      <h3>OpenAI API</h3>
      <p className="muted">
        Modelos por tarefa e tetos de custo. Valores em dólares.
      </p>
      <Problem error={error} />
      <form
        className="settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (
            enabled &&
            !confirm(
              "Autorizar chamadas pagas aos modelos selecionados, dentro dos orçamentos configurados?",
            )
          )
            return;
          void p.act(async () => {
            await api("editorial/ai/settings", "PUT", {
              provider: "openai",
              paidEnabled: enabled,
              ...(enabled ? { confirmCost: true } : {}),
              taskModels: models,
              budgets,
              maxIterations: iterations,
              maxRenders: renders,
              ...(key ? { apiKey: key } : {}),
            });
            setKey("");
          }, "Configuração de IA salva");
        }}
      >
        <div className="connection-state">
          <Icon name="spark" />
          <span>OpenAI</span>
          <Status
            value={
              data?.hasApiKey ? "Chave configurada" : "Configuração pendente"
            }
          />
        </div>
        <Field
          label={data?.hasApiKey ? "Substituir chave da API" : "Chave da API"}
        >
          <input
            type="password"
            autoComplete="new-password"
            value={key}
            placeholder="A chave salva nunca é exibida"
            onChange={(e) => setKey(e.target.value)}
          />
        </Field>
        <div className="form-row">
          {[
            ["mediaAnalysis", "Análise multimodal"],
            ["editorialReasoning", "Curadoria editorial"],
            ["caption", "Legendas"],
            ["quality", "Revisão de qualidade"],
          ].map(([task, n]) => (
            <Field key={task} label={n}>
              <select
                value={models[task] || ""}
                onChange={(e) =>
                  setModels((m) => ({ ...m, [task]: e.target.value }))
                }
              >
                <option value="">Não configurado</option>
                {Object.entries(data?.models || {})
                  .filter(([, info]: [string, any]) => !info.deprecated)
                  .map(([model, info]: [string, any]) => (
                    <option key={model} value={model}>
                      {model}
                      {info.deprecated ? " (legado)" : ""}
                    </option>
                  ))}
              </select>
            </Field>
          ))}
        </div>
        <h3>Limites de orçamento</h3>
        <div className="form-row">
          {[
            ["daily", "Diário"],
            ["monthly", "Mensal"],
            ["project", "Por projeto"],
            ["run", "Por execução"],
          ].map(([k, n]) => (
            <Field label={n + " (USD)"} key={k}>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={budgets[k] ?? 0}
                onChange={(e) =>
                  setBudgets((b) => ({ ...b, [k]: Number(e.target.value) }))
                }
              />
            </Field>
          ))}
        </div>
        <div className="form-row">
          <Field label="Máximo de iterações">
            <input
              type="number"
              min="1"
              max="12"
              value={iterations}
              onChange={(e) => setIterations(+e.target.value)}
            />
          </Field>
          <Field label="Máximo de renders">
            <input
              type="number"
              min="1"
              max="4"
              value={renders}
              onChange={(e) => setRenders(+e.target.value)}
            />
          </Field>
        </div>
        <label className="check-field">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          <span>
            Autorizar chamadas pagas
            <small>
              Limite zero bloqueia chamadas. Salve apenas após revisar os
              valores.
            </small>
          </span>
        </label>
        <div className="actions">
          <button className="primary" disabled={!data}>
            Salvar configuração
          </button>
          <button
            type="button"
            disabled={!data?.hasApiKey}
            onClick={() =>
              void p.act(
                async () =>
                  setResult(await api("editorial/ai/connection", "POST", {})),
                "Conexão consultada",
              )
            }
          >
            Testar conexão salva
          </button>
        </div>
      </form>
      {result && (
        <div className="notice">
          <Status value={result.ok ? "Conectado" : result.status} />
          <JsonView value={result} />
        </div>
      )}
      <details>
        <summary>Preços e modelos disponíveis</summary>
        <JsonView value={data?.models || {}} />
      </details>
      <details>
        <summary>Consumo registrado</summary>
        {usage ? (
          <JsonView value={usage} />
        ) : (
          <p className="muted">Nenhum consumo disponível.</p>
        )}
      </details>
    </>
  );
}
function Automation(p: Shared) {
  const { data, error } = useData("editorial/settings", p.refresh),
    { data: publishing } = useData("publishing/settings", p.refresh);
  const [draft, setDraft] = useState<Row>({});
  useEffect(() => {
    if (data) setDraft(data);
  }, [data]);
  return (
    <>
      <h2>Automação</h2>
      <Problem error={error} />
      <div className="kill-switch">
        <div>
          <h3>Suspender publicações</h3>
          <p>Pausa global imediata do motor de publicação.</p>
          <Status
            value={
              publishing?.enabled
                ? "Publicações habilitadas"
                : "Publicações pausadas"
            }
          />
        </div>
        <button
          className="danger"
          onClick={() =>
            void p.act(
              () => api("publishing/pause", "POST", {}),
              "Publicações pausadas",
            )
          }
        >
          Pausar tudo
        </button>
      </div>
      <form
        className="settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (
            draft.enabled &&
            !data?.enabled &&
            !confirm(
              "Ativar o agente no modo " +
                label(draft.mode) +
                " com os limites abaixo?",
            )
          )
            return;
          void p.act(
            () =>
              api("editorial/settings", "PATCH", {
                mode: draft.mode,
                enabled: draft.enabled,
                maxIterations: draft.maxIterations,
                maxRenders: draft.maxRenders,
                analysisConcurrency: draft.analysisConcurrency,
                pollIntervalMinutes: draft.pollIntervalMinutes,
              }),
            "Automação atualizada",
          );
        }}
      >
        <Field label="Modo operacional">
          <select
            value={draft.mode || "MANUAL"}
            onChange={(e) => setDraft((d) => ({ ...d, mode: e.target.value }))}
          >
            {["MANUAL", "ASSISTED", "SUPERVISED"].map((m) => (
              <option key={m} value={m}>
                {label(m)}
              </option>
            ))}
          </select>
        </Field>
        <div className="form-row">
          {[
            ["maxIterations", "Iterações máximas", 1, 8],
            ["maxRenders", "Renders máximos", 1, 3],
            ["analysisConcurrency", "Análises simultâneas", 1, 1],
            ["pollIntervalMinutes", "Intervalo de varredura (min)", 1, 120],
          ].map(([k, n, min, max]) => (
            <Field label={String(n)} key={k}>
              <input
                type="number"
                min={Number(min)}
                max={Number(max)}
                value={draft[k] ?? min}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, [k]: Number(e.target.value) }))
                }
              />
            </Field>
          ))}
        </div>
        <label className="check-field">
          <input
            type="checkbox"
            checked={Boolean(draft.enabled)}
            onChange={(e) =>
              setDraft((d) => ({ ...d, enabled: e.target.checked }))
            }
          />
          <span>
            Agente ativo
            <small>
              Publicação continua sujeita às aprovações e políticas vigentes.
            </small>
          </span>
        </label>
        <button className="primary" disabled={!data}>
          Salvar automação
        </button>
      </form>
      <div className="notice">
        <h3>Motor de publicação</h3>
        <p>
          Modo atual: {publishing?.mode || "Não disponível"}. A ativação para
          publicação real requer autorização específica.
        </p>
        <button
          disabled={
            !publishing || publishing.enabled || publishing.mode !== "TEST"
          }
          onClick={() => {
            if (
              confirm(
                "Retomar o motor somente em modo TEST? Nenhum post real será enviado.",
              )
            )
              void p.act(
                () =>
                  api("publishing/resume", "POST", {
                    confirm: true,
                    mode: "TEST",
                  }),
                "Modo de teste retomado",
              );
          }}
        >
          Retomar somente testes
        </button>
      </div>
    </>
  );
}
function EditorialSettings(p: Shared) {
  const project = p.projects.find((x) => x.id === p.project);
  const { data, error } = useData(
    "editorial/memories?" + new URLSearchParams({ projectId: p.project }),
    p.refresh,
  );
  const [category, setCategory] = useState("PREFERENCE"),
    [scope, setScope] = useState("PROJECT"),
    [text, setText] = useState("");
  return (
    <>
      <h2>Perfil e memória</h2>
      {project ? (
        <details>
          <summary>Perfil editorial de {project.name}</summary>
          <ProjectForm
            key={project.id}
            value={project}
            save={(v) =>
              void p.act(
                () => api("editorial/projects/" + project.id, "PATCH", v),
                "Perfil salvo",
              )
            }
          />
        </details>
      ) : (
        <p className="muted">Selecione um projeto para editar o perfil.</p>
      )}
      <h3>Preferências explícitas</h3>
      <Problem error={error} />
      {rows(data).map((m) => (
        <div className="memory" key={m.id}>
          <div className="inline-meta">
            <span>{label(m.category)}</span>
            <Status value={m.scope} />
          </div>
          <p>
            {typeof m.value === "string"
              ? m.value
              : m.value?.text || JSON.stringify(m.value)}
          </p>
          <div className="actions">
            <button
              onClick={() => {
                const value = prompt(
                  "Editar preferência",
                  typeof m.value === "string" ? m.value : m.value?.text || "",
                );
                if (value !== null)
                  void p.act(
                    () =>
                      api("editorial/memories/" + m.id, "PATCH", {
                        value: { text: value },
                      }),
                    "Memória atualizada",
                  );
              }}
            >
              Editar
            </button>
            <button
              onClick={() => {
                if (confirm("Remover esta memória?"))
                  void p.act(
                    () => api("editorial/memories/" + m.id, "DELETE"),
                    "Memória removida",
                  );
              }}
            >
              Remover
            </button>
          </div>
        </div>
      ))}
      <form
        className="settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          void p.act(async () => {
            await api("editorial/memories", "POST", {
              projectId: scope === "PROJECT" ? p.project : undefined,
              category,
              value: { text },
              scope,
              source: "EXPLICIT",
            });
            setText("");
          }, "Preferência salva");
        }}
      >
        <Field label="Adicionar preferência">
          <textarea
            rows={3}
            required
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Ex.: prefiro legendas curtas e áudio ambiente."
          />
        </Field>
        <div className="form-row">
          <Field label="Categoria">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {["PREFERENCE", "CONTENT", "PROJECT", "PERFORMANCE"].map((c) => (
                <option key={c} value={c}>
                  {label(c)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Escopo">
            <select value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="PROJECT">Somente este projeto</option>
              <option value="GLOBAL">Todos os projetos</option>
            </select>
          </Field>
        </div>
        <button
          className="primary"
          disabled={!text.trim() || (scope === "PROJECT" && !p.project)}
        >
          Salvar preferência
        </button>
      </form>
    </>
  );
}
function Storage(p: Shared) {
  const { data, error } = useData("health", p.refresh);
  const project = p.projects.find((x) => x.id === p.project);
  return (
    <>
      <h2>Armazenamento</h2>
      <p className="muted">
        O MEGA mantém os originais. Uploads maiores podem ser enviados pelo
        aplicativo oficial.
      </p>
      <Problem error={error} />
      <details open>
        <summary>MEGA, cache e transferências</summary>
        {data ? (
          <JsonView value={data.storage || data.providers || data} />
        ) : (
          <p>Consultando serviços…</p>
        )}
      </details>
      <h3>Pastas do projeto</h3>
      {project ? (
        <ProjectForm
          value={project}
          key={project.id}
          save={(v) =>
            void p.act(
              () => api("editorial/projects/" + project.id, "PATCH", v),
              "Pastas atualizadas",
            )
          }
        />
      ) : (
        <p className="muted">Crie um projeto para configurar suas pastas.</p>
      )}
    </>
  );
}
function Travel(p: Shared) {
  const project = p.projects.find((x) => x.id === p.project);
  const { data: policies, error } = useData("editorial/policies", p.refresh);
  const [enabled, setEnabled] = useState(false),
    [delay, setDelay] = useState(24),
    [location, setLocation] = useState(false),
    [travelZone, setTravelZone] = useState("Europe/Rome");
  useEffect(() => {
    setEnabled(Boolean(project?.travel?.enabled));
    setDelay(project?.travel?.minimumDelayHours ?? 24);
    setLocation(Boolean(project?.travel?.allowPreciseLocation));
    setTravelZone(project?.timezone || "Europe/Rome");
  }, [project]);
  return (
    <>
      <h2>Viagem e privacidade</h2>
      <p className="muted">
        Publicar depois do momento ajuda a preservar sua localização.
      </p>
      <Problem error={error} />
      <form
        className="settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!project) return;
          if (
            enabled &&
            !project.travel?.enabled &&
            !confirm(
              "Ativar o modo viagem para este projeto? Publicar automaticamente exige autorização limitada adicional.",
            )
          )
            return;
          void p.act(
            () =>
              api("editorial/projects/" + project.id, "PATCH", {
                timezone: travelZone,
                travel: {
                  ...project.travel,
                  enabled,
                  minimumDelayHours: delay,
                  allowPreciseLocation: location,
                },
              }),
            "Preferências de viagem salvas",
          );
        }}
      >
        <label className="check-field">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          <span>
            Modo viagem
            <small>
              Aplica as restrições deste projeto às propostas do agente.
            </small>
          </span>
        </label>
        <Field label="Fuso do projeto">
          <select
            value={travelZone}
            onChange={(e) => setTravelZone(e.target.value)}
          >
            {Array.from(
              new Set([travelZone, "Europe/Rome", "America/Sao_Paulo", "UTC"]),
            ).map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </Field>
        <Field label="Atraso mínimo de publicação (horas)">
          <input
            type="number"
            min="1"
            max="720"
            value={delay}
            onChange={(e) => setDelay(+e.target.value)}
          />
        </Field>
        <label className="check-field">
          <input
            type="checkbox"
            checked={location}
            onChange={(e) => setLocation(e.target.checked)}
          />
          <span>
            Permitir localização precisa
            <small>
              Revise hotel, bilhetes, documentos e rotinas antes de aprovar.
            </small>
          </span>
        </label>
        <button className="primary" disabled={!project}>
          Salvar modo viagem
        </button>
      </form>
      <details open>
        <summary>Autorizações e políticas vigentes</summary>
        <JsonView value={policies || []} />
      </details>
      <Authorizations {...p} policies={policies} zone={travelZone} />
      <p className="muted">
        Modo viagem não concede permissão de publicação. Autorizações são
        restritas a conta, período, versão, orçamento e regras de privacidade.
      </p>
    </>
  );
}
function Authorizations(p: Shared & { policies: any; zone: string }) {
  const { data: accounts } = useData("social/accounts", p.refresh);
  const [accountId, setAccountId] = useState(""),
    [starts, setStarts] = useState(""),
    [ends, setEnds] = useState(""),
    [types, setTypes] = useState<string[]>([]),
    [daily, setDaily] = useState(1),
    [weekly, setWeekly] = useState(3),
    [budget, setBudget] = useState(0),
    [delay, setDelay] = useState(24),
    [hours, setHours] = useState("18, 19");
  const grants = rows(p.policies?.authorizations || p.policies);
  return (
    <details>
      <summary>Autorizar um período de operação autônoma</summary>
      <p className="muted">
        A autorização tem limites e data de término. Criar a autorização não
        retoma o motor de publicação.
      </p>
      {grants.map((g) => (
        <div className="memory" key={g.id}>
          <strong>
            {when(g.starts_at || g.startsAt, p.zone)} até{" "}
            {when(g.ends_at || g.endsAt, p.zone)}
          </strong>
          <p>
            {g.policy?.types?.join(", ")} / {g.policy?.maxPostsPerDay} por dia /{" "}
            {money(g.policy?.budgetUsd)}
          </p>
          <button
            disabled={!g.active}
            onClick={() => {
              if (
                confirm(
                  "Ativar operação autônoma somente dentro dos limites desta autorização? As suspensões de publicação permanecem independentes.",
                )
              )
                void p.act(
                  () =>
                    api(
                      "editorial/authorizations/" + g.id + "/activate",
                      "POST",
                      { confirm: true },
                    ),
                  "Modo autônomo ativado para esta autorização",
                );
            }}
          >
            Ativar esta autorização
          </button>
        </div>
      ))}
      <form
        className="settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (
            !confirm(
              "Autorizar a conta selecionada para " +
                types.join(", ") +
                " no período informado, no máximo " +
                daily +
                " posts/dia, " +
                weekly +
                " posts/semana e " +
                money(budget) +
                "?",
            )
          )
            return;
          void p.act(async () => {
            const allowedHours = hours.split(",").map((h) => Number(h.trim()));
            if (
              allowedHours.some((h) => !Number.isInteger(h) || h < 0 || h > 23)
            )
              throw Error("Informe horas de 0 a 23 separadas por vírgulas.");
            await api("editorial/authorizations", "POST", {
              confirm: true,
              accountId,
              projectId: p.project,
              startsAt: zonedIso(starts, p.zone),
              endsAt: zonedIso(ends, p.zone),
              policy: {
                types,
                maxPostsPerDay: daily,
                maxPostsPerWeek: weekly,
                budgetUsd: budget,
                minimumDelayHours: delay,
                allowedHours,
                timezone: p.zone,
                blockSensitiveContent: true,
                avoidRealTimeLocation: true,
              },
            });
          }, "Autorização criada. Ativação continua separada.");
        }}
      >
        <Field label="Conta autorizada">
          <select
            required
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
          >
            <option value="">Selecione uma conta conectada</option>
            {rows(accounts)
              .filter((a) => a.status === "CONNECTED")
              .map((a) => (
                <option key={a.id} value={a.id}>
                  @{a.username || a.id}
                </option>
              ))}
          </select>
        </Field>
        <div className="form-row">
          <Field label={"Início em " + p.zone}>
            <input
              type="datetime-local"
              required
              value={starts}
              onChange={(e) => setStarts(e.target.value)}
            />
          </Field>
          <Field label={"Término em " + p.zone}>
            <input
              type="datetime-local"
              required
              value={ends}
              onChange={(e) => setEnds(e.target.value)}
            />
          </Field>
        </div>
        <div className="actions">
          {[
            ["REEL", "Reels"],
            ["CAROUSEL", "Carrosséis"],
            ["PHOTO", "Fotos"],
          ].map(([type, name]) => (
            <label key={type} className="check-field">
              <input
                type="checkbox"
                checked={types.includes(type)}
                onChange={() =>
                  setTypes((t) =>
                    t.includes(type)
                      ? t.filter((x) => x !== type)
                      : [...t, type],
                  )
                }
              />
              <span>{name}</span>
            </label>
          ))}
        </div>
        <div className="form-row">
          <Field label="Posts por dia">
            <input
              type="number"
              min="1"
              max="5"
              value={daily}
              onChange={(e) => setDaily(+e.target.value)}
            />
          </Field>
          <Field label="Posts por semana">
            <input
              type="number"
              min="1"
              max="20"
              value={weekly}
              onChange={(e) => setWeekly(+e.target.value)}
            />
          </Field>
          <Field label="Orçamento total (USD)">
            <input
              type="number"
              min="0"
              max="1000"
              step="0.01"
              value={budget}
              onChange={(e) => setBudget(+e.target.value)}
            />
          </Field>
          <Field label="Atraso de privacidade (horas)">
            <input
              type="number"
              min="12"
              max="168"
              value={delay}
              onChange={(e) => setDelay(+e.target.value)}
            />
          </Field>
        </div>
        <Field label="Horas permitidas, separadas por vírgula">
          <input
            required
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          />
        </Field>
        <p className="muted">
          Conteúdo sensível e localização em tempo real permanecem bloqueados.
        </p>
        <button
          className="primary"
          disabled={
            !p.project || !accountId || !types.length || !starts || !ends
          }
        >
          Criar autorização limitada
        </button>
      </form>
    </details>
  );
}
function Audio(p: Shared) {
  const { data, error } = useData("editorial/audio", p.refresh);
  const [name, setName] = useState(""),
    [path, setPath] = useState(""),
    [origin, setOrigin] = useState(""),
    [license, setLicense] = useState(""),
    [authorized, setAuthorized] = useState(false);
  return (
    <>
      <h2>Áudio e licenças</h2>
      <p className="muted">
        Use áudio ambiente ou arquivos com direito de uso explícito.
      </p>
      <Problem error={error} />
      {rows(data).map((a) => (
        <div className="audio-row" key={a.id}>
          <h3>{a.name}</h3>
          <p>
            {a.origin} / {a.license || "Licença não registrada"}
          </p>
          <Status value={a.authorized ? "Uso autorizado" : "Não autorizado"} />
          <button
            onClick={() => {
              if (
                confirm(
                  (a.authorized ? "Revogar" : "Confirmar direito de uso de") +
                    " " +
                    a.name +
                    "?",
                )
              )
                void p.act(
                  () =>
                    api("editorial/audio/" + a.id, "PATCH", {
                      authorized: !a.authorized,
                      ...(!a.authorized ? { confirmAuthorized: true } : {}),
                    }),
                  "Licença atualizada",
                );
            }}
          >
            {a.authorized ? "Revogar autorização" : "Confirmar direito de uso"}
          </button>
        </div>
      ))}
      <form
        className="settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (
            authorized &&
            !confirm(
              "Confirmar que você possui os direitos de uso deste áudio nas publicações deste projeto?",
            )
          )
            return;
          void p.act(async () => {
            await api("editorial/audio", "POST", {
              name,
              remote_path: path,
              origin,
              license,
              authorized,
              ...(authorized ? { confirmAuthorized: true } : {}),
              restrictions: {},
            });
            setName("");
            setPath("");
            setLicense("");
            setAuthorized(false);
          }, "Áudio cadastrado");
        }}
      >
        <Field label="Nome do áudio">
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Arquivo no MEGA">
          <input
            required
            placeholder="assets/music/faixa.mp3"
            value={path}
            onChange={(e) => setPath(e.target.value)}
          />
        </Field>
        <Field label="Origem">
          <input
            required
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
          />
        </Field>
        <Field label="Licença e condições">
          <textarea
            required
            rows={3}
            value={license}
            onChange={(e) => setLicense(e.target.value)}
          />
        </Field>
        <label className="check-field">
          <input
            type="checkbox"
            checked={authorized}
            onChange={(e) => setAuthorized(e.target.checked)}
          />
          <span>Confirmo que possuo os direitos para este uso</span>
        </label>
        <button className="primary">Cadastrar áudio</button>
      </form>
    </>
  );
}
function Health(p: Shared) {
  const { data, error } = useData("health", p.refresh),
    { data: providers, error: providerError } = useData(
      "media/providers",
      p.refresh,
    );
  return (
    <>
      <h2>Infraestrutura</h2>
      <p className="muted">Resultados das verificações reais dos serviços.</p>
      <Problem error={error} />
      <Problem error={providerError} />
      <div className="inline-meta">
        <Status value={data?.status || "Não verificado"} />
        <span>Consulta do estúdio / {when(new Date().toISOString())}</span>
      </div>
      <details open>
        <summary>Serviços, workers e filas</summary>
        {data && <JsonView value={data} />}
      </details>
      <details>
        <summary>Providers de processamento</summary>
        {providers && <JsonView value={providers} />}
      </details>
      <p className="muted">Versão do estúdio 1.0.0</p>
    </>
  );
}
