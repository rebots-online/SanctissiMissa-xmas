/**
 * Pure core for the SanctissiMissa Local Admin Public-Domain Work Selector,
 * Transform/Embedding Ingestor, and Ollama Scholar Chatbot.
 *
 * Admin/local-only tool (D-v3-11): NEVER imported by the end-user app bundle.
 * Zero runtime npm dependencies (Node 22+ built-ins only).
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
  if (parsed.protocol !== 'https:') {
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

/**
 * Strips Project Gutenberg header/footer boilerplate and normalizes line breaks.
 */
export function stripPublicDomainBoilerplate(rawText) {
  let text = String(rawText ?? '').replace(/\r\n?/g, '\n');
  const startMatch = /\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i.exec(text);
  if (startMatch) {
    text = text.slice(startMatch.index + startMatch[0].length);
  }
  const endMatch = /\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\*\*\*/i.exec(text);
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
  /^(?:BOOK\s+[IVXLCDM\d]+|PART\s+[IVXLCDM\d]+|CHAPTER\s+[IVXLCDM\d]+|TREATISE\s+[IVXLCDM\d]+|SECTION\s+[IVXLCDM\d]+|#{1,3}\s+.+)/i;

/**
 * Transforms cleaned public-domain prose into SanctissiMissa's canonical
 * EditionContent v1 structure (`src/core/library/types.ts`).
 */
export function transformTextToEdition(work, rawText, opts = {}) {
  const cleaned = stripPublicDomainBoilerplate(rawText);
  if (!cleaned) {
    throw new Error('Source text is empty after boilerplate removal');
  }
  const paragraphs = cleaned
    .split(/\n\s*\n+/)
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
      text: para,
    });
  }
  pushCurrent();

  if (sections.length === 0) {
    throw new Error('No readable prose blocks could be extracted from the source text');
  }

  const editionId = opts.editionId || work.editionId || `${slugify(work.title.split(',')[0])}-en`;
  const content = {
    schemaVersion: 1,
    editionId,
    workId: work.id,
    catalogueId: work.catalogueId,
    title: work.title,
    author: work.author,
    version: opts.version || '1.0.0',
    language: opts.language || 'en',
    provenance: opts.provenance || work.sourceNotes || 'Public domain source verified by operator.',
    rightsSummary:
      opts.rightsSummary ||
      'Public domain edition verified prior to publication in SanctissiMissa.',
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
 * Loads the 61-work catalogue merged with current publication status from
 * content/library/editions.json so the selector shows Published vs Candidate works.
 */
export function loadAdminCatalogue(repoRoot) {
  const seed = JSON.parse(readFileSync(resolve(repoRoot, 'content/library/catalogue.seed.json'), 'utf8'));
  const editionsDoc = JSON.parse(readFileSync(resolve(repoRoot, 'content/library/editions.json'), 'utf8'));
  const editionByWork = new Map(editionsDoc.editions.map((e) => [e.workId, e]));

  return seed.works.map((w) => {
    const ed = editionByWork.get(w.id) ?? null;
    return {
      ...w,
      publishedEdition: ed,
      status: ed ? (ed.access === 'free' ? 'published-free' : 'published-paid') : w.publication,
    };
  });
}

/**
 * Writes a transformed canonical edition package + optional embeddings sidecar
 * into services/bookstore/data/ without modifying free-Haydock C002 invariants.
 */
export function writeIngestedPackage(repoRoot, pkg, embeddings = null) {
  const packagesDir = resolve(repoRoot, 'services/bookstore/data/packages');
  mkdirSync(packagesDir, { recursive: true });
  const packagePath = resolve(packagesDir, `${pkg.editionId}.json`);
  writeFileSync(packagePath, pkg.canonicalBytes);

  let embeddingsPath = null;
  if (embeddings && Array.isArray(embeddings.vectors)) {
    const embDir = resolve(repoRoot, 'services/bookstore/data/embeddings');
    mkdirSync(embDir, { recursive: true });
    embeddingsPath = resolve(embDir, `${pkg.editionId}.embeddings.json`);
    writeFileSync(embeddingsPath, `${JSON.stringify(embeddings, null, 2)}\n`, 'utf8');
  }

  return {
    packagePath,
    embeddingsPath,
    sha256: pkg.sha256,
    byteLength: pkg.byteLength,
  };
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
  }

  headers() {
    const h = { 'content-type': 'application/json', accept: 'application/json' };
    if (this.apiKey) h.Authorization = `Bearer ${this.apiKey}`;
    return h;
  }

  async listModels() {
    const res = await this.fetchImpl(`${this.host}/api/tags`, { headers: this.headers() });
    if (!res.ok) throw new Error(`Ollama /api/tags failed (${res.status})`);
    const data = await res.json();
    return (data.models ?? []).map((m) => ({
      name: m.name,
      size: m.size ?? 0,
      modifiedAt: m.modified_at ?? null,
    }));
  }

  async chat({ model, messages, temperature = 0.3 }) {
    if (!model) throw new Error('Ollama chat model name is required');
    const res = await this.fetchImpl(`${this.host}/api/chat`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        options: { temperature },
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Ollama /api/chat failed (${res.status}): ${errText.slice(0, 200)}`);
    }
    const data = await res.json();
    return {
      model: data.model ?? model,
      content: data.message?.content ?? '',
      doneReason: data.done_reason ?? null,
    };
  }

  async embed({ model, inputs }) {
    if (!model) throw new Error('Ollama embedding model name is required');
    const list = Array.isArray(inputs) ? inputs : [inputs];
    const res = await this.fetchImpl(`${this.host}/api/embed`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ model, input: list }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Ollama /api/embed failed (${res.status}): ${errText.slice(0, 200)}`);
    }
    const data = await res.json();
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
