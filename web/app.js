const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`),
  icon = (n) => `<svg aria-hidden="true" viewBox="0 0 24 24">${icons[n]}</svg>`,
  main = $("main"),
  dlg = $("dialog");
let books,
  styles,
  model,
  provider,
  topic = "",
  filter = "All books",
  sort = "Recommended",
  layout = "grid",
  query = "",
  timer;
const book = (i) => books.find((b) => b.id == i),
  available = (b) => Boolean(b.ready || b.pdfs?.length),
  local = () => books.filter((b) => b.ready),
  topics = () => [...new Set(books.flatMap((b) => b.topics))];
const art = {
  16: 16,
  5: 18,
  29: 29,
  47: 47,
  72: 72,
  18: 32,
  12: 12,
  14: 14,
  15: 16,
  19: 33,
  20: 40,
  21: 39,
  22: 22,
  43: 34,
  63: 41,
  117: 117,
  118: 12,
};
const palette = [
  "#233c37",
  "#8b452d",
  "#ede3c6",
  "#273748",
  "#762e25",
  "#ccb887",
  "#302c29",
];

const selected = [
  16, 5, 29, 47, 72, 18, 22, 14, 20, 12, 15, 19, 21, 43, 63, 117, 118,
];
const nav = [
  ["library", "library", "Library"],
  ["graph", "network", "Knowledge map"],
  ["notes", "notebook-pen", "Notebook"],
  ["ask", "sparkles", "Ask library"],
  ["catalog", "layers", "Full catalog"],
  ["short", "bookmark", "Shortlist"],
  ["path", "route", "Reading path"],
];
const route = () => location.hash.slice(1).split("/")[0] || "library";
function toast(msg) {
  $("#toast").innerText = msg;
  $("#toast").className = "show";
  clearTimeout(timer);
  timer = setTimeout(() => ($("#toast").className = ""), 4000);
}
async function api(path, method = "GET", body) {
  const r = await fetch("/api/" + path, {
    method,
    headers: {
      "x-folio": "1",
      ...(body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
    },
    body: body instanceof FormData ? body : JSON.stringify(body),
  });
  if (!r.ok)
    throw Error((await r.json().catch(() => ({}))).detail || "Request failed");
  return r.json();
}
window.onunhandledrejection = (e) => toast(e.reason.message);
async function refresh() {
  ({ books, model, styles, provider } = await api("library"));
}
function link(r, i, s, badge = "") {
  return `<a href="#${r}" class="nav ${r == route() ? "active" : ""}">${icon(i)}${s}${badge ? `<small>${badge}</small>` : ""}</a>`;
}
function shell() {
  $("aside").innerHTML =
    `<a class="brand" href="#library"><svg viewBox="0 0 36 36"><path fill="currentColor" stroke="none" d="M2 8Q10 7 17 14V33Q10 26 2 27ZM34 8Q26 7 19 14V33Q26 26 34 27ZM9 1Q19 3 19 12Q12 7 9 7Z"/></svg>Folio</a>
${nav
  .slice(0, 4)
  .map((a) => link(...a))
  .join("")}
<h5>Curriculum</h5>${nav
      .slice(4)
      .map((a) =>
        link(
          ...a,
          a[0] == "catalog" ? books.length : a[0] == "short" ? 20 : 27,
        ),
      )
      .join("")}
<h5>Topics</h5><div class="topics">${topics()
      .map(
        (t, k) =>
          `<a class="nav ${topic == t ? "active" : ""}" href="#topic/${k}"><i style="background:hsl(${[28, 186, 213, 353, 89, 148, 261][k % 7]} 32% 54%)"></i>${esc(t)}</a>`,
      )
      .join("")}</div>
