// Round camera window: shows the camera, can be dragged anywhere, resized and hidden.
(async function () {
  const api = window.bubblecast;
  const video = document.getElementById("cam");
  const root = document.getElementById("bubble");
  let { settings } = await api.getSettings();
  let stream = null;
  let currentCam = null;

  async function openCamera() {
    if (currentCam === settings.camId && stream) return;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    currentCam = settings.camId;
    if (!settings.camOn) return;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: settings.camId ? { exact: settings.camId } : undefined, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      video.srcObject = stream;
    } catch (error) {
      console.error("camera", error);
    }
  }

  function applySize() {
    document.querySelectorAll("[data-size]").forEach((b) => b.classList.toggle("on", b.dataset.size === settings.size));
  }

  // Dragging by hand: drag regions swallow hover, and the size buttons need hover.
  let drag = null;
  root.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    drag = { dx: e.screenX - window.screenX, dy: e.screenY - window.screenY };
    root.setPointerCapture(e.pointerId);
  });
  root.addEventListener("pointermove", (e) => {
    if (drag) api.moveBubble(e.screenX - drag.dx, e.screenY - drag.dy);
  });
  const drop = () => { if (drag) { drag = null; api.bubbleDropped(); } };
  root.addEventListener("pointerup", drop);
  root.addEventListener("pointercancel", drop);

  document.querySelectorAll("[data-size]").forEach((b) => { b.onclick = () => api.setBubbleSize(b.dataset.size); });
  document.getElementById("hide").onclick = () => api.toggleBubble();

  api.onSettings((next) => {
    const camChanged = next.camId !== settings.camId || next.camOn !== settings.camOn;
    settings = next;
    applySize();
    window.bcApplyText(settings.lang);
    if (camChanged) { currentCam = null; openCamera(); }
  });
  window.bcApplyText(settings.lang);
  applySize();
  openCamera();
})();
