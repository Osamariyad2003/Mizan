export const API_BASE =
  (typeof process !== "undefined" && process.env.NEXT_PUBLIC_API_URL) ||
  "http://127.0.0.1:8000";

export interface StatsResponse {
  index_dir: string;
  sources: number;
  chunks: number;
  tokens: number;
  avg_chunk_tokens: number;
  dense: boolean;
  embedder: string | null;
  dim: number | null;
  by_format: Record<string, number>;
  by_jurisdiction?: Record<string, number>;
  by_language?: Record<string, number>;
  provider: string | null;
  answer_model: string | null;
  keys_found: string[];
  warning: string | null;
}

export interface IndexedSource {
  doc_id?: string;
  source: string;
  title?: string;
  format?: string;
  chunks?: number;
  jurisdiction?: string;
  instrument_type?: string;
  language?: string;
  binding_status?: string;
  domain?: string;
  effective_date?: string;
  treaty_id?: string;
}

export interface LawChunk {
  chunk_id: string;
  doc_id: string;
  source: string;
  ordinal: number;
  location: string;
  article?: string | null;
  unit?: string | null;
  topic?: string | null;
  division?: string | null;
  pages: string[];
  text: string;
}

export interface ChunksResponse {
  total: number;
  offset: number;
  limit: number;
  chunks: LawChunk[];
}

export interface SourceHit {
  chunk_id?: string;
  source: string;
  location: string;
  rank?: number;
  score?: number;
  dense_score?: number | null;
  lexical_score?: number | null;
  rerank_score?: number | null;
  text: string;
  jurisdiction?: string;
  instrument_type?: string;
  language?: string;
  binding_status?: string;
}

export interface AskPayload {
  question: string;
  query?: string;
  top_k: number;
  rerank: boolean;
  source?: string | null;
  jurisdiction?: string | null;
  instrument_type?: string | null;
  language?: string | null;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
}

export interface CaseSource {
  n: number;
  source: string;
  location: string;
  text: string;
}

export interface CaseFinding {
  question: string;
  domain: string;
  domain_label: string;
  queries: string[];
  analysis: string;
  articles: string[];
  evidence_needed: string[];
  deadline: string;
  grounded: boolean;
  insufficient: boolean;
  filtered: boolean;
  error: string | null;
  sources: CaseSource[];
}

export interface CaseAnalysis {
  narrative: string;
  intake: {
    domain: string;
    domain_label: string;
    summary: string;
    parties: string[];
    timeline: Array<{ date: string; event: string }>;
    amounts: string[];
    missing_facts: string[];
  };
  findings: CaseFinding[];
  position: string;
  missing_facts: string[];
  documents: string[];
  laws_not_indexed: string[];
  model: string | null;
  error: string | null;
}

export interface CaseIntakeEvent {
  domain: string;
  domain_label: string;
  summary: string;
  issues: string[];
}

export interface CaseFindingProgressEvent {
  n: number;
  total: number;
  question: string;
  insufficient: boolean;
  articles: string[];
}

async function parseError(res: Response): Promise<string> {
  try {
    const data = await res.json();
    if (data?.detail) return String(data.detail);
  } catch {
    // ignore non-JSON body
  }
  return `تعذر إتمام الطلب (${res.status}).`;
}

export async function fetchStats(): Promise<StatsResponse> {
  const res = await fetch(`${API_BASE}/stats`, { cache: "no-store" });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function fetchSources(): Promise<IndexedSource[]> {
  const res = await fetch(`${API_BASE}/sources`, { cache: "no-store" });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function fetchLawChunks(params: {
  docId?: string;
  source?: string;
  q?: string;
  offset?: number;
  limit?: number;
}): Promise<ChunksResponse> {
  const sp = new URLSearchParams();
  if (params.docId) sp.set("doc_id", params.docId);
  if (params.source) sp.set("source", params.source);
  if (params.q) sp.set("q", params.q);
  if (params.offset != null) sp.set("offset", String(params.offset));
  if (params.limit != null) sp.set("limit", String(params.limit));
  const res = await fetch(`${API_BASE}/chunks?${sp.toString()}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function fetchExamples(limit = 6): Promise<string[]> {
  const res = await fetch(`${API_BASE}/examples?limit=${limit}`, { cache: "no-store" });
  if (!res.ok) return [];
  return res.json();
}

export async function searchPassages(
  payload: AskPayload,
  signal?: AbortSignal
): Promise<{ query: string; results: SourceHit[] }> {
  const res = await fetch(`${API_BASE}/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query: payload.query ?? payload.question,
      top_k: payload.top_k,
      rerank: payload.rerank,
      source: payload.source || null,
      jurisdiction: payload.jurisdiction || null,
      instrument_type: payload.instrument_type || null,
      language: payload.language || null,
    }),
    signal,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

async function consumeSSE(
  path: string,
  body: unknown,
  handlers: Record<string, (data: unknown) => void>,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw new Error(await parseError(res));
  if (!res.body) throw new Error("المتصفح لا يدعم البث المتدفق.");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      const event = block.match(/^event: (.*)$/m)?.[1];
      const raw = block.match(/^data: ([\s\S]*)$/m)?.[1];
      if (!event || raw === undefined) continue;
      const data = JSON.parse(raw);
      if (event === "error") {
        throw new Error((data as { detail?: string }).detail || "توقف البث.");
      }
      handlers[event]?.(data);
    }
  }
}

export function streamAsk(
  payload: AskPayload,
  handlers: {
    onSources?: (sources: SourceHit[]) => void;
    onDelta?: (text: string) => void;
    onDone?: () => void;
  },
  signal?: AbortSignal
): Promise<void> {
  return consumeSSE(
    "/ask/stream",
    {
      question: payload.question,
      top_k: payload.top_k,
      rerank: payload.rerank,
      source: payload.source || null,
      jurisdiction: payload.jurisdiction || null,
      instrument_type: payload.instrument_type || null,
      language: payload.language || null,
      history: payload.history || [],
    },
    {
      sources: (d) => handlers.onSources?.(d as SourceHit[]),
      delta: (d) => handlers.onDelta?.((d as { text: string }).text || ""),
      done: () => handlers.onDone?.(),
    },
    signal
  );
}

export function streamCase(
  narrative: string,
  framework: string,
  handlers: {
    onIntake?: (data: CaseIntakeEvent) => void;
    onFinding?: (data: CaseFindingProgressEvent) => void;
    onAnalysis?: (data: CaseAnalysis) => void;
    onDone?: () => void;
  },
  signal?: AbortSignal
): Promise<void> {
  return consumeSSE(
    "/case/stream",
    { narrative, framework },
    {
      intake: (d) => handlers.onIntake?.(d as CaseIntakeEvent),
      finding: (d) => handlers.onFinding?.(d as CaseFindingProgressEvent),
      analysis: (d) => handlers.onAnalysis?.(d as CaseAnalysis),
      done: () => handlers.onDone?.(),
    },
    signal
  );
}
