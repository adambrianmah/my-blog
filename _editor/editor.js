// Cascabel local edit mode. Only ever loaded by _editor/edit_server.py on
// this computer; it is not part of the published site.
(function () {
  const main = document.querySelector("main");
  if (!main) return;

  const EDITABLE = "main p, main h2, main h3, main h4, main li:not(:has(p))";
  let editing = false;
  let dirty = false;

  // ---- toolbar ----
  const bar = document.createElement("div");
  bar.id = "__ce-bar";
  bar.innerHTML =
    '<button id="__ce-toggle">Edit</button>' +
    '<button id="__ce-save" disabled>Save</button>' +
    '<span id="__ce-status"></span>';
  const css = document.createElement("style");
  css.textContent = `
    #__ce-bar { position: fixed; right: 16px; bottom: 16px; z-index: 9999;
      display: flex; gap: 8px; align-items: center; padding: 8px 10px;
      background: #222; color: #fff; border-radius: 8px;
      font: 13px/1.2 -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
      box-shadow: 0 2px 10px rgba(0,0,0,.25); }
    #__ce-bar button { font: inherit; padding: 5px 12px; border-radius: 5px;
      border: 1px solid #555; background: #333; color: #fff; cursor: pointer; }
    #__ce-bar button:disabled { opacity: .4; cursor: default; }
    #__ce-bar button.on { background: #fada5e; color: #222; border-color: #fada5e; }
    #__ce-status { min-width: 0; max-width: 260px; opacity: .85; }
    [data-ce]:hover { outline: 1px dashed rgba(0,0,0,.35); outline-offset: 3px; }
    [data-ce]:focus { outline: 2px solid rgba(0,0,0,.6); outline-offset: 3px; }
  `;
  document.head.appendChild(css);
  document.body.appendChild(bar);
  const toggleBtn = bar.querySelector("#__ce-toggle");
  const saveBtn = bar.querySelector("#__ce-save");
  const status = bar.querySelector("#__ce-status");
  const say = (msg) => { status.textContent = msg; };

  function setEditing(on) {
    editing = on;
    toggleBtn.classList.toggle("on", on);
    toggleBtn.textContent = on ? "Editing" : "Edit";
    document.querySelectorAll(EDITABLE).forEach((el) => {
      if (on) { el.contentEditable = "true"; el.setAttribute("data-ce", ""); }
      else { el.removeAttribute("contenteditable"); el.removeAttribute("data-ce"); }
    });
    say(on ? "Click any text to change it. ⌘I italic · ⌘S save · quotes curl automatically" : (dirty ? "Unsaved changes" : ""));
  }

  function markDirty() {
    if (!dirty) { dirty = true; saveBtn.disabled = false; }
    say("Unsaved changes");
  }

  async function save() {
    if (!dirty) return;
    // Serialize <main> without any edit-mode attributes.
    const clone = main.cloneNode(true);
    clone.querySelectorAll("[contenteditable],[data-ce]").forEach((el) => {
      el.removeAttribute("contenteditable"); el.removeAttribute("data-ce");
    });
    say("Saving…");
    try {
      const res = await fetch("/__save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ page: location.pathname, main: clone.innerHTML }),
      });
      const out = await res.json();
      if (!out.ok) throw new Error(out.error);
      dirty = false; saveBtn.disabled = true;
      say("Saved to " + out.file);
    } catch (e) {
      say("Couldn't save: " + e.message);
    }
  }

  toggleBtn.addEventListener("click", () => setEditing(!editing));
  saveBtn.addEventListener("click", save);

  main.addEventListener("input", (e) => { if (editing) markDirty(); });

  main.addEventListener("keydown", (e) => {
    if (!editing) return;
    // Enter would split paragraphs in messy ways; Shift+Enter adds a line break.
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      say("New paragraphs: ask Claude. Shift+Enter adds a line break.");
    }
  });

  // Smart quotes: turn a typed ' or " into the curly version. It's an opening
  // quote at the start of a line or after a space, bracket, dash or another
  // opening quote; otherwise a closing quote (which is also the apostrophe).
  main.addEventListener("keydown", (e) => {
    if (!editing || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    if (e.key !== "'" && e.key !== '"') return;
    const typed = e.key;
    const sel = window.getSelection();
    if (!sel.rangeCount) return;
    const at = sel.getRangeAt(0);
    const block = (at.startContainer.nodeType === 1 ? at.startContainer : at.startContainer.parentElement).closest("[data-ce]");
    if (!block) return;
    const before = document.createRange();
    before.setStart(block, 0);
    before.setEnd(at.startContainer, at.startOffset);
    const prev = before.toString().slice(-1);
    const opening = prev === "" || /[\s(\[{—–“‘\/-]/.test(prev);
    const curly = typed === "'" ? (opening ? "‘" : "’") : (opening ? "“" : "”");
    e.preventDefault();
    document.execCommand("insertText", false, curly);
  });

  // Paste as plain text so no outside formatting sneaks in.
  main.addEventListener("paste", (e) => {
    if (!editing) return;
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData("text/plain");
    document.execCommand("insertText", false, text);
  });

  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
      e.preventDefault(); save();
    }
  });

  window.addEventListener("beforeunload", (e) => {
    if (dirty) { e.preventDefault(); e.returnValue = ""; }
  });
})();
