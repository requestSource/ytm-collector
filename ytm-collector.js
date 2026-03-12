(() => {
  "use strict";

  const T = {
    title: "YTM Collector", start: "Start", pause: "Pause", resume: "Resume",
    finish: "Finish now", dlTxt: "Download .txt", dlCsv: "Download .csv",
    idle: "Press Start to collect", paused: "Paused. Scroll manually or resume.",
    scrolling: "Scrolling...", waiting: "Loading batch...",
    finalizing: "Finalizing...", done: "Done!", of: "of", auto: "AUTO", manual: "MANUAL",
    autoSave: "Auto-save"
  };

  let autoSaveEnabled = true;
  const CFG = { waitAfterJump: 200, waitForBatch: 600, maxStaleRounds: 8, settlePasses: 2, settleTickMs: 150 };

  const tracks = new Map();
  let running = true;
  let autoScrolling = false;
  let expectedTotal = null;

  const ui = { cnt: null, sts: null, tot: null, barFill: null, dot: null, mode: null };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const TITLE_NOISE = /\s*[\(\[](official\s*(music\s*)?video|lyrics?|audio|slowed.*?|synthesia|AI Cover|video|HQ|HD|4K|Visualizer|Remastered.*?)[\)\]]/gi;

  const readExpectedTotal = () => {
    const lines = document.body.innerText.split("\n");
    for (const line of lines) {
      const m = line.match(/\b(\d{1,6})\s*(треков|трека|трек|tracks?|songs?)\b/i);
      if (m) {
        const num = parseInt(m[1], 10);
        if (num > 0 && num < 100000) { expectedTotal = num; return; }
      }
    }
  };

  const extractTracks = () => {
    const items = document.querySelectorAll("ytmusic-responsive-list-item-renderer:not([data-ytm-col])");
    items.forEach((el) => {
      el.dataset.ytmCol = "1";
      const cols = el.querySelectorAll("yt-formatted-string.style-scope.ytmusic-responsive-list-item-renderer");
      if (cols.length < 2) return;
      const rawTitle = cols[0] ? cols[0].textContent.trim() : "";
      const channel = cols[1] ? cols[1].textContent.trim() : "";
      const album = cols[2] ? cols[2].textContent.trim() : "";
      if (!rawTitle) return;

      const dedupeKey = rawTitle + "|||" + channel;
      if (tracks.has(dedupeKey)) return;

      let artist, title;
      if (rawTitle.includes(" - ")) {
        const i = rawTitle.indexOf(" - ");
        artist = rawTitle.substring(0, i).trim();
        title = rawTitle.substring(i + 3).trim();
      } else {
        artist = channel;
        title = rawTitle;
      }

      title = title.replace(TITLE_NOISE, "").trim();
      artist = artist.replace(/\s*-\s*Topic$/i, "").replace(/\s*VEVO$/i, "").trim();

      if (!title || !artist) return;
      tracks.set(dedupeKey, { artist, title, album, channel });
    });
  };

  const formatTxt = () =>
    Array.from(tracks.values()).map((tr) => `${tr.artist} - ${tr.title}`).join("\n");

  const formatCsv = () =>
    "Artist,Title,Album,Channel\n" +
    Array.from(tracks.values())
      .map((tr) => `"${tr.artist.replace(/"/g, '""')}","${tr.title.replace(/"/g, '""')}","${(tr.album || "").replace(/"/g, '""')}","${tr.channel.replace(/"/g, '""')}"`)
      .join("\n");

  const downloadBlob = (content, filename, mime) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const h = (tag, attrs = {}, children = []) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "className") el.className = v;
      else if (k === "textContent") el.textContent = v;
      else if (k.startsWith("on")) el[k] = v;
      else el.setAttribute(k, v);
    }
    for (const child of children) {
      if (typeof child === "string") el.appendChild(document.createTextNode(child));
      else el.appendChild(child);
    }
    return el;
  };

  const statusStr = (msg) => {
    const total = expectedTotal ? ` ${T.of} ~${expectedTotal}` : "";
    return `${msg} ${tracks.size}${total}`;
  };

  const updatePanel = (status) => {
    if (!ui.cnt) return renderPanel(status);
    ui.cnt.textContent = String(tracks.size);
    ui.sts.textContent = status;
    ui.dot.className = running ? "dot on" : "dot";
    ui.mode.className = autoScrolling ? "mode mode-auto" : "mode mode-manual";
    ui.mode.textContent = autoScrolling ? T.auto : T.manual;
    if (expectedTotal && ui.tot && ui.barFill) {
      const pct = Math.min(100, Math.round((tracks.size / expectedTotal) * 100));
      ui.tot.textContent = `${T.of} ~${expectedTotal} (${pct}%)`;
      ui.barFill.style.width = pct + "%";
    }
  };

  const startAutoScroll = async () => {
    if (autoScrolling) return;
    autoScrolling = true;
    readExpectedTotal();
    const el = document.scrollingElement || document.documentElement;
    let staleRounds = 0;
    renderPanel(statusStr(T.scrolling));

    while (running && autoScrolling) {
      const sizeBefore = tracks.size;
      el.scrollTop = el.scrollHeight;
      await sleep(CFG.waitAfterJump);
      extractTracks();

      if (tracks.size > sizeBefore) {
        staleRounds = 0;
        updatePanel(statusStr(T.scrolling));
      } else {
        staleRounds++;
        updatePanel(statusStr(T.waiting));
        await sleep(CFG.waitForBatch);
        extractTracks();
        if (tracks.size > sizeBefore) staleRounds = 0;
      }

      if (expectedTotal && tracks.size >= expectedTotal) break;
      if (staleRounds >= CFG.maxStaleRounds) break;
    }

    if (running && !autoScrolling) {
      renderPanel(statusStr(T.paused));
    } else if (running) {
      autoScrolling = false;
      await settleCapture();
    }
  };

  const pauseAutoScroll = () => {
    autoScrolling = false;
    renderPanel(statusStr(T.paused));
  };

  const settleCapture = async () => {
    autoScrolling = false;
    updatePanel(statusStr(T.finalizing));
    for (let pass = 0; pass < CFG.settlePasses; pass++) {
      const before = tracks.size;
      extractTracks();
      if (tracks.size === before && pass > 0) break;
      await sleep(CFG.settleTickMs);
    }
    running = false;
    if (autoSaveEnabled) downloadBlob(formatTxt(), "ytmusic_tracks.txt", "text/plain;charset=utf-8");
    renderPanel(statusStr(T.done));
  };

  const destroy = () => {
    running = false;
    autoScrolling = false;
    window.removeEventListener("scroll", scrollHandler);
    const panel = document.getElementById("ytm-col");
    if (panel) panel.remove();
    const css = document.getElementById("ytm-col-css");
    if (css) css.remove();
    ui.cnt = ui.sts = ui.tot = ui.barFill = ui.dot = ui.mode = null;
  };

  const injectStyles = () => {
    if (document.getElementById("ytm-col-css")) return;
    const style = document.createElement("style");
    style.id = "ytm-col-css";
    style.textContent = `
      #ytm-col{position:fixed;top:20px;right:20px;z-index:999999;width:300px;background:#111;border:1px solid #333;border-radius:10px;padding:16px;font:12px/1.4 ui-monospace,SFMono-Regular,Consolas,monospace;color:#aaa;box-shadow:0 8px 32px rgba(0,0,0,.7)}
      #ytm-col .hdr{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:6px}
      #ytm-col .lbl{font-size:10px;text-transform:uppercase;letter-spacing:.1em;color:#555;white-space:nowrap}
      #ytm-col .close{background:none;border:none;color:#555;font-size:16px;cursor:pointer;padding:0 0 0 4px;line-height:1;width:auto;margin:0;display:inline}
      #ytm-col .close:hover{color:#f43f5e;background:none;border:none}
      #ytm-col .mode{font-size:9px;padding:2px 6px;border-radius:4px}
      #ytm-col .mode-auto{background:#1a2e05;color:#a3e635}
      #ytm-col .mode-manual{background:#2e2005;color:#e6a33e}
      #ytm-col .dot{width:8px;height:8px;border-radius:50%;background:#333}
      #ytm-col .dot.on{background:#f43f5e;box-shadow:0 0 8px rgba(244,63,94,.5)}
      #ytm-col .cnt{font-size:32px;color:#f5f5f5;margin:4px 0}
      #ytm-col .tot{font-size:11px;color:#555;margin-bottom:4px}
      #ytm-col .bar{height:3px;background:#222;border-radius:2px;margin-bottom:8px;overflow:hidden}
      #ytm-col .bar-fill{height:100%;background:#f43f5e;border-radius:2px;transition:width .3s}
      #ytm-col .sts{font-size:11px;color:#555;min-height:16px;margin:4px 0 10px}
      #ytm-col button{display:block;width:100%;padding:8px;margin-top:6px;background:transparent;border:1px solid #333;border-radius:6px;color:#ccc;font:inherit;cursor:pointer;text-align:left}
      #ytm-col button:hover{background:#1a1a1a;border-color:#555;color:#fff}
      #ytm-col button.pri{border-color:#f43f5e;color:#f43f5e}
      #ytm-col button.pri:hover{background:rgba(244,63,94,.08)}
      #ytm-col button.warn{border-color:#e6a33e;color:#e6a33e}
      #ytm-col button.warn:hover{background:rgba(230,163,62,.08)}
      #ytm-col .opts{display:flex;align-items:center;gap:8px;margin-top:8px;font-size:10px;color:#555}
      #ytm-col .opts label{cursor:pointer;display:flex;align-items:center;gap:4px}
      #ytm-col .opts input[type=checkbox]{accent-color:#f43f5e}`;
    document.head.appendChild(style);
  };

  const renderPanel = (status = "") => {
    let panel = document.getElementById("ytm-col");
    if (!panel) { panel = document.createElement("div"); panel.id = "ytm-col"; document.body.appendChild(panel); }
    while (panel.firstChild) panel.removeChild(panel.firstChild);

    const statusText = status || (running ? T.idle : T.done);

    const closeBtn = h("button", { className: "close", textContent: "\u00D7" });
    closeBtn.onclick = destroy;

    ui.mode = h("span", { className: autoScrolling ? "mode mode-auto" : "mode mode-manual", textContent: autoScrolling ? T.auto : T.manual });
    ui.dot = h("div", { className: running ? "dot on" : "dot" });

    panel.appendChild(h("div", { className: "hdr" }, [
      h("div", { className: "lbl", textContent: T.title }),
      ui.mode, ui.dot, closeBtn,
    ]));

    ui.cnt = h("div", { className: "cnt", textContent: String(tracks.size) });
    panel.appendChild(ui.cnt);

    if (expectedTotal) {
      const pct = Math.min(100, Math.round((tracks.size / expectedTotal) * 100));
      ui.tot = h("div", { className: "tot", textContent: `${T.of} ~${expectedTotal} (${pct}%)` });
      panel.appendChild(ui.tot);
      ui.barFill = h("div", { className: "bar-fill" });
      ui.barFill.style.width = pct + "%";
      panel.appendChild(h("div", { className: "bar" }, [ui.barFill]));
    } else {
      ui.tot = null;
      ui.barFill = null;
    }

    ui.sts = h("div", { className: "sts", textContent: statusText });
    panel.appendChild(ui.sts);

    if (running) {
      if (autoScrolling) {
        const btn = h("button", { className: "warn", textContent: T.pause });
        btn.onclick = pauseAutoScroll;
        panel.appendChild(btn);
      } else {
        const btn = h("button", { className: "pri", textContent: tracks.size > 0 ? T.resume : T.start });
        btn.onclick = startAutoScroll;
        panel.appendChild(btn);
      }
      const btnFin = h("button", { textContent: T.finish });
      btnFin.onclick = settleCapture;
      panel.appendChild(btnFin);

      const opts = h("div", { className: "opts" });
      const lbl = h("label");
      const cb = h("input", { type: "checkbox" });
      cb.checked = autoSaveEnabled;
      cb.onchange = () => { autoSaveEnabled = cb.checked; };
      lbl.appendChild(cb);
      lbl.appendChild(document.createTextNode(" " + T.autoSave));
      opts.appendChild(lbl);
      panel.appendChild(opts);
    } else {
      const btnTxt = h("button", { className: "pri", textContent: `${T.dlTxt} (${tracks.size})` });
      btnTxt.onclick = () => downloadBlob(formatTxt(), "ytmusic_tracks.txt", "text/plain;charset=utf-8");
      panel.appendChild(btnTxt);

      const btnCsv = h("button", { textContent: `${T.dlCsv} (${tracks.size})` });
      btnCsv.onclick = () => downloadBlob(formatCsv(), "ytmusic_tracks.csv", "text/csv;charset=utf-8");
      panel.appendChild(btnCsv);
    }
  };

  const debounce = (fn, ms) => { let tm; return (...a) => { clearTimeout(tm); tm = setTimeout(() => fn(...a), ms); }; };
  const scrollHandler = debounce(() => {
    if (!running || autoScrolling) return;
    extractTracks();
    updatePanel(statusStr(T.scrolling));
  }, 200);
  window.addEventListener("scroll", scrollHandler, { passive: true });

  injectStyles();
  readExpectedTotal();
  extractTracks();
  renderPanel();
})();
