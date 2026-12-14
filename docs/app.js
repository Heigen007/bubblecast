/* Bubblecast: screen + microphone + camera bubble recorder that runs in the browser.
   Everything stays on this computer: no server, no upload, no account. */
(function () {
  "use strict";

  const TEXT = {
    en: {
      title: "Record your screen with a camera bubble",
      lead: "Free, no time limit, no sign-up. The video is saved to your computer and never uploaded anywhere.",
      camOff: "Camera off", camera: "Camera bubble", mic: "Microphone", system: "Computer sound",
      position: "Bubble", size: "Size", start: "Start recording",
      hint: "Next, the browser asks what to share: pick “Entire screen” to record everything you see. Tick “Share system audio” for computer sound.",
      recordingNow: "Recording. Switch to any window — everything on the screen is recorded.",
      pause: "Pause", resume: "Resume", hideBubble: "Hide bubble", showBubble: "Show bubble", stop: "Stop and save",
      stopHint: "You can also stop with the browser’s “Stop sharing” button.",
      ready: "Your video is ready", download: "Download video", again: "Record again",
      foot: "Open source, MIT.",
      noBrowser: "This browser cannot record the screen. Use Chrome or Edge on a computer.",
      noBubble: "The camera bubble needs Chrome or Edge. In this browser only the screen and sound are recorded.",
      camDenied: "No access to the camera. Allow it in the address bar, or record without the bubble.",
      micDenied: "No access to the microphone. Allow it in the address bar, or record without voice.",
      cancelled: "Recording did not start: nothing was chosen to share.",
      noSystemAudio: "Computer sound was not shared, the video has the microphone only.",
      failed: "Recording failed: ",
      size_info: (mb, dur, fmt) => `${mb} MB · ${dur} · ${fmt}`,
      defaultDevice: "Default",
    },
    ru: {
      title: "Запись экрана с кружком камеры",
      lead: "Бесплатно, без ограничения по времени и без регистрации. Видео сохраняется на ваш компьютер и никуда не загружается.",
      camOff: "Камера выключена", camera: "Кружок с камеры", mic: "Микрофон", system: "Звук компьютера",
      position: "Кружок", size: "Размер", start: "Начать запись",
      hint: "Дальше браузер спросит, что показывать: выберите «Весь экран», чтобы записать всё, что вы видите. Для звука компьютера отметьте «Поделиться системным звуком».",
      recordingNow: "Идёт запись. Переключайтесь на любые окна: записывается весь экран.",
      pause: "Пауза", resume: "Продолжить", hideBubble: "Скрыть кружок", showBubble: "Показать кружок", stop: "Остановить и сохранить",
      stopHint: "Остановить можно и кнопкой браузера «Закрыть доступ».",
      ready: "Видео готово", download: "Скачать видео", again: "Записать ещё",
      foot: "Открытый код, MIT.",
      noBrowser: "Этот браузер не умеет записывать экран. Откройте страницу в Chrome или Edge на компьютере.",
      noBubble: "Кружок камеры работает в Chrome и Edge. В этом браузере запишутся только экран и звук.",
      camDenied: "Нет доступа к камере. Разрешите его в адресной строке или запишите без кружка.",
      micDenied: "Нет доступа к микрофону. Разрешите его в адресной строке или запишите без голоса.",
      cancelled: "Запись не началась: ничего не выбрано для показа.",
      noSystemAudio: "Звук компьютера не передан, в видео будет только микрофон.",
      failed: "Запись не удалась: ",
      size_info: (mb, dur, fmt) => `${mb} МБ · ${dur} · ${fmt}`,
      defaultDevice: "По умолчанию",
    },
  };

  const MIME_TYPES = [
    "video/mp4;codecs=avc1.640028,mp4a.40.2",
    "video/mp4;codecs=avc1,mp4a.40.2",
    "video/mp4;codecs=avc1,opus",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  const MAX_W = 1920;
  const MAX_H = 1200;
  const FPS = 30;
  const VIDEO_BPS = 6_000_000;
  const AUDIO_BPS = 128_000;
  const SETTINGS_KEY = "bubblecast.settings";
  const BUBBLE_SIZES = { s: 0.2, m: 0.27, l: 0.36 }; // share of the frame height

  const $ = (id) => document.getElementById(id);
  const canComposite = "MediaStreamTrackProcessor" in window && "MediaStreamTrackGenerator" in window && "OffscreenCanvas" in window;
  const canCapture = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);

  const settings = Object.assign(
    { camOn: true, micOn: true, sysOn: true, pos: "br", size: "m", camId: "", micId: "", lang: "" },
    readSettings()
  );
  let lang = settings.lang || ((navigator.language || "").toLowerCase().startsWith("ru") ? "ru" : "en");
  let camStream = null;
  let micStream = null;
  let meterCtx = null;
  let session = null;

  function readSettings() {
    try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}"); } catch { return {}; }
  }
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* private mode */ }
  }
  const t = (key) => TEXT[lang][key];

  function applyLanguage() {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
    $("lang").textContent = lang === "ru" ? "EN" : "RU";
    if (session) {
      $("pauseBtn").textContent = session.paused ? t("resume") : t("pause");
      $("bubbleBtn").textContent = session.bubbleShown ? t("hideBubble") : t("showBubble");
    }
    fillDevices();
  }

  function warn(text) {
    const el = $("warn");
    el.textContent = text || "";
    el.hidden = !text;
  }

  // ---------- devices and preview ----------

  async function fillDevices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    const devices = await navigator.mediaDevices.enumerateDevices();
    const fill = (select, kind, chosen) => {
      const list = devices.filter((d) => d.kind === kind && d.deviceId !== "default" && d.deviceId !== "communications");
      select.innerHTML = "";
      const def = new Option(t("defaultDevice"), "");
      select.add(def);
      list.forEach((d, i) => select.add(new Option(d.label || `${kind} ${i + 1}`, d.deviceId)));
      select.value = list.some((d) => d.deviceId === chosen) ? chosen : "";
    };
    fill($("camSelect"), "videoinput", settings.camId);
    fill($("micSelect"), "audioinput", settings.micId);
  }

  function stopStream(stream) {
    if (stream) stream.getTracks().forEach((track) => track.stop());
  }

  async function openCamera() {
    stopStream(camStream);
    camStream = null;
    $("bubblePreview").classList.remove("live");
    if (!settings.camOn) return;
    try {
      camStream = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: settings.camId ? { exact: settings.camId } : undefined,
          width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: FPS },
        },
      });
      $("camPreview").srcObject = camStream;
      $("bubblePreview").classList.add("live");
      warn(canComposite ? "" : t("noBubble"));
    } catch (error) {
      console.warn("camera", error);
      settings.camOn = false;
      $("camOn").checked = false;
      warn(t("camDenied"));
    }
    fillDevices();
  }

  async function openMic() {
    stopStream(micStream);
    micStream = null;
    if (meterCtx) { meterCtx.close(); meterCtx = null; }
    $("micLevel").style.width = "0";
    if (!settings.micOn) return;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: settings.micId ? { exact: settings.micId } : undefined,
          echoCancellation: true, noiseSuppression: true, autoGainControl: true,
        },
      });
      meterCtx = new AudioContext();
      const analyser = meterCtx.createAnalyser();
      analyser.fftSize = 512;
      meterCtx.createMediaStreamSource(micStream).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      const ctx = meterCtx;
      const tick = () => {
        if (meterCtx !== ctx) return;
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
        $("micLevel").style.width = Math.min(100, (peak / 128) * 160) + "%";
        requestAnimationFrame(tick);
      };
      tick();
    } catch (error) {
      console.warn("mic", error);
      settings.micOn = false;
      $("micOn").checked = false;
      warn(t("micDenied"));
    }
    fillDevices();
  }

  function applyBubbleLook() {
    const bubble = $("bubblePreview");
    bubble.dataset.pos = settings.pos;
    bubble.dataset.size = settings.size;
    document.querySelectorAll("[data-pos]").forEach((b) => { if (b.tagName === "BUTTON") b.classList.toggle("on", b.dataset.pos === settings.pos); });
    document.querySelectorAll("[data-size]").forEach((b) => { if (b.tagName === "BUTTON") b.classList.toggle("on", b.dataset.size === settings.size); });
    if (session && session.worker) session.worker.postMessage({ type: "look", pos: settings.pos, size: BUBBLE_SIZES[settings.size] });
  }

  // ---------- compositing worker (screen + camera bubble), runs even when the tab is hidden ----------

  function compositorMain() {
    let screenFrame = null;
    let camFrame = null;
    let look = { pos: "br", size: 0.27, show: true };
    let canvas = null;
    let ctx = null;
    let writer = null;
    let timer = 0;
    let running = false;

    const keepLatest = async (readable, set) => {
      const reader = readable.getReader();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        set(value);
      }
    };

    function fit(w, h, maxW, maxH) {
      const k = Math.min(1, maxW / w, maxH / h);
      return [Math.round((w * k) / 2) * 2, Math.round((h * k) / 2) * 2];
    }

    function drawBubble(W, H) {
      const d = Math.round(H * look.size);
      const m = Math.round(H * 0.04);
      const x = look.pos.endsWith("l") ? m : W - m - d;
      const y = look.pos.startsWith("t") ? m : H - m - d;
      const cw = camFrame.displayWidth;
      const ch = camFrame.displayHeight;
      const side = Math.min(cw, ch);
      const r = d / 2;
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = Math.round(d * 0.08);
      ctx.beginPath();
      ctx.arc(x + r, y + r, r, 0, Math.PI * 2);
      ctx.fillStyle = "#000";
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.arc(x + r, y + r, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.translate(x + d, y); // mirror, like a selfie
      ctx.scale(-1, 1);
      ctx.drawImage(camFrame, (cw - side) / 2, (ch - side) / 2, side, side, 0, 0, d, d);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(x + r, y + r, r - Math.max(2, d * 0.012), 0, Math.PI * 2);
      ctx.lineWidth = Math.max(3, d * 0.024);
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    }

    async function tick() {
      if (!running || !screenFrame) return;
      if (!canvas) {
        const [w, h] = fit(screenFrame.displayWidth, screenFrame.displayHeight, self.MAX_W, self.MAX_H);
        canvas = new OffscreenCanvas(w, h);
        ctx = canvas.getContext("2d", { alpha: false });
      }
      ctx.drawImage(screenFrame, 0, 0, canvas.width, canvas.height);
      if (look.show && camFrame) drawBubble(canvas.width, canvas.height);
      const frame = new VideoFrame(canvas, { timestamp: Math.round(performance.now() * 1000) });
      try { await writer.write(frame); } catch (e) { frame.close(); }
    }

    self.onmessage = (event) => {
      const msg = event.data;
      if (msg.type === "start") {
        self.MAX_W = msg.maxW; self.MAX_H = msg.maxH;
        look = Object.assign(look, msg.look);
        writer = msg.out.getWriter();
        running = true;
        keepLatest(msg.screen, (f) => { if (screenFrame) screenFrame.close(); screenFrame = f; })
          .then(() => self.postMessage({ type: "screen-ended" }));
        if (msg.cam) keepLatest(msg.cam, (f) => { if (camFrame) camFrame.close(); camFrame = f; });
        timer = setInterval(tick, 1000 / msg.fps);
      } else if (msg.type === "look") {
        if (msg.pos) look.pos = msg.pos;
        if (msg.size) look.size = msg.size;
        if (typeof msg.show === "boolean") look.show = msg.show;
      } else if (msg.type === "stop") {
        running = false;
        clearInterval(timer);
        if (screenFrame) screenFrame.close();
        if (camFrame) camFrame.close();
        screenFrame = camFrame = null;
        if (writer) writer.close().catch(() => {});
      }
    };
  }

  function startCompositor(screenTrack, camTrack) {
    const code = "(" + compositorMain.toString() + ")()";
    const worker = new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })));
    const screenProc = new MediaStreamTrackProcessor({ track: screenTrack });
    const camProc = camTrack ? new MediaStreamTrackProcessor({ track: camTrack }) : null;
    const generator = new MediaStreamTrackGenerator({ kind: "video" });
    const transfer = [screenProc.readable, generator.writable];
    if (camProc) transfer.push(camProc.readable);
    worker.postMessage({
      type: "start", fps: FPS, maxW: MAX_W, maxH: MAX_H,
      screen: screenProc.readable, cam: camProc ? camProc.readable : null, out: generator.writable,
      look: { pos: settings.pos, size: BUBBLE_SIZES[settings.size], show: true },
    }, transfer);
    return { worker, track: generator };
  }

  // ---------- recording ----------

  function pickMime() {
    if (!window.MediaRecorder) return "";
    return MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) || "";
  }

  function mixAudio(displayStream) {
    const sources = [];
    if (settings.micOn && micStream) sources.push(micStream);
    if (displayStream.getAudioTracks().length) sources.push(new MediaStream(displayStream.getAudioTracks()));
    if (!sources.length) return { ctx: null, track: null };
    const ctx = new AudioContext();
    const dest = ctx.createMediaStreamDestination();
    sources.forEach((stream) => ctx.createMediaStreamSource(stream).connect(dest));
    return { ctx, track: dest.stream.getAudioTracks()[0] };
  }

  function countdown(seconds) {
    const el = $("countdown");
    el.hidden = false;
    return new Promise((resolve) => {
      let left = seconds;
      const step = () => {
        if (left === 0) { el.hidden = true; resolve(); return; }
        el.textContent = String(left);
        left -= 1;
        setTimeout(step, 1000);
      };
      step();
    });
  }

  function formatTime(ms) {
    const s = Math.floor(ms / 1000);
    const h = Math.floor(s / 3600);
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function show(section) {
    ["setup", "recording", "done"].forEach((id) => { $(id).hidden = id !== section; });
  }

  async function startRecording() {
    warn("");
    if (!canCapture) { warn(t("noBrowser")); return; }
    const mimeType = pickMime();
    if (!mimeType && !window.MediaRecorder) { warn(t("noBrowser")); return; }
    let display;
    try {
      display = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: FPS }, displaySurface: "monitor" },
        audio: settings.sysOn ? { suppressLocalAudioPlayback: false } : false,
        systemAudio: settings.sysOn ? "include" : "exclude",
        selfBrowserSurface: "include",
        surfaceSwitching: "exclude",
        monitorTypeSurfaces: "include",
      });
    } catch (error) {
      console.warn("display", error);
      warn(t("cancelled"));
      return;
    }
    const screenTrack = display.getVideoTracks()[0];
    const camTrack = settings.camOn && camStream && canComposite ? camStream.getVideoTracks()[0] : null;
    let compositor = null;
    let videoTrack = screenTrack;
    if (camTrack) {
      compositor = startCompositor(screenTrack, camTrack);
      videoTrack = compositor.track;
    }
    const audio = mixAudio(display);
    const tracks = [videoTrack];
    if (audio.track) tracks.push(audio.track);
    const recorder = new MediaRecorder(new MediaStream(tracks), {
      mimeType: mimeType || undefined, videoBitsPerSecond: VIDEO_BPS, audioBitsPerSecond: AUDIO_BPS,
    });
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    session = {
      display, compositor, audio, recorder, chunks, mimeType: recorder.mimeType || mimeType,
      paused: false, bubbleShown: true, elapsed: 0, since: 0, clock: 0, stopping: false,
      worker: compositor ? compositor.worker : null,
    };
    $("bubbleBtn").disabled = !compositor;
    $("bubbleBtn").textContent = t("hideBubble");
    $("pauseBtn").textContent = t("pause");
    $("recording").classList.remove("paused");
    if (settings.sysOn && !display.getAudioTracks().length) warn(t("noSystemAudio"));
    screenTrack.addEventListener("ended", stopRecording);
    if (compositor) compositor.worker.onmessage = (e) => { if (e.data.type === "screen-ended") stopRecording(); };
    recorder.onstop = finishRecording;
    recorder.onerror = (e) => { warn(t("failed") + (e.error ? e.error.message : "")); stopRecording(); };

    await countdown(3);
    if (screenTrack.readyState === "ended") { cleanup(); show("setup"); return; }
    recorder.start(1000);
    session.since = performance.now();
    session.clock = setInterval(updateClock, 250);
    updateClock();
    show("recording");
  }

  function updateClock() {
    if (!session) return;
    const now = session.paused ? 0 : performance.now() - session.since;
    $("timer").textContent = formatTime(session.elapsed + now);
  }

  function togglePause() {
    if (!session || session.recorder.state === "inactive") return;
    if (session.paused) {
      session.recorder.resume();
      session.since = performance.now();
      session.paused = false;
    } else {
      session.recorder.pause();
      session.elapsed += performance.now() - session.since;
      session.paused = true;
    }
    $("recording").classList.toggle("paused", session.paused);
    $("pauseBtn").textContent = session.paused ? t("resume") : t("pause");
    updateClock();
  }

  function toggleBubble() {
    if (!session || !session.worker) return;
    session.bubbleShown = !session.bubbleShown;
    session.worker.postMessage({ type: "look", show: session.bubbleShown });
    $("bubbleBtn").textContent = session.bubbleShown ? t("hideBubble") : t("showBubble");
    $("bubblePreview").classList.toggle("hidden", !session.bubbleShown);
  }

  function stopRecording() {
    if (!session || session.stopping) return;
    session.stopping = true;
    if (!session.paused) session.elapsed += performance.now() - session.since;
    clearInterval(session.clock);
    if (session.recorder.state !== "inactive") session.recorder.stop();
    else finishRecording();
  }

  function cleanup() {
    if (!session) return;
    stopStream(session.display);
    if (session.compositor) {
      session.compositor.worker.postMessage({ type: "stop" });
      setTimeout(() => session && session.compositor && session.compositor.worker.terminate(), 500);
    }
    if (session.audio.ctx) session.audio.ctx.close();
    $("bubblePreview").classList.remove("hidden");
  }

  function finishRecording() {
    if (!session) return;
    const type = (session.mimeType || "video/webm").split(";")[0];
    const blob = new Blob(session.chunks, { type });
    const ext = type.includes("mp4") ? "mp4" : "webm";
    const stamp = new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "-");
    const url = URL.createObjectURL(blob);
    const duration = formatTime(session.elapsed);
    const worker = session.compositor && session.compositor.worker;
    cleanup();
    if (worker) setTimeout(() => worker.terminate(), 500);
    session = null;
    const result = $("result");
    if (result.dataset.url) URL.revokeObjectURL(result.dataset.url);
    result.src = url;
    result.dataset.url = url;
    const link = $("downloadLink");
    link.href = url;
    link.download = `bubblecast_${stamp}.${ext}`;
    $("fileInfo").textContent = TEXT[lang].size_info((blob.size / 1048576).toFixed(1), duration, ext.toUpperCase());
    show("done");
  }

  // ---------- wiring ----------

  function bind() {
    $("lang").onclick = () => { lang = lang === "ru" ? "en" : "ru"; settings.lang = lang; saveSettings(); applyLanguage(); };
    $("camOn").checked = settings.camOn;
    $("micOn").checked = settings.micOn;
    $("sysOn").checked = settings.sysOn;
    $("camOn").onchange = (e) => { settings.camOn = e.target.checked; saveSettings(); openCamera(); };
    $("micOn").onchange = (e) => { settings.micOn = e.target.checked; saveSettings(); openMic(); };
    $("sysOn").onchange = (e) => { settings.sysOn = e.target.checked; saveSettings(); };
    $("camSelect").onchange = (e) => { settings.camId = e.target.value; saveSettings(); openCamera(); };
    $("micSelect").onchange = (e) => { settings.micId = e.target.value; saveSettings(); openMic(); };
    document.querySelectorAll("button[data-pos]").forEach((b) => { b.onclick = () => { settings.pos = b.dataset.pos; saveSettings(); applyBubbleLook(); }; });
    document.querySelectorAll("button[data-size]").forEach((b) => { b.onclick = () => { settings.size = b.dataset.size; saveSettings(); applyBubbleLook(); }; });
    $("startBtn").onclick = startRecording;
    $("pauseBtn").onclick = togglePause;
    $("bubbleBtn").onclick = toggleBubble;
    $("stopBtn").onclick = stopRecording;
    $("againBtn").onclick = () => show("setup");
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
      navigator.mediaDevices.addEventListener("devicechange", fillDevices);
    }
  }

  bind();
  applyLanguage();
  applyBubbleLook();
  if (!canCapture) warn(t("noBrowser"));
  else { openCamera(); openMic(); }
})();
