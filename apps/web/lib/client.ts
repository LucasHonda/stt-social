export type Row = Record<string, any>;
let csrf = "";
export function setCsrf(value: string) {
  csrf = value;
}
export async function api(path: string, method = "GET", data?: unknown) {
  const r = await fetch("/api/" + path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      ...(data !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(!["GET", "HEAD"].includes(method) ? { "x-csrf-token": csrf } : {}),
    },
    body: data !== undefined ? JSON.stringify(data) : undefined,
  });
  let value;
  try {
    value = await r.json();
  } catch {
    value = { error: { message: "Resposta inválida do serviço" } };
  }
  if (!r.ok) {
    if (r.status === 401) window.dispatchEvent(new Event("session-expired"));
    throw new Error(
      value.error?.message || value.message || "Não foi possível concluir",
    );
  }
  return value;
}
export async function upload(file: File, projectId: string) {
  if (file.size > 80 * 1024 * 1024)
    throw Error(
      "Cada arquivo deve ter até 80 MB. Use o aplicativo MEGA para arquivos maiores.",
    );
  const r = await fetch(
    "/api/editorial/uploads?" +
      new URLSearchParams({ projectId, name: file.name }),
    {
      method: "POST",
      headers: {
        "content-type": "application/octet-stream",
        "x-csrf-token": csrf,
        "x-upload-size": String(file.size),
      },
      body: file,
    },
  );
  const b = await r.json();
  if (!r.ok) throw Error(b.error?.message || "Falha no upload");
  return b;
}
export function rows(value: any): Row[] {
  return Array.isArray(value)
    ? value
    : Array.isArray(value?.items)
      ? value.items
      : [];
}
export function when(value: unknown, zone = "America/Sao_Paulo") {
  if (!value) return "Sem data";
  const d = new Date(String(value));
  return Number.isNaN(d.valueOf())
    ? "Sem data"
    : new Intl.DateTimeFormat("pt-BR", {
        timeZone: zone,
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }).format(d);
}
export function label(value: unknown) {
  const s = String(value || "Pendente");
  return (
    (
      {
        QUEUED: "Na fila",
        RUNNING: "Em andamento",
        PLANNING: "Preparando plano",
        REVIEWING: "Em revisão",
        SUBMITTING_RENDER: "Preparando renderização",
        RENDERING: "Renderizando",
        PLANNED: "Plano preparado",
        REQUIRES_REVIEW: "Revisão necessária",
        AWAITING_APPROVAL: "Aguardando aprovação",
        WAITING_CONFIGURATION: "Configuração pendente",
        COMPLETED: "Concluído",
        FAILED: "Falhou",
        CANCELLED: "Cancelado",
        DRAFT: "Rascunho",
        APPROVED: "Aprovado",
        REJECTED: "Rejeitado",
        SCHEDULED: "Agendado",
        PUBLISHED: "Publicado",
        DISCOVERED: "Descoberto",
        IMPORTING: "Importando",
        INSPECTING: "Inspecionando",
        ANALYZING: "Analisando",
        QUARANTINED: "Em quarentena",
        READY: "Pronto",
        ANALYZED: "Analisado",
        WAITING_APPROVAL: "Aguardando aprovação",
        MANUAL: "Manual",
        ASSISTED: "Assistido",
        SUPERVISED: "Supervisionado",
        AUTONOMOUS: "Autônomo",
        TEST: "Teste",
      } as Record<string, string>
    )[s] || s.replaceAll("_", " ").toLowerCase()
  );
}
export function money(n: unknown) {
  if ((typeof n !== "number" && typeof n !== "string") || (typeof n === "string" && !n.trim()) || !Number.isFinite(Number(n))) return "—";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 4,
  }).format(Number(n));
}

// The preview endpoint is flat; durable status includes a nested plan.
export function publicationView(preview: Row, current?: Row | null): Row {
  const status = current?.id === preview.id ? current : null;
  const sameVersion = !status || (status.version === preview.version && status.plan_hash === preview.planHash);
  const plan = status?.plan || preview.plan || {
    accountId: preview.accountId, type: preview.type, caption: preview.caption,
    media: preview.media, cover: preview.cover, options: preview.options,
    publication: { scheduledAt: preview.scheduledAt, timezone: preview.timezone },
  };
  const value: Row = {...preview, ...status, plan, planHash: status?.plan_hash || preview.planHash};
  value.approved = preview.approved === true && sameVersion;
  value.canPublish = value.approved && ['APPROVED','TEST_COMPLETED','SCHEDULED'].includes(value.status);
  return value;
}

export function livePhotoChoices(media: Row): Row[] {
  if (!media.metadata?.livePhoto?.contentIdentifier) return [];
  const members = [media, ...rows(media.live_photo_companions)];
  const photo = members.find(m => m.type === "IMAGE" && ["READY","REQUIRES_REVIEW"].includes(m.status || "READY"));
  const motion = members.find(m => m.type === "VIDEO" && ["READY","REQUIRES_REVIEW"].includes(m.status));
  return photo && motion ? [photo, motion] : [];
}
export function replaceLivePhotoSelection(ids: string[], previous: string, next: string): string[] {
  return [...new Set(ids.map(id => id === previous ? next : id))];
}

export function mediaWorkflow(media: Row) {
 const visual = Boolean(media.thumbnail_remote || media.assets?.thumbnailBase64);
 const preview = media.status === 'QUARANTINED' ? 'Arquivo em quarentena' : media.status === 'FAILED' ? 'Falha no processamento' : visual ? 'Preview pronto' : media.status === 'IMPORTING' ? 'Baixando original' : ['INSPECTING','ANALYZING'].includes(media.status) ? 'Gerando preview' : 'Na fila de preview';
 const ai = media.status === 'ANALYZING' ? 'Analisando com IA' : media.metadata?.analysisStatus === 'COMPLETE' ? 'IA concluída' : media.metadata?.analysisStatus === 'AI_FAILED' ? 'Falha na análise de IA' : 'IA não realizada';
 return {preview,ai};
}
