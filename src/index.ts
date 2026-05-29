import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-openvsx-versions";
const VERSION = "0.1.0";
const SUBJECT_KIND = "openvsx.version";

interface Config {
  apiUrl: string;
  extension: string;
  parsedExtension: OpenVsxExtensionRef;
  targetPlatform?: string;
  version?: string;
  query?: string;
}

interface OpenVsxExtensionRef {
  namespace: string;
  extension: string;
  ref: string;
}

interface OpenVsxVersionReference {
  url?: string;
  files?: Record<string, string>;
  version: string;
  targetPlatform?: string;
  engines?: Record<string, string>;
}

interface OpenVsxVersionReferencesResponse {
  offset?: number;
  totalSize?: number;
  versions?: OpenVsxVersionReference[];
}

interface OpenVsxExtension {
  namespace?: string;
  name?: string;
  namespaceDisplayName?: string;
  namespaceUrl?: string;
  displayName?: string;
  description?: string;
  version?: string;
  versionAlias?: string[];
  targetPlatform?: string;
  timestamp?: string;
  deprecated?: boolean;
  preRelease?: boolean;
  preview?: boolean;
  downloadable?: boolean;
  verified?: boolean;
  unrelatedPublisher?: boolean;
  downloadCount?: number;
  averageRating?: number;
  reviewCount?: number;
  license?: string;
  homepage?: string;
  repository?: string;
  bugs?: string;
  sponsorLink?: string;
  categories?: string[];
  tags?: string[];
  extensionKind?: string[];
  localizedLanguages?: string[];
  bundledExtensions?: string[];
  dependencies?: Record<string, string>;
  engines?: Record<string, string>;
  files?: Record<string, string>;
  allVersions?: Record<string, string>;
  allVersionsUrl?: string;
  reviewsUrl?: string;
  publishedBy?: Record<string, unknown>;
  namespaceAccess?: string;
}

interface OpenVsxVersion {
  ref: OpenVsxExtensionRef;
  reference: OpenVsxVersionReference;
  latestDetails: OpenVsxExtension;
  details?: OpenVsxExtension;
  latest: boolean;
}

interface ListResult {
  versions: OpenVsxVersion[];
  next_cursor: string | null;
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function parseExtensionRef(raw: string): OpenVsxExtensionRef {
  const normalized = raw.includes("/") ? raw : raw.replace(".", "/");
  const parts = normalized.split("/").map((part) => part.trim()).filter(Boolean);
  if (parts.length !== 2) throw new Error("OPENVSX_EXTENSION must be namespace/extension or namespace.extension");
  const [namespace, extension] = parts;
  if (!namespace || !extension) throw new Error("OPENVSX_EXTENSION must be namespace/extension or namespace.extension");
  return { namespace, extension, ref: `${namespace}/${extension}` };
}

function readConfig(): Config {
  const extension = optionalEnv("OPENVSX_EXTENSION");
  if (!extension) throw new Error("OPENVSX_EXTENSION is required");
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("OPENVSX_API_URL"), "https://open-vsx.org/api"),
    extension,
    parsedExtension: parseExtensionRef(extension),
    targetPlatform: optionalEnv("OPENVSX_TARGET_PLATFORM"),
    version: optionalEnv("OPENVSX_VERSION"),
    query: optionalEnv("OPENVSX_QUERY"),
  };
}

function encodePathSegment(value: string): string {
  return encodeURIComponent(value);
}

function extensionPath(ref: OpenVsxExtensionRef, targetPlatform?: string, version?: string): string {
  const base = `/${encodePathSegment(ref.namespace)}/${encodePathSegment(ref.extension)}`;
  if (targetPlatform && version) return `${base}/${encodePathSegment(targetPlatform)}/${encodePathSegment(version)}`;
  if (targetPlatform) return `${base}/${encodePathSegment(targetPlatform)}`;
  if (version) return `${base}/${encodePathSegment(version)}`;
  return base;
}

