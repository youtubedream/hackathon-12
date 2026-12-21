// Maintainers only. Never run a PR's build scripts with Cloudflare credentials.
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { previewKey } from "./previews.mjs";

const hash = (data) => createHash("sha256").update(data).digest("hex");
export async function register(number, html, env = process.env, request = fetch) {
  const key = previewKey(number);
  if (!key) throw new Error("PR 番号には 1 以上、9 桁以内の整数を指定してください。");
  const {
    CLOUDFLARE_ACCOUNT_ID: account,
    PR_PREVIEWS_NAMESPACE_ID: namespace,
    CLOUDFLARE_API_TOKEN: token,
  } = env;
  if (![account, namespace].every((id) => /^[0-9a-f]{32}$/i.test(id || "")) || !token)
    throw new Error("CLOUDFLARE_ACCOUNT_ID、PR_PREVIEWS_NAMESPACE_ID、CLOUDFLARE_API_TOKEN が必要です。");
  if (html.byteLength > 25 * 1024 * 1024) throw new Error("HTML は 25 MiB 以下にしてください。");
  const source = new TextDecoder("utf-8", { fatal: true }).decode(html);
  if (!/^\s*(?:<!doctype\s+html\s*>\s*)?<html(?:\s|>)/i.test(source) || !/<\/html\s*>/i.test(source))
    throw new Error("1 ファイルにまとめた UTF-8 の HTML を指定してください。");
  const target =
    "https://api.cloudflare.com/client/v4/accounts/" +
    account +
    "/storage/kv/namespaces/" +
    namespace +
    "/values/" +
    encodeURIComponent(key);
  const headers = { Authorization: "Bearer " + token };
  const response = await request(target, {
    method: "PUT",
    redirect: "error",
    headers: { ...headers, "Content-Type": "application/octet-stream" },
    body: html,
  });
  if (!response.ok || !(await response.json()).success)
    throw new Error("登録に失敗しました。HTTP " + response.status);
  const result = await request(target, { headers, redirect: "error" });
  if (!result.ok || hash(Buffer.from(await result.arrayBuffer())) !== hash(html))
    throw new Error("保存後の内容を確認できませんでした。KV の反映を待ってから再確認してください。");
  return { key, sha256: hash(html), url: "https://hackathon-12.rumiporu.workers.dev/?pr=" + number };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [number, file, extra] = process.argv.slice(2);
    if (!file || extra || !previewKey(number))
      throw new Error("node cloudflare/register.mjs <PR番号> <HTMLファイル>");
    const result = await register(number, await readFile(file));
    console.log(result.url + "\nSHA-256 " + result.sha256);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
