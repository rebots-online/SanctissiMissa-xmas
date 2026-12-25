/**
 * Pure core for the SanctissiMissa Local Admin Public-Domain Work Selector,
 * Transform/Embedding Ingestor, and Ollama Scholar Chatbot.
 *
 * Admin/local-only tool (D-v3-11): NEVER imported by the end-user app bundle.
 * Zero runtime npm dependencies (Node 22+ built-ins only).
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const ALLOWED_PD_HOSTS = new Set([
  'www.gutenberg.org',
  'gutenberg.org',
  'archive.org',
  'ia800100.us.archive.org',
  'ccel.org',
  'www.ccel.org',
  'www.newadvent.org',
  'newadvent.org',
  'en.wikisource.org',
  'la.wikisource.org',
  'sacred-texts.com',
  'www.sacred-texts.com',
  'documentacatholicaomnia.eu',
  'www.documentacatholicaomnia.eu',
]);

export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const entries = Object.entries(value)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

export function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Validates that a remote public-domain source URL uses HTTPS and targets
 * an allowlisted scholarly/PD repository (prevents SSRF to internal networks).
 */
export function assertSafePublicDomainUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) {
    throw new Error('Only https:// URLs are permitted for public-domain text fetching');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^(\d{1,3}\.){3}\d{1,3}$/.test(host) ||
    host.includes(':')
  ) {
    throw new Error(`Refused private or IP-literal host: ${host}`);
  }
  const isArchiveSubdomain = /^[a-z0-9-]+\.archive\.org$/.test(host);
  if (!ALLOWED_PD_HOSTS.has(host) && !isArchiveSubdomain) {
    throw new Error(
      `Host "${host}" is not in the allowlisted PD repositories (gutenberg.org, archive.org, ccel.org, newadvent.org, wikisource.org, sacred-texts.com, documentacatholicaomnia.eu)`,
    );
  }
  return parsed.toString();
}


const MAX_SOURCE_BYTES = 12 * 1024 * 1024;
const PG_HOSTS = new Set(['gutenberg.org', 'www.gutenberg.org']);
const PG_START = /^\s*\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*\s*$/im;
const PG_END = /^\s*\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*\s*$/im;

const MARKUP_CLOSING = 'html|head|body|title|script|style|div|span|p|a|table|thead|tbody|tr|td|th|ul|ol|li|h[1-6]|b|i|em|strong|u|sup|sub|blockquote|pre|code|font|center';
const MARKUP_OPENING = 'html|head|body|meta|link|script|style|div|span|table|br|hr|img';
const MARKUP_RE = new RegExp(
  `<!DOCTYPE|<\\?xml|<!--|</(?:${MARKUP_CLOSING})\\s*>|<(?:${MARKUP_OPENING})(?:\\s[^<>\\n]*)?/?>`, 'i');

export function assertPlainText(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) throw new Error('Source text is empty');
  if (Buffer.byteLength(rawText, 'utf8') > MAX_SOURCE_BYTES) throw new Error('Source exceeds 12 MB');
  // L.41: form feed is page-break whitespace; a bare "<" followed by text is OCR noise, not markup.
  if (/[\x00-\x08\x0b\x0e-\x1f\x7f\ufffd]/.test(rawText) || MARKUP_RE.test(rawText)) {
    throw new Error('Source contains markup or invalid text. Supply the actual complete plain-text edition, not an HTML/catalogue page.');
  }
  return rawText;
}