function versionReferencesPath(ref: OpenVsxExtensionRef, targetPlatform?: string, size = 100, offset = 0): string {
  const suffix = targetPlatform ? `${encodePathSegment(targetPlatform)}/version-references` : "version-references";
  return `/${encodePathSegment(ref.namespace)}/${encodePathSegment(ref.extension)}/${suffix}?size=${size}&offset=${offset}`;
}

function versionSubjectId(extensionRef: string, targetPlatform: string | undefined, version: string): string {
  return `${SUBJECT_KIND}:${extensionRef}:${targetPlatform ?? "any"}:${version}`;
}

function parseVersionId(id: string, fallbackExtensionRef: string): { extensionRef: string; targetPlatform?: string; version: string } {
  if (!id.startsWith(`${SUBJECT_KIND}:`)) {
    if (id.trim()) return { extensionRef: fallbackExtensionRef, version: id.trim() };
    throw new Error(`expected id '${SUBJECT_KIND}:<namespace/extension>:<target-platform>:<version>', got '${id}'`);
  }
  const rest = id.slice(`${SUBJECT_KIND}:`.length);
  const versionSplit = rest.lastIndexOf(":");
  if (versionSplit < 1 || versionSplit === rest.length - 1) throw new Error(`expected id '${SUBJECT_KIND}:<namespace/extension>:<target-platform>:<version>', got '${id}'`);
  const beforeVersion = rest.slice(0, versionSplit);
  const platformSplit = beforeVersion.lastIndexOf(":");
  if (platformSplit < 1 || platformSplit === beforeVersion.length - 1) {
    return { extensionRef: beforeVersion, version: rest.slice(versionSplit + 1) };
  }
  const platform = beforeVersion.slice(platformSplit + 1);
  return { extensionRef: beforeVersion.slice(0, platformSplit), targetPlatform: platform === "any" ? undefined : platform, version: rest.slice(versionSplit + 1) };
}

function toIso(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const millis = Date.parse(value);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : undefined;
}

function isPrerelease(version: string): boolean {
  return /-[0-9A-Za-z.-]+$/.test(version);
}

function versionsFromReferences(ref: OpenVsxExtensionRef, latestDetails: OpenVsxExtension, response: OpenVsxVersionReferencesResponse): OpenVsxVersion[] {
  const references = response.versions ?? [];
  const latestVersion = latestDetails.version ?? references[0]?.version;
  const latestTarget = latestDetails.targetPlatform;
  return references.map((reference) => ({
    ref,
    reference,
    latestDetails,
    details: reference.version === latestVersion && (!latestTarget || latestTarget === reference.targetPlatform) ? latestDetails : undefined,
    latest: reference.version === latestVersion && (!latestTarget || latestTarget === reference.targetPlatform),
  }));
}

function nativeStatus(item: OpenVsxVersion): string {
  const details = item.details ?? item.latestDetails;
  if (details.deprecated) return "deprecated";
  if (details.downloadable === false) return "unavailable";
  if (details.preRelease || isPrerelease(item.reference.version)) return "prerelease";
  if (item.latest) return "latest";
  return "released";
}

function statusFromVersion(item: OpenVsxVersion): SubjectStatus {
  const status = nativeStatus(item);
  if (status === "deprecated") return "cancelled";
  if (status === "unavailable") return "blocked";
  if (status === "prerelease") return "in-progress";
  return "done";
}

function priorityFromVersion(item: OpenVsxVersion): number | undefined {
  const status = nativeStatus(item);
  if (status === "deprecated") return 1;
  if (status === "unavailable" || status === "prerelease") return 2;
  if (status === "latest") return 5;
  if (status === "released") return 4;
  return undefined;
}

