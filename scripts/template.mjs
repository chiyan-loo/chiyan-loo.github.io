// HTML shell for generated blog posts. Shares the look of /index.html and /blog/index.html.

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Sticky contents list shown to the left of the post on wide screens. h3s nest under their h2
// and can be expanded/collapsed with the chevron (the script below makes them collapsible;
// without it everything stays open).
const CHEVRON = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4" /></svg>`;

function tocNav(toc) {
  if (!toc || toc.length < 3) return "";
  const groups = [];
  for (const h of toc) {
    if (h.level === 2 || !groups.length) groups.push({ ...h, kids: [] });
    else groups[groups.length - 1].kids.push(h);
  }
  const link = (h) => `<a href="#${esc(h.id)}">${esc(h.text)}</a>`;
  const items = groups.map((g) => {
    if (!g.kids.length) return `          <li>${link(g)}</li>`;
    return `          <li class="has-kids">
            <button class="toc-toggle" type="button" aria-expanded="true" aria-label="Toggle ${esc(g.text)}">${CHEVRON}</button>
            ${link(g)}
            <div class="toc-kids"><ul>
${g.kids.map((k) => `              <li>${link(k)}</li>`).join("\n")}
            </ul></div>
          </li>`;
  });
  return `
      <nav class="toc" aria-label="Contents">
        <ul>
${items.join("\n")}
        </ul>
      </nav>`;
}

export function postPage({ header, title, description, dateISO, dateLabel, body, toc, source }) {
  return `<!doctype html>
<!-- generated from ${source} by scripts/build.mjs; edit the markdown, not this file -->
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="theme-color" content="#1a1a19" media="(prefers-color-scheme: dark)" />
  <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />
  <meta name="color-scheme" content="dark light" />
  <title>${esc(title)} · chiyan loo</title>
  <meta name="description" content="${esc(description || title)}" />
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%23ececec'/%3E%3Ctext x='16' y='16' fill='%230c0c0c' font-family='Helvetica,Arial,sans-serif' font-size='20' font-weight='500' text-anchor='middle' dominant-baseline='central'%3Ec%3C/text%3E%3C/svg%3E" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,300..600;1,6..72,300..600&family=JetBrains+Mono:wght@400;500&display=swap" />
  <link rel="stylesheet" href="/assets/katex/katex.min.css" />
  <link rel="stylesheet" href="/assets/post.css" />
  <script>
    try { var t = localStorage.getItem("theme"); if (t === "light" || t === "dark") document.documentElement.dataset.theme = t; } catch (e) {}
  </script>
</head>
<body>
  <div class="glow" aria-hidden="true"></div>

  <main class="page">
${header}

    <article>
      <header class="post-head">
        <h1>${esc(title)}</h1>
        <time datetime="${dateISO}">${dateLabel}</time>
      </header>
      <div class="post-body">${tocNav(toc)}
        <div class="prose">
${body}
        </div>
      </div>
    </article>

    <p class="back"><a class="link" href="/blog/">&larr; all posts</a></p>
  </main>

  <script>
    // shrink display equations that are wider than the text column so they fit without
    // scrolling (down to 60% size; anything still too wide keeps the horizontal scrollbar)
    (function () {
      var blocks = Array.prototype.slice.call(document.querySelectorAll(".prose .katex-display"));
      if (!blocks.length) return;
      function fit() {
        blocks.forEach(function (el) {
          var k = el.querySelector(".katex");
          if (!k) return;
          k.style.fontSize = "";
          var avail = el.clientWidth, need = el.scrollWidth;
          if (need > avail + 1) k.style.fontSize = Math.max(0.6, (avail / need) * 0.98) * 1.05 + "em";
        });
      }
      var queued = false;
      window.addEventListener("resize", function () { if (!queued) { queued = true; requestAnimationFrame(function () { queued = false; fit(); }); } });
      fit();
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
    })();

    // contents sidebar: highlight the section being read, open its group, and let the
    // chevrons expand/collapse groups (a click overrides the automatic open/close)
    (function () {
      var toc = document.querySelector(".toc");
      if (!toc) return;
      var links = Array.prototype.slice.call(toc.querySelectorAll("a"));
      var groups = Array.prototype.slice.call(toc.querySelectorAll("li.has-kids"));
      var targets = links.map(function (a) { return document.getElementById(a.getAttribute("href").slice(1)); });
      var groupOf = links.map(function (a) { return a.closest(".toc > ul > li"); });
      var activeGroup = null;
      toc.classList.add("is-collapsible");

      function apply() {
        groups.forEach(function (li) {
          var open = li.userOpen === undefined ? li === activeGroup : li.userOpen;
          li.classList.toggle("is-open", open);
          li.querySelector(".toc-toggle").setAttribute("aria-expanded", open ? "true" : "false");
        });
      }
      groups.forEach(function (li) {
        li.querySelector(".toc-toggle").addEventListener("click", function () {
          li.userOpen = !li.classList.contains("is-open");
          apply();
        });
      });

      var queued = false;
      function update() {
        queued = false;
        var current = -1;
        var line = window.innerHeight * 0.3;
        for (var i = 0; i < targets.length; i++) {
          if (targets[i] && targets[i].getBoundingClientRect().top <= line) current = i;
        }
        if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) current = targets.length - 1;
        activeGroup = current >= 0 ? groupOf[current] : null;
        var parentLink = current >= 0 && links[current].closest(".toc-kids") ? activeGroup.querySelector("a") : null;
        links.forEach(function (a, i) {
          if (i === current) a.setAttribute("aria-current", "location"); else a.removeAttribute("aria-current");
          a.classList.toggle("is-parent", a === parentLink);
        });
        apply();
      }
      window.addEventListener("scroll", function () { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
      window.addEventListener("resize", update);
      update();
    })();
  </script>
  <script>
    (function () {
      var root = document.documentElement;
      var mq = window.matchMedia("(prefers-color-scheme: light)");
      document.querySelector(".theme-toggle").addEventListener("click", function () {
        var system = mq.matches ? "light" : "dark";
        var next = (root.dataset.theme || system) === "light" ? "dark" : "light";
        try {
          if (next === system) localStorage.removeItem("theme"); else localStorage.setItem("theme", next);
        } catch (e) {}
        if (next === system) delete root.dataset.theme; else root.dataset.theme = next;
      });
    })();
  </script>
  <!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "8d55351b16b04044b179f3d8c1607729"}'></script><!-- End Cloudflare Web Analytics -->
</body>
</html>
`;
}

export function postListItem({ slug, title, dateISO, dateLabel }) {
  return `      <li><a href="/blog/${slug}/"><span>${esc(title)}</span><time datetime="${dateISO}">${dateLabel}</time></a></li>`;
}