async function fetchTextResponse(rawUrl, fetchImpl) {
  let next = assertSafePublicDomainUrl(rawUrl);
  const signal = AbortSignal.timeout(120000);
  for (let redirects = 0; redirects <= 5; redirects++) {
    const resp = await fetchImpl(next, {
      redirect: 'manual', signal,
      headers: { 'user-agent': 'SanctissiMissa-PD-Studio/3.0 (Local Curatorial Tool)', accept: 'text/plain' },
    });
    if ([301, 302, 303, 307, 308].includes(resp.status)) {
      const location = resp.headers.get('location');
      if (!location || redirects === 5) throw new Error('Public-domain source redirect limit or missing location');
      next = assertSafePublicDomainUrl(new URL(location, next).href);
      continue;
    }
    if (!resp.ok) return { status: resp.status, url: next };
    const mime = (resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (mime && mime !== 'text/plain' && mime !== 'application/octet-stream') {
      throw new Error('Source is not plain text. Supply the full-text TXT asset instead of a catalogue/HTML page.');
    }
    if (Number(resp.headers.get('content-length')) > MAX_SOURCE_BYTES) throw new Error('Source exceeds 12 MB');
    const chunks = [];
    let size = 0;
    for await (const chunk of resp.body) {
      size += chunk.byteLength;
      if (size > MAX_SOURCE_BYTES) throw new Error('Source exceeds 12 MB');
      chunks.push(chunk);
    }
    // Ignore BOM false preserves original bytes for archival hash and paste validation.
    const bytes = Buffer.concat(chunks);
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    assertPlainText(text);
    return { status: resp.status, url: next, text, byteLength: bytes.byteLength, sha256: sha256Hex(bytes) };
  }
  throw new Error('Public-domain source redirect limit exceeded');
}

export async function fetchPublicDomainText(url, fetchImpl = fetch) {
  const sourceUrl = assertSafePublicDomainUrl(url);
  const parsed = new URL(sourceUrl);
  const gutenberg = PG_HOSTS.has(parsed.hostname);
  const id = gutenberg && /^\/ebooks\/(\d+)(?:\.txt\.utf-8)?\/?$/.exec(parsed.pathname)?.[1];
  let result = await fetchTextResponse(id ? `https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt` : sourceUrl, fetchImpl);
  if (id && [404, 410].includes(result.status)) {
    result = await fetchTextResponse(`https://www.gutenberg.org/ebooks/${id}.txt.utf-8`, fetchImpl);
  }
  if (!result.text) throw new Error(`Upstream PD fetch returned HTTP ${result.status}`);
  if (gutenberg || PG_HOSTS.has(new URL(result.url).hostname)) {
    const normalized = result.text.replace(/\r\n?/g, '\n');
    const start = PG_START.exec(normalized);
    const end = PG_END.exec(normalized);
    if (!start || !end || end.index <= start.index + start[0].length) {
      throw new Error('Gutenberg full-text start/end markers are missing or incomplete. Review legacy sources manually.');
    }
  }
  return { sourceUrl, ...result };
}

/**
 * Strips Project Gutenberg header/footer boilerplate and normalizes line breaks.
 */
export function stripPublicDomainBoilerplate(rawText) {
  let text = assertPlainText(rawText).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').replace(/\f/g, '\n\n');
  const startMatch = PG_START.exec(text);
  if (Boolean(startMatch) !== PG_END.test(text)) throw new Error('Incomplete Gutenberg markers');
  if (startMatch) {
    text = text.slice(startMatch.index + startMatch[0].length);
  }
  const endMatch = PG_END.exec(text);
  if (endMatch) {
    text = text.slice(0, endMatch.index);
  }
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

function slugify(input) {
  return String(input ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'section';
}

const SECTION_HEADING_RE =
  /^(?:(?:BOOK|PART|CHAPTER|TREATISE|SECTION)\s+(?:[IVXLCDM]+|\d+)\b|(?:THE\s+)?(?:FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH|EIGHTH|NINTH|TENTH|ELEVENTH|TWELFTH|THIRTEENTH)\s+BOOK\b|#{1,3}\s+.+)/i;

function splitBlock(text) {
  const chunks = [];
  let remaining = text;
  while (remaining.length > 1500) {
    const boundary = remaining.lastIndexOf(' ', 1500);
    const cut = boundary > 0 ? boundary : 1500;
    chunks.push(remaining.slice(0, cut));
    remaining = remaining.slice(cut).trimStart();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

/**
 * Transforms cleaned public-domain prose into SanctissiMissa's canonical
 * EditionContent v1 structure (`src/core/library/types.ts`).
 */
export function transformTextToEdition(work, rawText, opts = {}) {
  if (opts.language && opts.language !== 'en') throw new Error('Only English structured transformation is supported; do not label a monolingual source bilingual.');
  const cleaned = stripPublicDomainBoilerplate(rawText);
  if (!cleaned) {
    throw new Error('Source text is empty after boilerplate removal');
  }
  const paragraphs = cleaned
    .split(/\n\s*\n+/)
    .flatMap((paragraph) => {
      const parts = [];
      let prose = [];
      const flush = () => { if (prose.length) parts.push(prose.join(' ')); prose = []; };
      for (const line of paragraph.split('\n')) {
        const clean = line.trim();
        if (clean.length <= 120 && SECTION_HEADING_RE.test(clean)) { flush(); parts.push(clean); }
        else prose.push(clean.length > 120 ? clean.replace(/^#{1,3}\s+/, '') : clean);
      }
      flush();
      return parts;
    })
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const maxBlocksPerSection = opts.maxBlocksPerSection ?? 18;
  const sections = [];
  let current = {
    id: 'sec-1-introduction',
    title: 'Opening',
    blocks: [],
  };

  let blockCounter = 0;
  let sectionCounter = 1;

  const pushCurrent = () => {
    if (current.blocks.length > 0) {
      sections.push(current);
    }
  };

  for (const para of paragraphs) {
    const isHeading = para.length <= 120 && SECTION_HEADING_RE.test(para);
    if (isHeading) {
      if (current.blocks.length === 0 && current.title !== 'Opening') {
        blockCounter += 1;
        current.blocks.push({ id: `${String(work.catalogueId || 'ed').toLowerCase()}-b${blockCounter}`, text: current.title });
      }
      pushCurrent();
      sectionCounter += 1;
      const cleanTitle = para.replace(/^#{1,3}\s+/, '').trim();
      current = {
        id: `sec-${sectionCounter}-${slugify(cleanTitle)}`,
        title: cleanTitle,
        blocks: [],
      };
      continue;
    }

    for (const block of splitBlock(para)) {
    if (current.blocks.length >= maxBlocksPerSection) {
      pushCurrent();
      sectionCounter += 1;
      current = {
        id: `sec-${sectionCounter}-part-${sectionCounter}`,
        title: `${current.title.replace(/\s*\(cont\.\)$/, '')} (cont.)`,
        blocks: [],
      };
    }

    blockCounter += 1;
    current.blocks.push({
      id: `${String(work.catalogueId || 'ed').toLowerCase()}-b${blockCounter}`,
      text: block,
    });
    }
  }
  if (current.blocks.length === 0 && current.title !== 'Opening') {
    blockCounter += 1;
    current.blocks.push({ id: `${String(work.catalogueId || 'ed').toLowerCase()}-b${blockCounter}`, text: current.title });
  }
  pushCurrent();

  if (sections.length === 0) {
    throw new Error('No readable prose blocks could be extracted from the source text');
  }

  const editionId = opts.editionId || work.editionId || `${slugify(work.title.split(',')[0])}-en`;
  if (!/^[a-z0-9][a-z0-9-]{2,80}$/.test(editionId)) throw new Error('Invalid edition ID');
  const content = {
    schemaVersion: 1,
    editionId,
    workId: work.id,
    catalogueId: work.catalogueId,
    title: work.title,
    author: work.author,
    version: opts.version || '1.0.0',
    language: 'en',
    provenance: opts.provenance?.trim() || work.sourceNotes || 'Source provenance unreviewed.',
    rightsSummary:
      opts.rightsSummary ||
      'Rights unreviewed — not cleared for publication.',
    sections,
  };

  const canonical = canonicalJson(content);
  const bytes = Buffer.from(canonical, 'utf8');
  return {
    editionId,
    content,
    canonicalBytes: bytes,
    sha256: sha256Hex(bytes),
    byteLength: bytes.byteLength,
  };
}

/**
 * Separates historical recorded publication, exact byte verification and editorial fullness.
 */
const KNOWN_EXCERPTS = new Set([
  'confessions-en', 'imitation-of-christ-en', 'introduction-to-the-devout-life-en',
  'true-devotion-to-the-blessed-virgin-en', 'haydock-commentary-en',
]);
export function loadAdminCatalogue(repoRoot) {
  const seed = JSON.parse(readFileSync(resolve(repoRoot, 'content/library/catalogue.seed.json'), 'utf8'));
  const editionsDoc = JSON.parse(readFileSync(resolve(repoRoot, 'content/library/editions.json'), 'utf8'));
  const serviceDoc = JSON.parse(readFileSync(resolve(repoRoot, 'services/bookstore/data/catalog.json'), 'utf8'));
  const editionByWork = new Map(editionsDoc.editions.map((e) => [e.workId, e]));
  const serviceByEdition = new Map(serviceDoc.editions.map((e) => [e.editionId, e]));

  return seed.works.map((w) => {
    const ed = editionByWork.get(w.id) ?? null;
    const serving = ed && serviceByEdition.get(ed.editionId);
    const recordedStatus = ed ? (ed.access === 'free' ? 'published-free' : 'published-paid') : w.publication;
    let packageIntegrity = 'not-recorded';
    let completeness = 'unreviewed';
    if (ed) {
      packageIntegrity = 'missing';
      if (serving && /^[a-z0-9][a-z0-9-]{2,80}$/.test(ed.editionId) && serving.packageFile === `${ed.editionId}.json`) {
        try {
          const bytes = readFileSync(resolve(repoRoot, 'services/bookstore/data/packages', serving.packageFile));
          const actual = sha256Hex(bytes);
          packageIntegrity = actual === ed.sha256 && actual === serving.sha256 &&
            bytes.byteLength === ed.byteLength && bytes.byteLength === serving.byteLength ? 'verified' : 'mismatch';
        } catch (error) {
          if (error.code !== 'ENOENT') packageIntegrity = 'unreadable';
        }
      }
      if (packageIntegrity === 'verified' && serving.fullTextReviewedSha256 === serving.sha256) completeness = 'reviewed';
      else if (KNOWN_EXCERPTS.has(ed.editionId)) completeness = 'excerpt';
    }
    const canPublish = packageIntegrity === 'verified' && completeness === 'reviewed';
    const status = !ed ? recordedStatus : canPublish ? recordedStatus :
      completeness === 'excerpt' ? 'EXCERPT — PUBLICATION HOLD' : 'PUBLICATION HOLD';
    return { ...w, publishedEdition: ed, recordedStatus, packageIntegrity, completeness, status };
  });
}

/**
 * Stages an immutable, unreviewed edition; never writes a live package.
 */
function writeImmutable(path, bytes) {
  const value = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  try {
    writeFileSync(path, value, { flag: 'wx' });
  } catch (err) {
    if (err.code !== 'EEXIST' || !readFileSync(path).equals(value)) throw err;
  }
}
export function writeIngestedPackage(repoRoot, pkg, embeddings = null, source = {}) {
  if (!/^[a-z0-9][a-z0-9-]{2,80}$/.test(pkg.editionId) || !/^[a-f0-9]{64}$/.test(pkg.sha256) ||
      sha256Hex(pkg.canonicalBytes) !== pkg.sha256) throw new Error('Invalid staged package identity');
  if (!pkg.content.provenance?.trim() || pkg.content.provenance === 'Source provenance unreviewed.') {
    throw new Error('Explicit source provenance required before staging');
  }
  const dir = resolve(repoRoot, 'services/bookstore/acquisition/outbox', pkg.editionId, pkg.sha256);
  mkdirSync(dir, { recursive: true });
  const packagePath = resolve(dir, 'edition.json');
  const reviewPath = resolve(dir, 'review.json');
  const sourcePath = resolve(dir, 'source.txt');
  const review = {
    schemaVersion: 1, editionId: pkg.editionId, packageSha256: pkg.sha256,
    sourceSha256: source.sha256, sourceUrl: source.sourceUrl || null,
    resolvedUrl: source.resolvedUrl || null,
    completeness: 'unreviewed', rights: 'unreviewed',
  };
  if (!/^[a-f0-9]{64}$/.test(source.sha256 || '') || typeof source.rawText !== 'string' || sha256Hex(Buffer.from(source.rawText, 'utf8')) !== source.sha256) throw new Error('Exact source bytes and SHA-256 required');
  writeImmutable(reviewPath, canonicalJson(review));
  writeImmutable(sourcePath, Buffer.from(source.rawText, 'utf8'));
  writeImmutable(packagePath, pkg.canonicalBytes);
  let embeddingsPath = null;
  if (embeddings && Array.isArray(embeddings.vectors)) {
    embeddingsPath = resolve(dir, 'embeddings.json');
    writeImmutable(embeddingsPath, canonicalJson(embeddings));
  }
  return { packagePath, reviewPath, sourcePath, embeddingsPath, sha256: pkg.sha256, byteLength: pkg.byteLength };
}

/**
 * Ollama client supporting both local Ollama (http://127.0.0.1:11434) and
 * Ollama Cloud / remote Ollama models (via OLLAMA_HOST + optional OLLAMA_API_KEY).
 */
export class OllamaClient {
  constructor(opts = {}) {
    this.host = (opts.host || process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/$/, '');
    this.apiKey = (opts.apiKey ?? process.env.OLLAMA_API_KEY ?? '').trim() || null;
    this.fetchImpl = opts.fetchImpl || fetch;
    const endpoint = new URL(this.host);
    if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
      throw new Error('OLLAMA_HOST must be an HTTP(S) endpoint without embedded credentials');
    }
  }

  headers() {
    const h = { 'content-type': 'application/json', accept: 'application/json' };
    if (this.apiKey) h.Authorization = `Bearer ${this.apiKey}`;
    return h;
  }

  async request(operation, options = {}, timeout = 300000) {
    const url = `${this.host}${operation}`;
    try {
      const res = await this.fetchImpl(url, { ...options, redirect: 'error', headers: this.headers(), signal: AbortSignal.timeout(timeout) });
      if (!res.ok) {
        const detail = (await res.text().catch(() => '')).slice(0, 200);
        throw new Error(`HTTP ${res.status}${detail ? ': ' + detail : ''}`);
      }
      return await res.json();
    } catch (err) {
      const details = [err.message, err.cause?.code, err.cause?.message, err.code].filter(Boolean).join(' · ');
      const redacted = this.apiKey ? details.split(this.apiKey).join('[redacted]') : details;
      throw new Error(`Ollama ${operation} at ${this.host}: ${redacted}`);
    }
  }

  async listModels() {
    const data = await this.request('/api/tags', {}, 15000);
    if (!Array.isArray(data.models)) throw new Error('Ollama /api/tags did not return a model list');
    return data.models.map((m) => ({
      name: m.name,
      size: m.size ?? 0,
      modifiedAt: m.modified_at ?? null,
      embedding: /embed|nomic|bge|all-minilm/i.test(m.name || '') || m.details?.family === 'bert',
    })).filter((m) => typeof m.name === 'string' && m.name);
  }

  async chat({ model, messages, temperature = 0.3 }) {
    if (!model) throw new Error('Ollama chat model name is required');
    const data = await this.request('/api/chat', {
      method: 'POST',
      body: JSON.stringify({ model, messages, stream: false, options: { temperature } }),
    });
    if (typeof data.message?.content !== 'string' || !data.message.content.trim()) throw new Error('Ollama /api/chat returned no answer');
    return {
      model: data.model ?? model,
      content: data.message?.content ?? '',
      doneReason: data.done_reason ?? null,
    };
  }

  async embed({ model, inputs }) {
    if (!model) throw new Error('Ollama embedding model name is required');
    const list = Array.isArray(inputs) ? inputs : [inputs];
    const data = await this.request('/api/embed', {
      method: 'POST',
      body: JSON.stringify({ model, input: list, truncate: false }),
    });
    if (!Array.isArray(data.embeddings) || data.embeddings.length !== list.length ||
        !data.embeddings[0]?.length || data.embeddings.some((v) =>
          !Array.isArray(v) || v.length !== data.embeddings[0].length || !v.every(Number.isFinite))) {
      throw new Error('Ollama /api/embed returned an invalid vector batch');
    }
    return {
      model: data.model ?? model,
      embeddings: data.embeddings ?? [],
    };
  }
}

export function buildCuratorSystemPrompt(work) {
  const workCtx = work
    ? `Selected Work: [${work.catalogueId}] ${work.title} by ${work.author} (${work.category}).
Source notes: ${work.sourceNotes || 'None recorded yet'}.
Candidate URLs: ${(work.sourceUrls || []).join(', ') || 'None'}.
Publication stage: ${work.status || work.publication}.`
    : 'No specific work selected yet.';

  return [
    'You are the local Catholic public-domain editorial assistant for SanctissiMissa (Traditional Latin Mass 1962 missal & study library).',
    'Help the operator evaluate public-domain status (pre-1929 US / life+70 or verified PD translations), locate authoritative public-domain editions (Project Gutenberg, Internet Archive, CCEL, New Advent, Wikisource), structure sections/chapters cleanly, and draft accurate historical & liturgical commentary tied to the 1962 Roman Missal.',
    'Always clearly distinguish verified public-domain translations from modern copyrighted translations. Never fabricate citations or rights clearances.',
    workCtx,
  ].join('\n\n');
}

// ---------------------------------------------------------------------------
// L.42 — recorded ingestion state of every catalogue work, in every form.
// Reads the source register, the per-work snapshot manifests and the aggregate
// receipt. Read-only: it never opens, decompresses or hashes a package archive.
// ---------------------------------------------------------------------------
const ACQUISITION_DIR = 'services/bookstore/acquisition';

function readJsonRecord(path) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (err) {
    return { read: err && err.code === 'ENOENT' ? 'missing' : 'unreadable', value: null };
  }
  try {
    return { read: 'ok', value: JSON.parse(text) };
  } catch {
    return { read: 'unreadable', value: null };
  }
}

function listDirectories(path) {
  try {
    return readdirSync(path, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
}

function sourceFromRegisterRow(row) {
  const sources = Array.isArray(row.sources) ? row.sources : [];
  return {
    status: row.status ?? null,
    sourceCompleteness: row.sourceCompleteness ?? null,
    rights: row.rights ?? null,
    fileCount: sources.length,
    totalBytes: sources.reduce((sum, s) => sum + (typeof s?.bytes === 'number' ? s.bytes : 0), 0),
  };
}

function packageFromManifest(m) {
  return {
    updatedAt: m.updatedAt,
    processing: m.processing ?? null,
    sourceStatus: m.sourceStatus ?? null,
    counts: m.counts ?? {},
    sqlite: {
      sha256: m.sqlite.sha256,
      bytes: m.sqlite.bytes ?? null,
      quickCheck: m.sqlite.quickCheck ?? null,
      foreignKeyCheck: m.sqlite.foreignKeyCheck ?? null,
    },
    embedding: {
      actualRows: m.embedding?.actualRows ?? null,
      expectedRows: m.embedding?.expectedRows ?? null,
      policy: m.embedding?.policy ?? null,
    },
  };
}

function readWorkSnapshots(processedDir, catalogueId) {
  const snapshotsDir = resolve(processedDir, catalogueId, 'snapshots');
  let selected = null;
  let snapshotCount = 0;
  let invalidSnapshots = 0;
  for (const dir of listDirectories(snapshotsDir)) {
    const { read, value: m } = readJsonRecord(resolve(snapshotsDir, dir, 'manifest.json'));
    const valid = read === 'ok' && m && typeof m === 'object' &&
      m.catalogueId === catalogueId && typeof m.updatedAt === 'string' &&
      m.sqlite?.sha256 === dir && m.archive?.rawSha256 === dir;
    if (!valid) { invalidSnapshots++; continue; }
    snapshotCount++;
    if (!selected || m.updatedAt > selected.updatedAt) selected = m;
  }
  return { package: selected ? packageFromManifest(selected) : null, snapshotCount, invalidSnapshots };
}

export function loadIngestionState(repoRoot) {
  const acquisition = resolve(repoRoot, ACQUISITION_DIR);
  const processedDir = resolve(acquisition, 'processed');
  const seed = JSON.parse(readFileSync(resolve(repoRoot, 'content/library/catalogue.seed.json'), 'utf8'));
  const catalogueIds = seed.works.map((w) => w.catalogueId);

  const register = readJsonRecord(resolve(acquisition, 'triple-source-register.json'));
  const registerRows = new Map();
  if (register.read === 'ok') {
    if (!Array.isArray(register.value?.works)) register.read = 'unreadable';
    else for (const row of register.value.works) registerRows.set(row.catalogueId, row);
  }

  const ids = new Set([...catalogueIds, ...registerRows.keys(), ...listDirectories(processedDir)]);
  const byCatalogueId = {};
  for (const id of [...ids].sort()) {
    const row = registerRows.get(id);
    byCatalogueId[id] = { source: row ? sourceFromRegisterRow(row) : null, ...readWorkSnapshots(processedDir, id) };
  }

  const totals = { packages: 0, withoutPackage: 0, textBlocks: 0, embeddingInputs: 0, embeddings: 0, fullyEmbedded: 0 };
  const count = (v) => (typeof v === 'number' ? v : 0);
  for (const entry of Object.values(byCatalogueId)) {
    if (!entry.package) continue;
    const c = entry.package.counts;
    totals.packages++;
    totals.textBlocks += count(c.text_blocks);
    totals.embeddingInputs += count(c.embedding_inputs);
    totals.embeddings += count(c.embeddings);
    if (count(c.embeddings) > 0 && c.embeddings === c.embedding_inputs) totals.fullyEmbedded++;
  }
  totals.withoutPackage = catalogueIds.filter((id) => !byCatalogueId[id].package).length;

  const receiptDoc = readJsonRecord(resolve(acquisition, 'triple-ingest-receipt.json'));
  const receipt = { read: receiptDoc.read, updatedAt: null, staleWorks: 0 };
  if (receiptDoc.read === 'ok') {
    if (!Array.isArray(receiptDoc.value?.works)) receipt.read = 'unreadable';
    else {
      receipt.updatedAt = receiptDoc.value.updatedAt ?? null;
      const receiptSha = new Map(receiptDoc.value.works.map((w) => [w.catalogueId, w.sqlite?.sha256]));
      for (const [id, entry] of Object.entries(byCatalogueId)) {
        if (entry.package && receiptSha.get(id) !== entry.package.sqlite.sha256) receipt.staleWorks++;
      }
    }
  }

  return { registerRead: register.read, receipt, totals, byCatalogueId };
}
