import { describe, expect, it } from "vitest";
import {
  extensionPath,
  isPrerelease,
  labelsFromVersion,
  matchesFilters,
  nativeStatus,
  parseExtensionRef,
  parseVersionId,
  statusFromVersion,
  subjectFromVersion,
  toIso,
  versionReferencesPath,
  versionSubjectId,
  versionsFromReferences,
} from "./index";

const ref = parseExtensionRef("redhat/vscode-yaml");

const config = {
  apiUrl: "https://open-vsx.org/api",
  extension: "redhat/vscode-yaml",
  parsedExtension: ref,
};

const latestDetails = {
  namespace: "redhat",
  name: "vscode-yaml",
  namespaceDisplayName: "Red Hat",
  displayName: "YAML",
  description: "YAML language support",
  version: "1.24.2026052909",
  targetPlatform: "universal",
  timestamp: "2026-05-29T09:15:00.000Z",
  deprecated: false,
  preRelease: false,
  preview: false,
  downloadable: true,
  verified: true,
  downloadCount: 5581682,
  averageRating: 4.5,
  reviewCount: 12,
  license: "MIT",
  homepage: "https://github.com/redhat-developer/vscode-yaml",
  repository: "https://github.com/redhat-developer/vscode-yaml",
  categories: ["Programming Languages"],
  tags: ["yaml", "kubernetes"],
  extensionKind: ["workspace"],
  engines: { vscode: "^1.63.0" },
  files: { download: "https://open-vsx.org/api/redhat/vscode-yaml/1/file/redhat.vscode-yaml.vsix" },
  allVersionsUrl: "https://open-vsx.org/api/redhat/vscode-yaml/versions",
  reviewsUrl: "https://open-vsx.org/api/redhat/vscode-yaml/reviews",
};

const references = {
  offset: 0,
  totalSize: 3,
  versions: [
    {
      url: "https://open-vsx.org/api/redhat/vscode-yaml/universal/1.24.2026052909",
      files: { download: "https://open-vsx.org/api/redhat/vscode-yaml/1.24.2026052909/file/redhat.vscode-yaml.vsix" },
      version: "1.24.2026052909",
      targetPlatform: "universal",
      engines: { vscode: "^1.63.0" },
    },
    {
      url: "https://open-vsx.org/api/redhat/vscode-yaml/universal/1.24.2026052809",
      files: { download: "https://open-vsx.org/api/redhat/vscode-yaml/1.24.2026052809/file/redhat.vscode-yaml.vsix" },
      version: "1.24.2026052809",
      targetPlatform: "universal",
      engines: { vscode: "^1.63.0" },
    },
    {
      url: "https://open-vsx.org/api/redhat/vscode-yaml/universal/1.25.0-beta.1",
      files: { download: "https://open-vsx.org/api/redhat/vscode-yaml/1.25.0-beta.1/file/redhat.vscode-yaml.vsix" },
      version: "1.25.0-beta.1",
      targetPlatform: "universal",
      engines: { vscode: "^1.63.0" },
    },
  ],
};

describe("Open VSX helpers", () => {
  it("parses extension refs and builds API paths", () => {
    expect(parseExtensionRef("redhat.vscode-yaml")).toEqual(ref);
    expect(ref).toEqual({ namespace: "redhat", extension: "vscode-yaml", ref: "redhat/vscode-yaml" });
    expect(extensionPath(ref)).toBe("/redhat/vscode-yaml");
    expect(extensionPath(ref, "universal")).toBe("/redhat/vscode-yaml/universal");
    expect(extensionPath(ref, "universal", "1.24.0")).toBe("/redhat/vscode-yaml/universal/1.24.0");
    expect(versionReferencesPath(ref, "universal", 3, 0)).toBe("/redhat/vscode-yaml/universal/version-references?size=3&offset=0");
    expect(versionSubjectId(ref.ref, "universal", "1.24.0")).toBe("openvsx.version:redhat/vscode-yaml:universal:1.24.0");
    expect(parseVersionId("openvsx.version:redhat/vscode-yaml:universal:1.24.0", "fallback")).toEqual({ extensionRef: "redhat/vscode-yaml", targetPlatform: "universal", version: "1.24.0" });
    expect(parseVersionId("1.24.0", ref.ref)).toEqual({ extensionRef: ref.ref, version: "1.24.0" });
  });
});

describe("Open VSX version mapping", () => {
  it("maps version references to subjects", () => {
    const versions = versionsFromReferences(ref, latestDetails, references);
    const latest = versions[0]!;

    expect(latest.latest).toBe(true);
    expect(nativeStatus(latest)).toBe("latest");
    expect(statusFromVersion(latest)).toBe("done");

    const subject = subjectFromVersion(config, latest);
    expect(subject.id).toBe("openvsx.version:redhat/vscode-yaml:universal:1.24.2026052909");
    expect(subject.kind).toBe("openvsx.version");
    expect(subject.created_at).toBe("2026-05-29T09:15:00.000Z");
    expect(subject.url).toBe("https://open-vsx.org/extension/redhat/vscode-yaml");
    expect(subject.custom?.download_count).toBe(5581682);
  });

  it("maps prerelease, deprecated, and unavailable statuses", () => {
    const versions = versionsFromReferences(ref, latestDetails, references);
    const prerelease = versions.find((item) => item.reference.version === "1.25.0-beta.1")!;
    const deprecated = versionsFromReferences(ref, { ...latestDetails, deprecated: true }, references)[0]!;
    const unavailable = versionsFromReferences(ref, { ...latestDetails, downloadable: false }, references)[0]!;

    expect(isPrerelease(prerelease.reference.version)).toBe(true);
    expect(nativeStatus(prerelease)).toBe("prerelease");
    expect(statusFromVersion(prerelease)).toBe("in-progress");
    expect(nativeStatus(deprecated)).toBe("deprecated");
    expect(statusFromVersion(deprecated)).toBe("cancelled");
    expect(nativeStatus(unavailable)).toBe("unavailable");
    expect(statusFromVersion(unavailable)).toBe("blocked");
  });

  it("filters by env and list parameters", () => {
    const versions = versionsFromReferences(ref, latestDetails, references);
    expect(versions.filter((version) => matchesFilters({ ...config, version: "1.24.2026052909" }, version, {}))).toHaveLength(1);
    expect(versions.filter((version) => matchesFilters({ ...config, query: "kubernetes" }, version, {}))).toHaveLength(3);
    expect(versions.filter((version) => matchesFilters(config, version, { status: ["in-progress"] }))).toHaveLength(1);
    expect(versions.filter((version) => matchesFilters(config, version, { labels_all: ["redhat", "vscode-yaml"] }))).toHaveLength(3);
  });

  it("labels metadata and parses timestamps", () => {
    const latest = versionsFromReferences(ref, latestDetails, references)[0]!;
    expect(labelsFromVersion(latest)).toEqual(["redhat", "vscode-yaml", "1.24.2026052909", "universal", "latest", "MIT", "verified", "Programming Languages", "yaml", "kubernetes", "kind:workspace", "vscode:^1.63.0"]);
    expect(toIso("2026-05-29T09:15:00.000Z")).toBe("2026-05-29T09:15:00.000Z");
  });
});
