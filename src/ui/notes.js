// Notes window: shows a text or Markdown file. The window is content-protected, so it never gets into the video.
(() => {
  const api = window.bubblecast;
  const $ = (id) => document.getElementById(id);
  let lang = "";
  let size = Number(localStorage.getItem("notesFont")) || 17;
  const t = (key) => window.bcT(lang, key);

  // Light Markdown: headings stand out, fenced code looks like code. Everything else stays as written.
  function render(text) {
    const main = $("text");
    main.textContent = "";
    let code = null;
    for (const line of text.replace(/\r/g, "").split("\n")) {
      if (/^\s*```/.test(line)) {
        if (code) { main.append(code); code = null; } else { code = document.createElement("span"); code.className = "code"; }
        continue;
      }
      if (code) { code.textContent += (code.textContent ? "\n" : "") + line; continue; }
      const heading = line.match(/^#{1,6}\s+(.*)$/);
      if (heading) {
        const h = document.createElement("span");
        h.className = "h";
        h.textContent = heading[1];
        main.append(h);
      } else {
        main.append(document.createTextNode(line.replace(/\*\*(.+?)\*\*/g, "$1") + "\n"));
      }
    }
    if (code) main.append(code);
  }

  function show(notes) {
    $("name").textContent = notes.name;
    if (notes.error) { $("text").innerHTML = ""; $("text").append(Object.assign(document.createElement("span"), { className: "err", textContent: notes.error })); }
    else render(notes.text);
  }

  function applyFont() {
    document.documentElement.style.setProperty("--fs", size + "px");
    localStorage.setItem("notesFont", String(size));
  }

  async function load() { show(await api.readNotes()); }

  api.getSettings().then(({ settings }) => {
    lang = settings.lang;
    $("tag").textContent = lang === "ru" ? "не в записи" : "not recorded";
    $("bigger").textContent = t("bigger");
    $("smaller").textContent = t("smaller");
    $("reload").textContent = t("notesReload");
  });
  $("bigger").onclick = () => { size = Math.min(size + 2, 40); applyFont(); };
  $("smaller").onclick = () => { size = Math.max(size - 2, 11); applyFont(); };
  $("reload").onclick = load;
  window.addEventListener("focus", load);
  api.onNotes(show);
  applyFont();
  load();
})();
