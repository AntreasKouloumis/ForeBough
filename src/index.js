const COOKIE = "forebough_auth";
const MAX_AGE = 60 * 60 * 24 * 30;

async function tokenFor(password) {
  const data = new TextEncoder().encode("forebough:" + password);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function readCookie(request, name) {
  const header = request.headers.get("Cookie") || "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

function loginPage(wrong) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>ForeBough</title>
<link rel="icon" href="/favicon-32.png" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="/icon.png">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f6f1e9; color: #2b2622; font: 17px/1.5 Georgia, serif; }
  form { background: #fffdf9; border: 1px solid #e4dbcf; border-radius: 14px; padding: 32px 28px; width: min(360px, 90vw); }
  h1 { font-weight: normal; font-size: 1.5rem; margin: 0 0 6px; display: flex; align-items: center; gap: 10px; }
  h1 img { width: 30px; height: 30px; }
  p { margin: 0 0 18px; color: #7a7068; font-size: .95rem; }
  input, button { width: 100%; font: 1rem system-ui, sans-serif; padding: 12px 14px; border-radius: 10px; }
  input { border: 1px solid #e4dbcf; background: #f6f1e9; margin-bottom: 12px; }
  button { border: 0; background: #3d5a4c; color: #fff; font-weight: 600; cursor: pointer; border-radius: 999px; }
  .err { color: #a3402a; }
</style>
</head>
<body>
<form method="post" action="/login">
  <h1><img src="/icon.png" alt="">ForeBough</h1>
  <p class="${wrong ? "err" : ""}">${wrong ? "That password is not right. Try again." : "Enter the password to continue."}</p>
  <input type="password" name="password" autocomplete="current-password" autofocus required>
  <button>Enter</button>
</form>
</body>
</html>`;
  return new Response(html, {
    status: wrong ? 401 : 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// UNLOCK_CODE holds the password visitors need, or OPEN to let everyone in,
// or CLOSED to keep everyone out. LaunchWick's Access button sets it.
function serve(request, env) {
  return env.ASSETS.fetch(request).then((res) => {
    const out = new Response(res.body, res);
    out.headers.set("X-Robots-Tag", "noindex, nofollow");
    out.headers.set("Cache-Control", "no-store");
    return out;
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.protocol === "http:") {
      url.protocol = "https:";
      return Response.redirect(url.toString(), 301);
    }
    if (url.pathname === "/favicon-32.png" || url.pathname === "/icon.png") return env.ASSETS.fetch(request);

    const code = (env.UNLOCK_CODE || "").trim();
    if (code.toUpperCase() === "OPEN") return serve(request, env);
    const closed = !code || code.toUpperCase() === "CLOSED";
    const expected = await tokenFor(code);

    if (url.pathname === "/login" && request.method === "POST") {
      const form = await request.formData();
      const given = await tokenFor(form.get("password") || "");
      if (closed || given !== expected) return loginPage(true);
      return new Response(null, {
        status: 303,
        headers: {
          Location: "/",
          "Set-Cookie": `${COOKIE}=${expected}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`,
        },
      });
    }

    if (closed || readCookie(request, COOKIE) !== expected) return loginPage(false);
    return serve(request, env);
  },
};