function labelsFromVersion(item: OpenVsxVersion): string[] {
  const details = item.details ?? item.latestDetails;
  const labels = new Set<string>([item.ref.namespace, item.ref.extension, item.reference.version, item.reference.targetPlatform ?? "universal", nativeStatus(item)]);
  if (details.license) labels.add(details.license);
  if (details.verified) labels.add("verified");
  if (details.preRelease) labels.add("pre-release");
  for (const category of details.categories ?? []) labels.add(category);
  for (const tag of details.tags ?? []) labels.add(tag);
  for (const kind of details.extensionKind ?? []) labels.add(`kind:${kind}`);
  for (const [engine, range] of Object.entries(item.reference.engines ?? details.engines ?? {})) labels.add(`${engine}:${range}`);
  return [...labels];
}

function openVsxUrl(item: OpenVsxVersion): string {
  return `https://open-vsx.org/extension/${encodeURIComponent(item.ref.namespace)}/${encodeURIComponent(item.ref.extension)}`;
}

function subjectFromVersion(_config: Config, item: OpenVsxVersion, fetchedAt = new Date().toISOString()): Subject {
  const details = item.details ?? item.latestDetails;
  const timestamp = toIso(details.timestamp) ?? fetchedAt;
  return {
    id: versionSubjectId(item.ref.ref, item.reference.targetPlatform, item.reference.version),
    kind: SUBJECT_KIND,
    title: `Open VSX extension ${item.ref.namespace}.${item.ref.extension} ${item.reference.version}`,
    description: details.description ?? `Open VSX extension metadata for ${item.ref.ref} ${item.reference.version}`,
    status: statusFromVersion(item),
    created_at: timestamp,
    updated_at: timestamp,
    labels: labelsFromVersion(item),
    assignee: undefined,
    url: openVsxUrl(item),
    native_status: nativeStatus(item),
    priority: priorityFromVersion(item),
    custom: {
      extension_ref: item.ref.ref,
      namespace: item.ref.namespace,
      extension: item.ref.extension,
      display_name: details.displayName,
      namespace_display_name: details.namespaceDisplayName,
      namespace_url: details.namespaceUrl,
      version: item.reference.version,
      version_alias: details.versionAlias ?? [],
      target_platform: item.reference.targetPlatform,
      latest: item.latest,
      timestamp: details.timestamp,
      deprecated: Boolean(details.deprecated),
      prerelease: Boolean(details.preRelease || isPrerelease(item.reference.version)),
      preview: Boolean(details.preview),
      downloadable: details.downloadable,
      verified: Boolean(details.verified),
      unrelated_publisher: Boolean(details.unrelatedPublisher),
      download_count: details.downloadCount,
      average_rating: details.averageRating,
      review_count: details.reviewCount,
      license: details.license,
      homepage: details.homepage,
      repository: details.repository,
      bugs: details.bugs,
      sponsor_link: details.sponsorLink,
      categories: details.categories ?? [],
      tags: details.tags ?? [],
      extension_kind: details.extensionKind ?? [],
      localized_languages: details.localizedLanguages ?? [],
      bundled_extensions: details.bundledExtensions ?? [],
      dependencies: details.dependencies,
      engines: item.reference.engines ?? details.engines,
      files: item.reference.files ?? details.files,
      all_versions_url: details.allVersionsUrl,
      reviews_url: details.reviewsUrl,
      published_by: details.publishedBy,
      namespace_access: details.namespaceAccess,
      reference_url: item.reference.url,
    },
  };
}

