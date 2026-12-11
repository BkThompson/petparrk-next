// lib/googleSheetsAuth.js
//
// Reads Google Sheets as a service account, so the call sheets can stay
// private (General access: Restricted) and be shared with one robot address
// instead of "anyone with the link".
//
// Setup (once):
//   1. Google Cloud console → the project that holds GOOGLE_PLACES_API_KEY →
//      APIs & Services → enable "Google Sheets API".
//   2. IAM & Admin → Service Accounts → Create service account (no roles
//      needed) → Keys → Add key → JSON. A .json file downloads.
//   3. Vercel → Settings → Environment Variables, Production and Preview:
//        GOOGLE_SERVICE_ACCOUNT_EMAIL        = "client_email" from the file
//        GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY  = "private_key" from the file,
//          pasted whole, including the BEGIN/END lines. The \n sequences in
//          the JSON are fine as they are; they're converted below.
//      Then redeploy.
//   4. Share each call sheet with GOOGLE_SERVICE_ACCOUNT_EMAIL as Viewer.
//
// If the two variables aren't set, callers fall back to the old API-key read
// (which only works on sheets shared "anyone with the link"), so deploying
// this before the setup is done changes nothing.
//
// No new npm packages: the JWT is signed with Node's built-in crypto.

import crypto from "node:crypto";

const SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

let cached = null; // { token, expiresAt }

function credentials() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  let key = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
  if (!email || !key) return null;
  // Vercel stores the pasted value literally, so "\n" arrives as two
  // characters. Turn them back into line breaks, and drop wrapping quotes
  // if the whole JSON value was pasted with them.
  key = key.trim().replace(/^"|"$/g, "").replace(/\\n/g, "\n");
  return { email: email.trim(), key };
}

export function hasServiceAccount() {
  return credentials() !== null;
}

function base64url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=+$/, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

export async function getSheetsAccessToken() {
  const creds = credentials();
  if (!creds) return null;

  // Reuse a token until a minute before it expires.
  if (cached && cached.expiresAt - 60_000 > Date.now()) return cached.token;

  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(
    JSON.stringify({
      iss: creds.email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600,
    }),
  );
  const unsigned = `${header}.${claims}`;
  let signature;
  try {
    signature = crypto
      .createSign("RSA-SHA256")
      .update(unsigned)
      .sign(creds.key)
      .toString("base64")
      .replace(/=+$/, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
  } catch (e) {
    throw new Error(
      `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY could not be read (${e.message}). ` +
        "Paste the whole private_key value from the JSON file, including the BEGIN and END lines.",
    );
  }

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(
      `Google sign-in for the service account failed: ${data.error_description || data.error || res.status}`,
    );
  }
  cached = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
  };
  return cached.token;
}
