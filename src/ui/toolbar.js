// Small bar shown while recording. It is hidden from the recording itself.
(async function () {
  const api = window.bubblecast;
  const { settings, state: initial } = await api.getSettings();
  const lang = settings.lang;
  window.bcApplyText(lang);
  const t = (key) => window.bcT(lang, key);
  const format = (ms) => {
    const s = Math.floor(ms / 1000);
    const h = Math.floor(s / 3600);
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  };
  api.onTick((ms) => { document.getElementById("timer").textContent = format(ms); });
  const showState = (state) => {
    document.getElementById("toolbar").classList.toggle("paused", state.paused);
    document.getElementById("pause").textContent = state.paused ? t("resume") : t("pause");
    document.getElementById("bubble").textContent = state.bubbleShown ? t("hideBubble") : t("showBubble");
  };
  api.onState(showState);
  showState(initial);
  document.getElementById("pause").onclick = () => api.toolbarCommand("pause");
  document.getElementById("bubble").onclick = () => api.toolbarCommand("bubble");
  document.getElementById("stop").onclick = () => api.toolbarCommand("record");
})();