<button class="status" data-action="settings">${icon("hard-drive")}<span>Local library<small>${model ? esc(model) : "Offline mode"}</small></span>${icon("settings")}</button>`;
  $("header").innerHTML =
    `<button class="mobile" data-action="menu" aria-label="Menu">${icon("menu")}</button><label class="search">${icon("search")}<input type="search" value="${esc(query)}" placeholder="Search books, authors, topics…" aria-label="Search"><kbd>⌘ K</kbd></label><button class="primary" data-action="add">${icon("plus")} Add book</button>`;
  $(".search input").oninput = (e) => {
    query = e.target.value;
    filter = "All books";
    if (!["library", "catalog", "short", "path", "topic"].includes(route())) {
      history.pushState({}, "", "#library");
      topic = "";
      shell();
      $(".search input").focus();
    }
    shelf();
  };
}
function cover(b) {
  let k = selected.indexOf(b.id),
    c = k < 0 ? b.id % 7 : k % 7,
    light = [2, 5].includes(c);
  let title =
    {
      16: "The Problems of Philosophy",
      5: "The Republic",
      29: "On the Origin of Species",
      47: "The Art of War",
      72: "Tao Te Ching",
    }[b.id] || b.title.split(":")[0];
  return `<div class="cover ${art[b.id] ? "" : "plain"}" style="background:${palette[c]};color:${light ? "#332e21" : "#fff2d6"}">${art[b.id] ? `<img alt="" src="/art/${art[b.id]}.jpg" loading="lazy">` : ""}<div class="titleband"><b style="font-size:${title.length > 35 ? 8 : title.length > 21 ? 10 : 12}cqw">${esc(title)}</b><em>${esc(b.author.split(" ·")[0])}</em></div></div>`;
}
function tile(b) {
  return `<a class="tile" href="#book/${b.id}">${cover(b)}<div class="info"><strong>${esc(b.title)}</strong><span>${esc(b.author)}</span>${b.progress ? `<progress max="100" value="${b.progress}"></progress><small>${b.progress}%</small>` : ""}</div></a>`;
}
function row(b, num = "") {
  return `<a href="#book/${b.id}" class="row">${num ? `<small>${num}</small>` : ""}${cover(b)}<div class="grow"><strong>${esc(b.title)}</strong><small>${esc(b.author)} · ${esc(b.topics.join(" / "))}</small></div><small>${b.ready ? (b.progress ? b.progress + "%" : "In library") : b.pdfs ? "PDF scans" : "Needs file"}</small>${icon("chevron-right")}</a>`;
}
function shelf() {
  let r = route(),
    home = r == "library";
  let set = books.filter((b) =>
    home
      ? available(b)
      : r == "short"
        ? b.shortlist
        : r == "path"
          ? b.order
          : r == "topic"
            ? b.topics.includes(topic)
            : true,
  );
  const name = home
    ? "My library"
    : topic || nav.find((n) => n[0] == r)?.[2] || "Catalog";
  let list = set.filter(
    (b) =>
      [b.title, b.author, ...b.topics]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      ({
        Reading: b.progress > 0 && b.progress < 100,
        Finished: b.progress == 100,
        "In library": available(b),
        "Needs file": !available(b),
      }[filter] ??
        true),
  );
  let keys = ["Recommended", "Title", "Author", "Recently read"];
  let priority = (b) =>
    !selected.includes(b.id) ? -1 : selected.indexOf(b.id);
  list.sort((a, b) =>
    sort == "Title"
      ? a.title.localeCompare(b.title)
      : sort == "Author"
        ? a.author.localeCompare(b.author)
        : sort == "Recently read"
          ? (b.touched || 0) - (a.touched || 0)
          : r == "path"
            ? a.order - b.order
            : r == "short"
              ? a.shortlist - b.shortlist
              : home
                ? priority(a) - priority(b)
                : Number(available(b)) - Number(available(a)),
  );
  let last = local()
    .sort((a, b) => b.touched - a.touched)
    .find((b) => b.progress && b.progress < 100);
  main.innerHTML = `<section class="hero"><div><h1>${esc(name)}</h1><p>${set.length} books <s>·</s> ${home ? new Set(set.flatMap((b) => b.topics)).size + " topics" : set.filter(available).length + " in library"}</p></div></section>
${home && last && !query ? `<a class="resume" href="#read/${last.id}/${last.current}/resume">${icon("book-open")} Continue reading <strong>${esc(last.title)}</strong><small>${last.progress}%</small>${icon("arrow-right")}</a>` : ""}
<div class="toolbar"><div class="tabs">${(home ? ["All books", "Reading", "Finished"] : ["All books", "In library", "Needs file"]).map((t) => `<button class="${filter == t ? "chosen" : ""}" data-action="filter" data-value="${t}">${t}</button>`).join("")}</div>
<div class="tools"><label class="sort">${icon("arrow-up-down")}<span>${sort}</span>${icon("chevron-down")}<select aria-label="Sort books">${keys.map((t) => `<option ${t == sort ? "selected" : ""}>${t}</option>`).join("")}</select></label>${home ? `<div class="toggle">${["grid", "list"].map((x, j) => `<button aria-label="${x} view" class="${layout == x ? "on" : ""}" data-action="${x}">${icon(j ? "list" : "layout-grid")}</button>`).join("")}</div>` : ""}</div></div>
${
  list.length
    ? home && layout == "grid"
      ? `<div class="grid">${list.map(tile).join("")}</div>`
      : list
          .map((b) => {
            let stage = [1, 4, 8, 11, 19, 23].indexOf(b.order);
            return (
              (r == "path" && stage >= 0 && sort == "Recommended"
                ? `<h3>Stage ${stage + 1} · ${["Build a global map", "Tools of thought", "Knowledge and reality", "Compare civilizations", "Modern systems", "Nature, life and mind"][stage]}</h3>`
                : "") +
              row(b, r == "path" ? b.order : r == "short" ? b.shortlist : "")
            );
          })
          .join("")
    : `<div class="empty">No books match this view. <a href="#catalog">Browse the full catalog →</a></div>`
}
${home ? "" : `<p><a href="/curriculum" target="_blank">Open original curriculum ↗</a></p>`}`;
  $(".sort select").onchange = (e) => {
    sort = e.target.value;
    shelf();
  };
}
function modal(content) {
  dlg.innerHTML =
    `<button class="close" data-action="close" aria-label="Close">${icon("x")}</button>` +
    content;
  dlg.showModal();
}
function add(i = 0) {
  modal(
    `<h2>Add a book</h2><form><label>Book file<input type="file" name="file" required accept=".pdf,.epub,.txt"></label><label>Match to curriculum<select name="match"><option value="0">New title</option>${books
      .filter((b) => !b.ready)
      .map(
        (b) =>
          `<option value="${b.id}" ${i == b.id ? "selected" : ""}>${esc(b.title)} — ${esc(b.author)}</option>`,
      )
      .join(
        "",
      )}</select></label><div id="meta" ${i ? "hidden" : ""}><label>Title<input name="title" placeholder="Use filename"></label><label>Author<input name="author"></label><label>Topic<input name="topic"></label></div><p>Use a complete, unencrypted PDF, EPUB or TXT you have permission to read. Up to 80 MB.</p><button class="primary">Import and index</button><p id="err"></p></form>`,
  );
  $("form select").onchange = (e) =>
    ($("#meta").hidden = e.target.value != "0");
  $("form").onsubmit = async (ev) => {
    ev.preventDefault();
    let btn = $("form button");
    btn.disabled = true;
    btn.innerText = "Indexing…";
    try {
      let id = await api("import", "POST", new FormData(ev.target));
      await refresh();
      dlg.close();
      go(`book/${id}`);
    } catch (e) {
      $("#err").innerText = e.message;
    } finally {
      btn.disabled = false;
      btn.innerText = "Import and index";
    }
  };
}
function go(path) {
  if (location.hash === "#" + path) render();
  else location.hash = path;
}
function settings() {
  modal(
    `<h2>Local library</h2><p>${local().length} indexed books · ${books.length} catalog entries</p><p>${model ? `Model: ${esc(model)} at ${esc(provider)}. Generating sends source text to this endpoint.` : "You can search, read, highlight and browse saved guides offline. Configure FOLIO_MODEL and restart the server to enable generation. See README.md for local and API options."}</p><p>Imported files, notes, summaries and reading positions are stored in the library folder.</p><a href="/curriculum" target="_blank">Read original curriculum ↗</a>`,
  );
}

