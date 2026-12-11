import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type { Express } from "express";

let app: Express;
let server: ReturnType<Express["listen"]>;
let baseUrl = "";
let dataDir = "";
let adminCookie = "";
let adminId = "";

function cookieFrom(response: Response) {
  const header = response.headers.get("set-cookie");
  if (!header) throw new Error("Expected the login response to set a session cookie.");
  return header.split(";")[0];
}

async function request(route: string, init: RequestInit = {}) {
  return fetch(`${baseUrl}${route}`, init);
}

function json(body: unknown, cookie?: string): RequestInit {
  return {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  };
}

describe("Selma blog HTTP API (filesystem isolation)", () => {
  beforeAll(async () => {
    dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "selma-blog-api-test-"));
    process.env.BLOG_STORAGE_DRIVER = "filesystem";
    process.env.BLOG_DATA_DIR = dataDir;
    process.env.BLOG_BOOTSTRAP_USERNAME = "qa_admin";
    process.env.BLOG_BOOTSTRAP_PASSWORD = "OnlyForThisApiTest_8391";
    process.env.BLOG_SESSION_SECRET = "a-test-only-session-secret-that-is-long-enough-8391";
    process.env.BLOG_COOKIE_SECURE = "false";

    ({ default: app } = await import("../../index"));
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    if (server?.listening) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    if (dataDir) await fs.rm(dataDir, { recursive: true, force: true });
  });

  it("uses filesystem mode and does not mount the old tRPC endpoint", async () => {
    const storage = await request("/api/blog/storage");
    expect(storage.status).toBe(200);
    expect(await storage.json()).toMatchObject({ mode: "filesystem", runtime: "server" });

    const oldRoute = await request("/api/trpc");
    expect(oldRoute.status).toBe(404);
  });

  it("bootstraps the account, enforces the first password change, then grants admin access", async () => {
    const anonymous = await request("/api/blog/admin/posts");
    expect(anonymous.status).toBe(401);

    const firstLogin = await request("/api/blog/auth/login", json({ username: "qa_admin", password: "OnlyForThisApiTest_8391" }));
    expect(firstLogin.status).toBe(200);
    const firstLoginBody = await firstLogin.json() as { user: { id: string; mustChangePassword: boolean } };
    adminId = firstLoginBody.user.id;
    expect(firstLoginBody.user.mustChangePassword).toBe(true);
    const firstCookie = cookieFrom(firstLogin);

    const blocked = await request("/api/blog/admin/posts", { headers: { Cookie: firstCookie } });
    expect(blocked.status).toBe(403);
    expect(await blocked.json()).toMatchObject({ error: "password_change_required" });

    const change = await request(`/api/blog/admin/users/${adminId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: firstCookie },
      body: JSON.stringify({ password: "NewTestPassword_8392" }),
    });
    expect(change.status).toBe(200);
    expect(await change.json()).toMatchObject({ loggedOut: true, user: { mustChangePassword: false } });

    const secondLogin = await request("/api/blog/auth/login", json({ username: "qa_admin", password: "NewTestPassword_8392" }));
    expect(secondLogin.status).toBe(200);
    const secondLoginBody = await secondLogin.json() as { user: { id: string; mustChangePassword: boolean } };
    expect(secondLoginBody.user.mustChangePassword).toBe(false);
    adminCookie = cookieFrom(secondLogin);
  });

  it("publishes content, stores contact messages and uploads local image bytes", async () => {
    const postResponse = await request("/api/blog/admin/posts", {
      ...json({ title: "Test yazısı", content: "Bu bir API regresyon testidir.", published: true }, adminCookie),
    });
    expect(postResponse.status).toBe(201);
    const post = await postResponse.json() as { slug: string; published: boolean };
    expect(post.published).toBe(true);

    const publicPost = await request(`/api/blog/posts/${post.slug}`);
    expect(publicPost.status).toBe(200);
    expect(await publicPost.json()).toMatchObject({ slug: post.slug, title: "Test yazısı" });

    const contact = await request("/api/blog/contact", json({ name: "Test ziyaretçisi", email: "visitor@example.test", subject: "Merhaba", message: "Bu mesaj geçici test deposuna yazılır." }));
    expect(contact.status).toBe(201);
    expect(await contact.json()).toMatchObject({ ok: true, web3Forms: false });

    const inbox = await request("/api/blog/admin/messages", { headers: { Cookie: adminCookie } });
    expect(inbox.status).toBe(200);
    expect(await inbox.json()).toEqual(expect.arrayContaining([expect.objectContaining({ email: "visitor@example.test", read: false })]));

    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/dXcAAAAASUVORK5CYII=";
    const upload = await request("/api/blog/admin/upload", json({ filename: "cover.png", mimeType: "image/png", base64: png, purpose: "cover" }, adminCookie));
    expect(upload.status).toBe(201);
    const media = await upload.json() as { filename: string; url: string };
    expect(media.url).toBe(`/api/blog/media/${media.filename}`);
    const uploadedImage = await request(media.url);
    expect(uploadedImage.status).toBe(200);
    expect(uploadedImage.headers.get("content-type")).toContain("image/png");
    expect((await uploadedImage.arrayBuffer()).byteLength).toBeGreaterThan(8);
  });

  it("keeps the Web3Forms key out of reads and response bodies", async () => {
    const secret = "test-only-not-a-real-web3forms-key";
    const save = await request("/api/blog/admin/settings", json({ web3FormsKey: secret }, adminCookie));
    expect(save.status).toBe(200);
    expect(JSON.stringify(await save.json())).not.toContain(secret);

    const read = await request("/api/blog/admin/settings", { headers: { Cookie: adminCookie } });
    expect(read.status).toBe(200);
    const data = await read.json() as Record<string, unknown>;
    expect(data).toEqual({ web3FormsConfigured: true });
    expect(JSON.stringify(data)).not.toContain(secret);
  });
});
