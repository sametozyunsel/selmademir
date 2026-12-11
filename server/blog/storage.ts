import fs from "node:fs/promises";
import path from "node:path";
import { seedEvents, seedPosts } from "./seed";
import type { BlogEvent, BlogPost, BlogSettings, ContactMessage, AdminUser } from "../../shared/blog";

export type CollectionName = "posts" | "events" | "messages" | "users" | "settings";
export type StoredUser = AdminUser & { passwordHash: string; sessionVersion: number };

const DATA_FILES: Record<CollectionName, string> = {
  posts: "data/posts.json",
  events: "data/events.json",
  messages: "data/messages.json",
  users: "data/users.json",
  settings: "data/settings.json",
};
const defaults: Record<CollectionName, unknown> = {
  posts: seedPosts,
  events: seedEvents,
  messages: [],
  users: [],
  settings: { web3FormsKey: "" },
};

export class StorageConfigurationError extends Error {
  constructor(message = "Kalıcı depolama ayarı tamamlanmamış.") {
    super(message);
    this.name = "StorageConfigurationError";
  }
}

export function storageMode(): "filesystem" | "github" {
  const configured = process.env.BLOG_STORAGE_DRIVER;
  if (configured === "github" || configured === "filesystem") return configured;
  if (process.env.NODE_ENV === "production") {
    throw new StorageConfigurationError("Vercel için BLOG_STORAGE_DRIVER=github ve GitHub veri deposu ayarları gerekli. Geçici dosya sistemi kalıcı kayıt için kullanılmıyor.");
  }
  return "filesystem";
}

function githubConfig() {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  const branch = process.env.GITHUB_DATA_BRANCH || "site-data";
  if (!token || !repo || !/^[^/]+\/[^/]+$/.test(repo)) {
    throw new StorageConfigurationError("GitHub veri deposu ayarları eksik: GITHUB_TOKEN, GITHUB_REPOSITORY=owner/repo ve GITHUB_DATA_BRANCH gerekli.");
  }
  return { token, repo, branch };
}

async function githubRequest(endpoint: string, init: RequestInit = {}) {
  const { token } = githubConfig();
  const response = await fetch(`https://api.github.com${endpoint}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  return response;
}

async function ensureDataBranch() {
  const { repo, branch } = githubConfig();
  const branchPath = `/repos/${repo}/branches/${encodeURIComponent(branch)}`;
  const existing = await githubRequest(branchPath);
  if (existing.ok) return;
  if (existing.status !== 404) throw new Error(`GitHub branch check failed (${existing.status}).`);

  const repoResponse = await githubRequest(`/repos/${repo}`);
  if (!repoResponse.ok) throw new Error(`GitHub repository could not be read (${repoResponse.status}).`);
  const repoInfo = await repoResponse.json() as { default_branch: string };
  const sourceResponse = await githubRequest(`/repos/${repo}/branches/${encodeURIComponent(repoInfo.default_branch)}`);
  if (!sourceResponse.ok) throw new Error(`GitHub default branch could not be read (${sourceResponse.status}).`);
  const source = await sourceResponse.json() as { commit: { sha: string } };
  const create = await githubRequest(`/repos/${repo}/git/refs`, {
    method: "POST",
    body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: source.commit.sha }),
  });
  if (!create.ok && create.status !== 422) throw new Error(`GitHub data branch creation failed (${create.status}).`);
}

async function getGithubFile(filePath: string, raw = false): Promise<{ body: Buffer; sha: string | null } | null> {
  await ensureDataBranch();
  const { repo, branch } = githubConfig();
  const endpoint = `/repos/${repo}/contents/${filePath.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(branch)}`;
  const response = await githubRequest(endpoint, {
    headers: raw ? { Accept: "application/vnd.github.raw" } : {},
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub file read failed (${response.status}).`);
  if (raw) return { body: Buffer.from(await response.arrayBuffer()), sha: null };
  const file = await response.json() as { content: string; encoding: string; sha: string };
  const body = file.encoding === "base64"
    ? Buffer.from(file.content.replace(/\n/g, ""), "base64")
    : Buffer.from(file.content, "utf8");
  return { body, sha: file.sha };
}

async function putGithubFile(filePath: string, body: Buffer, message: string) {
  await ensureDataBranch();
  const { repo, branch } = githubConfig();
  const endpoint = `/repos/${repo}/contents/${filePath.split("/").map(encodeURIComponent).join("/")}`;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await getGithubFile(filePath);
    const response = await githubRequest(endpoint, {
      method: "PUT",
      body: JSON.stringify({
        message,
        content: body.toString("base64"),
        branch,
        ...(current?.sha ? { sha: current.sha } : {}),
      }),
    });
    if (response.ok) return;
    if (response.status !== 409 && response.status !== 422) {
      throw new Error(`GitHub file write failed (${response.status}).`);
    }
  }
  throw new Error("GitHub data was updated concurrently; refresh the page and try again.");
}

