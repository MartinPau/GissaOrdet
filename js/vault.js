/**
 * Krypterat lösenordsvalv för Gissa Ordet.
 *
 * varken lösenordet eller API-nyckeln lagras i klartext i källkoden eller på GitHub.
 * Endast rätt lösenord kan dekryptera AES-256-GCM-valvet via Web Crypto API (PBKDF2-SHA256, 250 000 iterationer).
 */

const ENCRYPTED_VAULT = {
  iterations: 250000,
  salt: "PI91S3jFDr03bkZ+Wwth9Q==",
  iv: "4R6HHiBFQ604B2kk",
  ciphertext: "ITo6F1wb8ph1ZTj/zortNjJmuH5931tNi8SXgxe8tEbeumyKHWP9iZmdGGE4syWuGCHhv1eAse9ZIjA8LRzbQD9ppd4O"
};

const SESSION_UNLOCK_KEY = "gissaordet_unlocked_key_session";

function base64ToBytes(b64) {
  if (typeof atob === "function") {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  return new Uint8Array(Buffer.from(b64, "base64"));
}

/**
 * Försöker låsa upp spelet och dekryptera den inbäddade Gemini API-nyckeln med angivet lösenord.
 * Returnerar den dekrypterade API-nyckeln om lösenordet stämmer, annars kastas ett fel.
 */
export async function unlockVaultWithPassword(password) {
  const cleanPwd = String(password ?? "").trim();
  if (!cleanPwd) {
    throw new Error("Ange lösenordet för att låsa upp spelet.");
  }

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      "Web Crypto kräver HTTPS (t.ex. GitHub Pages) eller localhost. Öppna spelet via https://martinpau.github.io/GissaOrdet/ eller http://localhost:8080."
    );
  }

  const enc = new TextEncoder();
  const salt = base64ToBytes(ENCRYPTED_VAULT.salt);
  const iv = base64ToBytes(ENCRYPTED_VAULT.iv);
  const ciphertext = base64ToBytes(ENCRYPTED_VAULT.ciphertext);

  const baseKey = await subtle.importKey(
    "raw",
    enc.encode(cleanPwd),
    "PBKDF2",
    false,
    ["deriveKey"]
  );

  const aesKey = await subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: ENCRYPTED_VAULT.iterations,
      hash: "SHA-256"
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );

  try {
    const plainBuf = await subtle.decrypt({ name: "AES-GCM", iv }, aesKey, ciphertext);
    const apiKey = new TextDecoder().decode(plainBuf);
    if (!apiKey) throw new Error("Tom nyckel");
    return apiKey;
  } catch (_err) {
    throw new Error("Fel lösenord! Kontrollera stora och små bokstäver.");
  }
}

export function getSessionUnlockedApiKey() {
  try {
    return sessionStorage.getItem(SESSION_UNLOCK_KEY) || null;
  } catch (_e) {
    return null;
  }
}

export function saveSessionUnlockedApiKey(apiKey) {
  try {
    sessionStorage.setItem(SESSION_UNLOCK_KEY, apiKey);
  } catch (_e) {}
}

export function lockSessionVault() {
  try {
    sessionStorage.removeItem(SESSION_UNLOCK_KEY);
  } catch (_e) {}
}