function matchesFilters(config: Config, item: OpenVsxVersion, params: SubjectListParams): boolean {
  const subject = subjectFromVersion(config, item);
  if (config.version && item.reference.version !== config.version) return false;
  if (config.query) {
    const needle = config.query.toLowerCase();
    const haystack = `${subject.title} ${subject.description ?? ""} ${(subject.labels ?? []).join(" ")}`.toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

class OpenVsxVersionsClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string): Promise<T> {
    const headers = new Headers();
    headers.set("Accept", "application/json");
    headers.set("User-Agent", `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME})`);
    const response = await fetch(`${this.config.apiUrl}${path}`, { headers });
    const text = await response.text();
    if (!response.ok) throw new Error(`Open VSX API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async latest(ref = this.config.parsedExtension, targetPlatform = this.config.targetPlatform): Promise<OpenVsxExtension> {
    return this.requestJson<OpenVsxExtension>(extensionPath(ref, targetPlatform));
  }

  async references(ref = this.config.parsedExtension, targetPlatform = this.config.targetPlatform): Promise<OpenVsxVersionReferencesResponse> {
    return this.requestJson<OpenVsxVersionReferencesResponse>(versionReferencesPath(ref, targetPlatform));
  }

  async list(): Promise<ListResult> {
    const [latestDetails, references] = await Promise.all([this.latest(), this.references()]);
    return { versions: versionsFromReferences(this.config.parsedExtension, latestDetails, references), next_cursor: null };
  }

  async get(ref: OpenVsxExtensionRef, version: string, targetPlatform = this.config.targetPlatform): Promise<OpenVsxVersion> {
    const details = await this.requestJson<OpenVsxExtension>(extensionPath(ref, targetPlatform, version));
    const reference: OpenVsxVersionReference = {
      url: extensionPath(ref, targetPlatform, version),
      files: details.files,
      version: details.version ?? version,
      targetPlatform: details.targetPlatform ?? targetPlatform,
      engines: details.engines,
    };
    return { ref, reference, latestDetails: details, details, latest: false };
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: OpenVsxVersionsClient; config: Config } | null = null;
  const runtime = (): { client: OpenVsxVersionsClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new OpenVsxVersionsClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const result = await client.list();
      return {
        subjects: result.versions.filter((version) => matchesFilters(config, version, params)).map((version) => subjectFromVersion(config, version)),
        next_cursor: result.next_cursor,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      const parsed = parseVersionId(params.id, config.parsedExtension.ref);
      return subjectFromVersion(config, await client.get(parseExtensionRef(parsed.extensionRef), parsed.version, parsed.targetPlatform ?? config.targetPlatform));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["released", "latest", "prerelease", "deprecated", "unavailable"],
        status_dispatch_hints: [
          { native_status: "released", status: "done" },
          { native_status: "latest", status: "done" },
          { native_status: "prerelease", status: "in-progress" },
          { native_status: "deprecated", status: "cancelled" },
          { native_status: "unavailable", status: "blocked" },
        ],
        custom_fields: ["extension_ref", "namespace", "extension", "display_name", "namespace_display_name", "namespace_url", "version", "version_alias", "target_platform", "latest", "timestamp", "deprecated", "prerelease", "preview", "downloadable", "verified", "unrelated_publisher", "download_count", "average_rating", "review_count", "license", "homepage", "repository", "bugs", "sponsor_link", "categories", "tags", "extension_kind", "localized_languages", "bundled_extensions", "dependencies", "engines", "files", "all_versions_url", "reviews_url", "published_by", "namespace_access", "reference_url"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export { OpenVsxVersionsClient, extensionPath, isPrerelease, labelsFromVersion, matchesFilters, nativeStatus, parseExtensionRef, parseVersionId, priorityFromVersion, statusFromVersion, subjectFromVersion, toIso, versionReferencesPath, versionSubjectId, versionsFromReferences };

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "Open VSX extension versions subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "OPENVSX_EXTENSION", description: "Open VSX extension, shaped as namespace/extension or namespace.extension.", required: true },
    { name: "OPENVSX_API_URL", description: "Optional Open VSX API base URL. Defaults to https://open-vsx.org/api.", required: false },
    { name: "OPENVSX_TARGET_PLATFORM", description: "Optional Open VSX target platform filter such as universal, linux-x64, darwin-arm64, or web.", required: false },
    { name: "OPENVSX_VERSION", description: "Optional local extension version filter.", required: false },
    { name: "OPENVSX_QUERY", description: "Optional local text query applied to list calls.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
