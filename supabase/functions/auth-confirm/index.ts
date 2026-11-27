import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const HTML_PAGE = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Email Verified · Aftermove</title>
  <style>
    :root { color-scheme: dark; font-family: "Segoe UI", system-ui, sans-serif; }
    body {
      margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px;
      background: radial-gradient(ellipse at 85% 0, rgba(216,243,106,0.12), transparent 45%), #101719;
      color: #f3f5ef;
    }
    .card {
      max-width: 440px; width: 100%; padding: 28px; border: 1px solid #35443e;
      border-radius: 14px; background: rgba(23,33,29,0.88);
      box-shadow: 0 20px 50px rgba(0,0,0,0.45); text-align: center;
    }
    .logo {
      display: inline-grid; width: 42px; height: 42px; place-items: center;
      border: 1px solid #d8f36a; border-radius: 11px 11px 11px 4px;
      color: #d8f36a; font: 700 24px Georgia, serif; margin-bottom: 14px;
    }
    .pill {
      display: inline-block; padding: 4px 10px; border-radius: 999px;
      background: rgba(124,201,75,0.18); color: #8be05a;
      font-size: 11px; font-weight: 800; letter-spacing: 0.08em;
    }
    h1 { margin: 12px 0 8px; font-size: 24px; letter-spacing: -0.02em; }
    p { margin: 0 0 14px; color: #b8c4bc; font-size: 14px; line-height: 1.55; }
    .hint {
      margin-top: 16px; padding: 12px; border-radius: 8px;
      background: #121a18; border: 1px solid #2e3c36;
      color: #d8f36a; font-size: 12px; font-weight: 600;
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="logo">A</div><br>
    <span class="pill" id="status-pill">✓ EMAIL CONFIRMED</span>
    <h1 id="title">You're verified!</h1>
    <p id="desc">Your Aftermove account is now active. Switch back to your Aftermove extension tab in Chrome — it will sign you in automatically.</p>
    <div class="hint">You can safely close this tab now.</div>
  </main>
  <script>
    const params = new URLSearchParams(location.hash.replace(/^#/, "") || location.search);
    const err = params.get("error_description") || params.get("error");
    if (err) {
      document.getElementById("status-pill").textContent = "LINK EXPIRED OR USED";
      document.getElementById("status-pill").style.color = "#ffb8b0";
      document.getElementById("title").textContent = "Verification link already used or expired";
      document.getElementById("desc").textContent = decodeURIComponent(err.replace(/\\+/g, " "));
    }
  </script>
</body>
</html>`;

Deno.serve((_req: Request) => {
  return new Response(HTML_PAGE, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
});