async function compareAndSwapGithubFile(filePath: string, body: Buffer, message: string, expectedSha: string | null) {
  await ensureDataBranch();
  const { repo, branch } = githubConfig();
  const endpoint = `/repos/${repo}/contents/${filePath.split("/").map(encodeURIComponent).join("/")}`;
  const response = await githubRequest(endpoint, {
    method: "PUT",
    body: JSON.stringify({ message, content: body.toString("base64"), branch, ...(expectedSha ? { sha: expectedSha } : {}) }),
  });
  if (response.status === 409 || response.status === 422) return false;
  if (!response.ok) throw new Error(`GitHub file write failed (${response.status}).`);
  return true;
}

const localLocks = new Map<string, Promise<unknown>>();
async function withLocalLock<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = localLocks.get(key) || Promise.resolve();
  const current = previous.catch(() => undefined).then(task);
  localLocks.set(key, current);
  try { return await current; }
  finally { if (localLocks.get(key) === current) localLocks.delete(key); }
}

function localFile(relativePath: string) {
  const root = process.env.BLOG_DATA_DIR || path.resolve(process.cwd(), "data", "runtime");
  const resolved = path.resolve(root, relativePath);
  if (!resolved.startsWith(`${path.resolve(root)}${path.sep}`)) throw new Error("Invalid local data path.");
  return resolved;
}

export async function readCollection<T>(name: CollectionName): Promise<T> {
  const fallback = defaults[name] as T;
  if (storageMode() === "github") {
    const file = await getGithubFile(DATA_FILES[name]);
    if (!file) return structuredClone(fallback);
    try { return JSON.parse(file.body.toString("utf8")) as T; }
    catch { throw new Error(`GitHub data file ${DATA_FILES[name]} is not valid JSON.`); }
  }
  try {
    const body = await fs.readFile(localFile(DATA_FILES[name]), "utf8");
    return JSON.parse(body) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return structuredClone(fallback);
    throw error;
  }
}

export async function writeCollection<T>(name: CollectionName, value: T): Promise<void> {
  const body = Buffer.from(`${JSON.stringify(value, null, 2)}\n`, "utf8");
  if (storageMode() === "github") {
    await putGithubFile(DATA_FILES[name], body, `Update ${name} from Selma Demir Blog`);
    return;
  }
  await withLocalLock(name, async () => {
    const target = localFile(DATA_FILES[name]);
    await fs.mkdir(path.dirname(target), { recursive: true });
    const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(temp, body, { mode: 0o600 });
    await fs.rename(temp, target);
  });
}

export async function mutateCollection<T, R>(name: CollectionName, mutate: (current: T) => { value: T; result: R }): Promise<R> {
  return withLocalLock(`mutation:${name}`, async () => {
    if (storageMode() === "github") {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const file = await getGithubFile(DATA_FILES[name]);
        let current: T;
        try { current = file ? JSON.parse(file.body.toString("utf8")) as T : structuredClone(defaults[name] as T); }
        catch { throw new Error(`GitHub data file ${DATA_FILES[name]} is not valid JSON.`); }
        const next = mutate(current);
        const body = Buffer.from(`${JSON.stringify(next.value, null, 2)}\n`, "utf8");
        if (await compareAndSwapGithubFile(DATA_FILES[name], body, `Update ${name} from Selma Demir Blog`, file?.sha || null)) return next.result;
      }
      throw new Error("GitHub data changed repeatedly; refresh the page and try again.");
    }
    const current = await readCollection<T>(name);
    const next = mutate(current);
    await writeCollection(name, next.value);
    return next.result;
  });
}

export async function writeMedia(filename: string, mimeType: string, bytes: Buffer) {
  if (!/^[a-zA-Z0-9._-]{1,120}$/.test(filename) || filename.includes("..")) throw new Error("Invalid media filename.");
  if (storageMode() === "github") {
    await putGithubFile(`uploads/${filename}`, bytes, `Upload image ${filename}`);
    return;
  }
  const target = localFile(path.join("uploads", filename));
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, bytes, { flag: "wx", mode: 0o644 });
}

export async function readMedia(filename: string) {
  if (!/^[a-zA-Z0-9._-]{1,120}$/.test(filename) || filename.includes("..")) return null;
  if (storageMode() === "github") {
    const result = await getGithubFile(`uploads/${filename}`, true);
    return result ? result.body : null;
  }
  try { return await fs.readFile(localFile(path.join("uploads", filename))); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
}

export function isPublicPost(post: BlogPost) { return post.published; }
export function isPublicEvent(event: BlogEvent) { return event.published; }
export type { BlogEvent, BlogPost, BlogSettings, ContactMessage };
