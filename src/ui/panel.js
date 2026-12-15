// Control panel: devices, settings and the recorder itself.
// The video goes to disk in one-second pieces, so a long recording does not fill the memory.
(async function () {
  const api = window.bubblecast;
  const $ = (id) => document.getElementById(id);
  const MIME_TYPES = [
    "video/mp4;codecs=avc1.640028,mp4a.40.2",
    "video/mp4;codecs=avc1,mp4a.40.2",
    "video/mp4;codecs=avc1,opus",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  const FPS = 30;
  const VIDEO_BPS = 8_000_000;
  const AUDIO_BPS = 160_000;
  const COUNTDOWN = 3;

  const boot = await api.getSettings();
  let settings = boot.settings;
  const hotkeys = boot.hotkeys;
  const platform = boot.platform;
  let micStream = null;
  let meterCtx = null;
  let rec = null;
  let lastFile = null;
  const t = (key) => window.bcT(settings.lang, key);

  const save = async (patch) => { settings = await api.setSettings(patch); };

  function warn(text) {
    $("warn").textContent = text || "";
    $("warn").hidden = !text;
  }

  function applyText() {
    window.bcApplyText(settings.lang);
    $("lang").textContent = settings.lang === "ru" ? "EN" : "RU";
    $("hkRecord").textContent = hotkeys.record;
    $("hkPause").textContent = hotkeys.pause;
    $("hkBubble").textContent = hotkeys.bubble;
    $("hkNotes").textContent = hotkeys.notes;
    $("sysNote").hidden = platform === "win32";
    $("folder").textContent = settings.folder;
    $("folder").title = settings.folder;
    document.querySelectorAll("button[data-size]").forEach((b) => b.classList.toggle("on", b.dataset.size === settings.size));
    fillDevices();
  }

  async function fillDevices() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const fill = (select, kind, chosen) => {
      const list = devices.filter((d) => d.kind === kind && !["default", "communications"].includes(d.deviceId));
      select.innerHTML = "";
      select.add(new Option(t("defaultDevice"), ""));
      list.forEach((d, i) => select.add(new Option(d.label || `${kind} ${i + 1}`, d.deviceId)));
      select.value = list.some((d) => d.deviceId === chosen) ? chosen : "";
    };
    fill($("camSelect"), "videoinput", settings.camId);
    fill($("micSelect"), "audioinput", settings.micId);
    const displays = await api.listDisplays();
    $("screenRow").hidden = displays.length < 2;
    const select = $("displaySelect");
    select.innerHTML = "";
    displays.forEach((d) => select.add(new Option(d.label, d.id)));
    select.value = displays.some((d) => d.id === settings.displayId) ? settings.displayId : displays[0].id;
  }

  async function openMic() {
    if (micStream) micStream.getTracks().forEach((track) => track.stop());
    micStream = null;
    if (meterCtx) { meterCtx.close(); meterCtx = null; }
    $("micLevel").style.width = "0";
    if (!settings.micOn) return;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: settings.micId ? { exact: settings.micId } : undefined, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const ctx = new AudioContext();
      meterCtx = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(micStream).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      const loop = () => {
        if (meterCtx !== ctx) return;
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
        $("micLevel").style.width = Math.min(100, (peak / 128) * 160) + "%";
        setTimeout(loop, 60);
      };
      loop();
    } catch (error) {
      console.error("mic", error);
      await save({ micOn: false });
      $("micOn").checked = false;
      warn(t("micDenied"));
    }
    fillDevices();
  }

  async function checkCamera() {
    if (!settings.camOn) return;
    try {
      const probe = await navigator.mediaDevices.getUserMedia({ video: true });
      probe.getTracks().forEach((track) => track.stop());
    } catch (error) {
      console.error("camera", error);
      await save({ camOn: false });
      $("camOn").checked = false;
      warn(t("camDenied"));
    }
  }

  // ---------- recording ----------

  const pickMime = () => MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) || "";

  function countdown() {
    const el = $("countdown");
    el.hidden = false;
    return new Promise((resolve) => {
      let left = COUNTDOWN;
      const step = () => {
        if (left === 0) { el.hidden = true; resolve(); return; }
        el.textContent = String(left);
        left -= 1;
        setTimeout(step, 1000);
      };
      step();
    });
  }

  function mixAudio(display) {
    const sources = [];
    if (settings.micOn && micStream) sources.push(micStream);
    if (display.getAudioTracks().length) sources.push(new MediaStream(display.getAudioTracks()));
    if (!sources.length) return { ctx: null, track: null };
    const ctx = new AudioContext();
    const dest = ctx.createMediaStreamDestination();
    sources.forEach((stream) => ctx.createMediaStreamSource(stream).connect(dest));
    return { ctx, track: dest.stream.getAudioTracks()[0] };
  }

  async function start() {
    if (rec) return;
    warn("");
    let display;
    try {
      display = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: FPS } }, audio: settings.sysOn });
    } catch (error) {
      warn(t("failed") + error.message);
      return;
    }
    if (settings.sysOn && !display.getAudioTracks().length) warn(t("noSystemAudio"));
    const audio = mixAudio(display);
    const tracks = [display.getVideoTracks()[0]];
    if (audio.track) tracks.push(audio.track);
    const mimeType = pickMime();
    const recorder = new MediaRecorder(new MediaStream(tracks), { mimeType, videoBitsPerSecond: VIDEO_BPS, audioBitsPerSecond: AUDIO_BPS });
    rec = { display, audio, recorder, writes: Promise.resolve(), elapsed: 0, since: 0, paused: false, clock: 0, stopping: false, failed: null };
    display.getVideoTracks()[0].addEventListener("ended", stop);
    recorder.ondataavailable = (e) => {
      if (!e.data || !e.data.size || !rec) return;
      const r = rec;
      r.writes = r.writes.then(() => e.data.arrayBuffer()).then((buf) => api.writeChunk(buf)).catch((error) => { r.failed = error; });
    };
    recorder.onstop = finish;
    recorder.onerror = (e) => { if (rec) rec.failed = e.error || new Error("recorder"); stop(); };

    await countdown();
    if (!rec || display.getVideoTracks()[0].readyState === "ended") { cleanup(); return; }
    await api.openRecording(mimeType.includes("mp4") ? "mp4" : "webm");
    recorder.start(1000);
    rec.since = performance.now();
    rec.clock = setInterval(() => {
      if (!rec) return;
      api.tick(rec.elapsed + (rec.paused ? 0 : performance.now() - rec.since));
    }, 250);
  }

  function togglePause() {
    if (!rec || rec.recorder.state === "inactive") return;
    if (rec.paused) {
      rec.recorder.resume();
      rec.since = performance.now();
      rec.paused = false;
    } else {
      rec.recorder.pause();
      rec.elapsed += performance.now() - rec.since;
      rec.paused = true;
    }
    api.setState({ paused: rec.paused });
  }

  function stop() {
    if (!rec || rec.stopping) return;
    rec.stopping = true;
    if (!rec.paused && rec.since) rec.elapsed += performance.now() - rec.since;
    clearInterval(rec.clock);
    if (rec.recorder.state !== "inactive") rec.recorder.stop();
    else finish();
  }

  function cleanup() {
    if (!rec) return;
    rec.display.getTracks().forEach((track) => track.stop());
    if (rec.audio.ctx) rec.audio.ctx.close();
    clearInterval(rec.clock);
    rec = null;
  }

  async function finish() {
    if (!rec) return;
    const r = rec;
    await r.writes;
    cleanup();
    const result = await api.closeRecording();
    if (r.failed) warn(t("failed") + (r.failed.message || String(r.failed)));
    if (!result) return;
    lastFile = result.path;
    const name = result.path.split(/[\\/]/).pop();
    const s = Math.round(r.elapsed / 1000);
    $("savedName").textContent = name;
    $("savedName").title = result.path;
    $("savedInfo").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} · ${(result.bytes / 1048576).toFixed(1)} MB`;
    $("setup").hidden = true;
    $("done").hidden = false;
  }

  // ---------- wiring ----------

  $("camOn").checked = settings.camOn;
  $("micOn").checked = settings.micOn;
  $("sysOn").checked = settings.sysOn;
  $("lang").onclick = async () => { await save({ lang: settings.lang === "ru" ? "en" : "ru" }); applyText(); };
  $("camOn").onchange = async (e) => { await save({ camOn: e.target.checked }); await checkCamera(); };
  $("micOn").onchange = async (e) => { await save({ micOn: e.target.checked }); openMic(); };
  $("sysOn").onchange = (e) => save({ sysOn: e.target.checked });
  $("camSelect").onchange = (e) => save({ camId: e.target.value });
  $("micSelect").onchange = async (e) => { await save({ micId: e.target.value }); openMic(); };
  $("displaySelect").onchange = (e) => save({ displayId: e.target.value });
  document.querySelectorAll("button[data-size]").forEach((b) => { b.onclick = () => api.setBubbleSize(b.dataset.size); });
  $("folderBtn").onclick = async () => { settings.folder = await api.chooseFolder(); applyText(); };
  const showNotesName = async () => { const n = await api.readNotes(); $("notesFile").textContent = n.name || t("notesEmpty"); $("notesBtn").disabled = !n.name; };
  $("notesPickBtn").onclick = async () => { await api.chooseNotes(); showNotesName(); };
  $("notesBtn").onclick = () => api.toggleNotes();
  showNotesName();
  $("startBtn").onclick = start;
  $("againBtn").onclick = () => { $("done").hidden = true; $("setup").hidden = false; };
  $("playBtn").onclick = () => lastFile && api.openFile(lastFile);
  $("showBtn").onclick = () => lastFile && api.showFile(lastFile);
  api.onSettings((next) => { settings = next; applyText(); });
  api.onHotkey((command) => {
    if (command === "record") rec ? stop() : start();
    if (command === "pause") togglePause();
  });
  navigator.mediaDevices.addEventListener("devicechange", fillDevices);

  applyText();
  await checkCamera();
  openMic();
})();