const back = `<a class="back" href="#library">${icon("arrow-left")} Library</a>`;
async function detail(b, n = 0) {
  let sections = b.ready ? await api("book/" + b.id) : [],
    chapter = sections[n - 1];
  const pdfLinks = (b.pdfs || [])
    .map(
      (pdf, k) =>
        `<a href="/api/pdf/${b.id}/${k + 1}" target="_blank">PDF · ${esc(pdf.edition)} · ${pdf.pages} pages ${icon("external-link")}</a>`,
    )
    .join("");
  if (b.pdfs && !b.ready) {
    main.innerHTML = `${back}<section class="detail">${cover(b)}<div>
      <h2>${esc(b.title)}</h2><p>${esc(b.author)}</p>
      <small>Scanned volumes · Text search and highlights unavailable</small>
      <div class="actions">${pdfLinks}</div>
      </div></section><h3>Book summary</h3><article>${esc(b.scanGuide)}</article>`;
    return;
  }
  main.innerHTML = `${back}<section class="detail">${cover(b)}<div><h5>${esc(b.topics.join(" · "))}</h5><h2>${esc(b.title)}</h2><p>${esc(b.author)}</p><small>${b.ready ? `${b.words.toLocaleString()} words · ${b.chapters} sections${b.pages ? " · " + b.pages + " pages" : ""}` : "Curriculum entry · File needed"} ${esc(b.edition)}</small><div class="actions">${b.ready ? `<a class="primary" href="#read/${b.id}/${n || b.current}/${n ? "" : "resume"}">${icon("book-open")} ${n ? "Read section" : b.progress ? "Continue reading" : "Read book"}</a><a target="_blank" href="/api/file/${b.id}${chapter?.page ? "#page=" + chapter.page : ""}">Original ${b.file.split(".").pop().toUpperCase()} ${icon("external-link")}</a>` : `<button class="primary" data-action="add" data-value="${b.id}">Add my copy</button>`}${pdfLinks}</div></div></section>
${b.ready ? `<div class="columns"><section><h3>${esc(chapter?.title || "Book summary")}</h3><select aria-label="Summary style" id="style">${styles.map((s) => `<option>${s}</option>`).join("")}</select><div id="summary"></div><div class="tags">${(chapter?.concepts || [...new Set(sections.filter((s) => !/(front matter|preface|endnotes)/i.test(s.title)).flatMap((x) => x.concepts))].slice(0, 6)).map((x) => `<a href="#ask/${x}">${x}</a>`).join("")}</div></section><section><h3>Contents</h3><div class="toc">${[{ n: 0, title: "Book summary" }, ...sections].map((s) => `<a href="#book/${b.id}/${s.n}" class="${n == s.n ? "chosen" : ""}">${esc(s.title)}${icon("chevron-right")}</a>`).join("")}</div></section></div>` : `<h3>Find an edition</h3><p>No verified file is stored for this title. Check the language, translator and completeness before importing.</p>${b.candidates.map((k) => `<a href="https://www.gutenberg.org/ebooks/${k}" target="_blank">Gutenberg candidate #${k} ↗ </a>`).join("")} <a href="https://search.worldcat.org/search?q=${encodeURIComponent(b.title + " " + b.author)}" target="_blank">Search WorldCat ↗</a>`}`;
  if (!b.ready) return;
  let rev = 0;
  async function show(generate = false) {
    let pane = $("#summary"),
      style = $("#style").value,
      k = ++rev;
    pane.innerHTML = generate ? "Generating and caching locally…" : "Loading…";
    try {
      const { origin, body } = await api(
        `summary?book=${b.id}&n=${n}&style=${encodeURIComponent(style)}&generate=${generate}`,
        "POST",
      );
      if (k != rev) return;
      pane.innerHTML = `<h5>${esc(origin)}</h5><article>${esc(body)}</article>${origin == "Selected passages" ? (model ? `<button id="generate" class="primary">Generate with ${esc(model)}</button><p>Uses ${esc(provider)}${n ? "" : " for all sections"}</p>` : `<p>Extracts only. Connect a model or use the reading skill to save this summary.</p>`) : ""}`;
      if (pane.querySelector("#generate"))
        pane.querySelector("#generate").onclick = () => show(true);
    } catch (e) {
      pane.innerText = e.message;
    }
  }
  $("#style").onchange = () => show();
  await show();
}
let cleanup = () => {};
async function reader(b, n, target) {
  const [s, notes, sections] = await Promise.all([
    api(`read/${b.id}/${n}`),
    api("notes"),
    api(`book/${b.id}`),
  ]);
  if (route() != "read") return;
  let marks = notes
      .filter((x) => x.book == b.id && x.n == n)
      .sort((a, b) => a.offset - b.offset),
    cursor = 0,
    html = "";
  for (const m of marks) {
    if (!m.quote || m.offset < cursor) continue;
    html +=
      esc(s.text.slice(cursor, m.offset)) +
      `<mark id="m${m.id}" title="${esc(m.note)}">${esc(m.quote)}</mark>`;
    cursor = m.offset + m.quote.length;
  }
  main.innerHTML = `<div class="reader"><a class="back" href="#book/${b.id}/${n}">${icon("arrow-left")} ${esc(b.title)}</a><div class="readbar">
    <select aria-label="Section">${sections.map((x) => `<option value="${x.n}" ${x.n == n ? "selected" : ""}>${esc(x.title)}</option>`).join("")}</select>
    <div class="jump-controls" role="group" aria-label="Section navigation">
      <button id="jump-top" title="Top of section" aria-label="Top of section">${icon("arrow-up-to-line")}</button>
      <button id="jump-bottom" title="Bottom of section" aria-label="Bottom of section">${icon("arrow-down-to-line")}</button>
    </div>
    <button id="note" title="Select text to highlight, or add a note">${icon("highlighter")} Note</button><button id="size">Aa</button></div><h2>${esc(s.title)}</h2><article id="text">${html + esc(s.text.slice(cursor))}</article><div class="actions">${n > 1 ? `<a href="#read/${b.id}/${n - 1}">← Previous</a>` : ""}<button class="primary" id="next">${n < b.chapters ? "Next section →" : "Finish book"}</button></div></div>`;
  let el = $("#text");
  $(".readbar select").onchange = (e) => go(`read/${b.id}/${e.target.value}`);
  $("#jump-top").onclick = () => scrollTo(0, 0);
  $("#jump-bottom").onclick = () =>
    scrollTo(0, document.documentElement.scrollHeight);
  $("#size").onclick = () => el.classList.toggle("big");
  $("#note").onmousedown = (ev) => ev.preventDefault();
  $("#note").onclick = () => {
    const sel = getSelection(),
      r = sel.rangeCount && sel.getRangeAt(0);
    let quote = "",
      offset = 0;
    if (r && el.contains(r.commonAncestorContainer)) {
      let before = r.cloneRange();
      before.selectNodeContents(el);
      before.setEnd(r.startContainer, r.startOffset);
      offset = before.toString().length;
      quote = r.toString();
    }
    modal(
      `<h2>${quote ? "Save highlight" : "Section note"}</h2>${quote ? `<blockquote>${esc(quote)}</blockquote>` : ""}<form><textarea placeholder="Your thoughts…" ${quote ? "" : "required"}></textarea><button class="primary">Save to notebook</button></form>`,
    );
    $("form").onsubmit = async (ev) => {
      ev.preventDefault();
      await api("notes", "POST", {
        book: b.id,
        n,
        quote,
        offset,
        note: $("textarea").value,
      });
      dlg.close();
      let y = scrollY;
      cleanup();
      await reader(b, n);
      scrollTo(0, y);
      toast("Saved to notebook");
    };
  };
  function send(pos) {
    let p =
      pos ??
      Math.max(
        0,
        Math.min(
          1,
          scrollY / Math.max(1, document.body.scrollHeight - innerHeight),
        ),
      );
    return fetch(`/api/progress?book=${b.id}&n=${n}&position=${p}`, {
      method: "POST",
      headers: { "x-folio": "1" },
      keepalive: true,
    });
  }
  let t;
  function save() {
    clearTimeout(t);
    t = setTimeout(() => send(), 350);
  }
  window.addEventListener("scroll", save);
  cleanup = () => {
    clearTimeout(t);
    window.removeEventListener("scroll", save);
    window.removeEventListener("pagehide", flush);
  };
  function flush() {
    send();
  }
  window.addEventListener("pagehide", flush);
  $("#next").onclick = async () => {
    cleanup();
    await send(1);
    go(n < b.chapters ? `read/${b.id}/${n + 1}` : `book/${b.id}`);
  };
  if (target == "resume")
    scrollTo(0, b.position * (document.body.scrollHeight - innerHeight));
  else if (target?.startsWith("find")) {
    let data = s;
    let idx = data.text.indexOf(sessionStorage.passage || "");
    if (idx >= 0) jump(el, idx);
  } else if (+target) jump(el, +target);
  await send();
}
function jump(el, index) {
  let walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT),
    node;
  while ((node = walker.nextNode())) {
    if (index <= node.length) {
      const r = document.createRange();
      r.setStart(node, index);
      r.collapse(true);
      window.scrollBy(0, r.getBoundingClientRect().top - 170);
      break;
    }
    index -= node.length;
  }
}
async function notebook() {
  let list = await api("notes");
  main.innerHTML =
    `<h1>Notebook</h1><p>${list.length} saved notes and highlights</p>` +
    list
      .map(
        (x) =>
          `<section class="entry"><button class="remove" aria-label="Delete note" data-action="remove" data-value="${x.id}">${icon("trash-2")}</button><a href="#read/${x.book}/${x.n}/${x.offset}">${esc(book(x.book).title)} · §${x.n} ↗</a>${x.quote ? `<blockquote>${esc(x.quote)}</blockquote>` : ""}<p>${esc(x.note)}</p></section>`,
      )
      .join("") +
    (!list.length
      ? `<p>Select text in the reader and choose Note to save a passage here.</p>`
      : "");
}
async function ask(q = "") {
  main.innerHTML = `<h1>Ask library</h1><p>Search passages across ${local().length} books. ${model ? "Answers use " + esc(provider) : "Offline search returns original passages with sources."}</p><form class="actions"><input required placeholder="What is justice?" value="${esc(q)}"><button class="primary">${icon("search")} Search</button></form><div class="tags">${["justice", "nature", "virtue", "knowledge", "religion", "experience"].map((t) => `<a href="#ask/${t}">${t}</a>`).join("")}</div><div id="hits"></div>`;
  async function run(g = false) {
    let pane = $("#hits");
    pane.innerText = "Searching…";
    try {
      let { hits, answer } = await api(
        "ask?generate=" + g + "&q=" + encodeURIComponent($("form input").value),
        "POST",
      );
      pane.innerHTML = answer
        ? `<article>${esc(answer)}</article>`
        : model && hits.length
          ? `<button id="answer" class="primary">Answer with ${esc(model)}</button>`
          : "";
      if ($("#answer")) $("#answer").onclick = () => run(true);
      if (!hits.length) pane.innerText = "No matches. Try another keyword.";
      hits.forEach((x, k) => {
        let a = document.createElement("a");
        a.className = "entry";
        a.href = `#read/${x.book}/${x.n}/find${x.id}`;
        a.onclick = () => (sessionStorage.passage = x.body);
        a.innerHTML = `[${k + 1}] ${esc(x.title)} · ${esc(x.heading)} ↗<blockquote>${esc(x.excerpt)}</blockquote>`;
        pane.append(a);
      });
    } catch (e) {
      pane.innerText = e.message;
    }
  }
  $("form").onsubmit = (ev) => {
    ev.preventDefault();
    run();
  };
  if (q) await run();
}
async function graph(k = 0) {
  let all = topics(),
    name = all[k],
    items = books
      .filter((b) => b.topics.includes(name))
      .sort((a, b) => Number(available(b)) - Number(available(a)));
  let related = [...new Set(items.flatMap((b) => b.topics))].filter(
    (t) => t != name,
  );
  main.innerHTML = `<h1>Knowledge map</h1><p>Follow a topic to a book, or explore the connections below.</p><select aria-label="Topic">${all.map((t, i) => `<option value="${i}" ${k == i ? "selected" : ""}>${esc(t)}</option>`).join("")}</select><div class="map"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${items.map((b, i) => `<line x1="20" y1="50" x2="65" y2="${((i + 0.5) * 100) / items.length}"/>`).join("")}</svg><strong>${esc(name)}</strong><div>${items.map((b) => `<a href="#book/${b.id}">${esc(b.title)} <small>${available(b) ? "Read ↗" : "Needs file"}</small></a>`).join("")}</div></div><h3>${related.length ? "Connected topics" : "Explore another topic"}</h3><div class="tags">${(related.length ? related : all.filter((t) => t != name).slice(0, 6)).map((t) => `<a href="#graph/${all.indexOf(t)}">${esc(t)}</a>`).join("")}</div>`;
  $("main select").onchange = (e) => go("graph/" + e.target.value);
  let group = document.createElement("section");
  main.append(group);
  let connections = new Map();
  for (let b of items.filter((x) => x.ready)) {
    let chapters = await api("book/" + b.id);
    for (let section of chapters) {
      if (/front matter|preface|endnotes/i.test(section.title)) continue;
      for (let term of section.concepts) {
        if (!connections.has(term)) connections.set(term, new Map());
        let links = connections.get(term);
        if (!links.has(b.id)) links.set(b.id, section);
      }
    }
  }
  let shared = [...connections]
    .filter(([, links]) => links.size >= 2)
    .sort((a, b) => b[1].size - a[1].size)
    .slice(0, 10);
  if (shared.length)
    group.innerHTML =
      "<h3>Shared concepts</h3><p>Frequent terms in multiple books. Choose a section to read in context.</p>" +
      shared
        .map(
          ([term, links]) =>
            `<details><summary>${esc(term)} · ${links.size} books</summary>${[...links].map(([id, section]) => `<a class="row" href="#read/${id}/${section.n}">${esc(book(id).title)} · ${esc(section.title)} ↗</a>`).join("")}</details>`,
        )
        .join("");
}
document.onclick = async (e) => {
  if (e.target.closest("aside a")) document.body.classList.remove("open");
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  let { action, value } = btn.dataset;
  if (action == "filter") {
    filter = value;
    shelf();
  }
  if (["grid", "list"].includes(action)) {
    layout = action;
    shelf();
  }
  if (action == "settings") settings();
  if (action == "add") add(+value || 0);
  if (action == "close") dlg.close();
  if (action == "menu") document.body.classList.toggle("open");
  if (action == "remove" && confirm("Delete this saved note?")) {
    await api("notes/" + value, "DELETE");
    notebook();
  }
};
window.onkeydown = (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key == "k") {
    e.preventDefault();
    $(".search input").focus();
  }
};
async function render() {
  cleanup();
  cleanup = () => {};
  dlg.close();
  let [r, i, n, t] = location.hash.substring(1).split("/");
  await refresh();
  topic = r == "topic" ? topics()[+i] : "";
  query = "";
  filter = "All books";
  sort = "Recommended";
  shell();
  scrollTo(0, 0);
  if (r == "book" && book(i)) return detail(book(i), +n || 0);
  if (r == "read" && book(i)?.ready) return reader(book(i), +n || 1, t);
  if (r == "graph") return graph(+i || 0);
  if (r == "notes") return notebook();
  if (r == "ask") return ask(decodeURIComponent(i || ""));
  shelf();
}
window.onhashchange = render;
render();
