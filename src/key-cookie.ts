import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

export const KEY_COOKIE = "openrouter_key";

export const KEY_COOKIE_OPTIONS = {
  httpOnly: true, // page scripts can't read it
  sameSite: "strict", // other sites can't make the browser send it
  secure: process.env.NODE_ENV === "production", // HTTPS only
  path: "/",
  maxAge: 7 * 24 * 60 * 60,
} as const;

function secret() {
  const value = process.env.KEY_COOKIE_SECRET;
  if (!value) throw new Error("KEY_COOKIE_SECRET is not set");
  return createHash("sha256").update(value).digest();
}

/** Encrypts the key, so the cookie is useless without our server's secret. */
export function sealKey(apiKey: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret(), iv);
  const sealed = Buffer.concat([cipher.update(apiKey, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64url");
}

/** The key from the cookie, or null if there is none or it was changed. */
export function unsealKey(cookie: string | undefined): string | null {
  if (!cookie) return null;
  const key = secret();
  try {
    const bytes = Buffer.from(cookie, "base64url");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      bytes.subarray(0, 12),
      { authTagLength: 16 }
    );
    decipher.setAuthTag(bytes.subarray(12, 28));
    return (
      decipher.update(bytes.subarray(28), undefined, "utf8") +
      decipher.final("utf8")
    );
  } catch {
    return null;
  }
}
