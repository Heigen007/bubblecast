// Interface texts. English and Russian; add a language by copying a block.
window.BC_TEXT = {
  en: {
    tagline: "Screen, voice and a camera bubble. Free, no limits.",
    screen: "Screen", camera: "Camera bubble", mic: "Microphone", system: "Computer sound",
    systemNote: "Windows only for now", size: "Bubble size", dragHint: "Drag the bubble anywhere on the screen.",
    folder: "Save to", change: "Change", start: "Start recording", stop: "Stop", pause: "Pause", resume: "Resume",
    hotkeys: "Hotkeys work from any app", hkRecord: "start / stop", hkPause: "pause", hkBubble: "show / hide bubble", hkNotes: "show / hide notes",
    notes: "Notes for you", notesNote: "A script or cheat sheet next to the screen. It never gets into the video.", notesOpen: "Open notes", notesPick: "Choose file", notesEmpty: "No file yet", notesReload: "Reload", bigger: "A+", smaller: "A−",
    saved: "Saved", play: "Play", showFolder: "Show in folder", defaultDevice: "Default",
    camDenied: "No access to the camera. Check privacy settings or record without the bubble.",
    micDenied: "No access to the microphone. Check privacy settings or record without voice.",
    failed: "Recording failed: ", hideBubble: "Hide bubble", showBubble: "Show bubble",
    noSystemAudio: "Computer sound is not available here, the video has the microphone only.",
  },
  ru: {
    tagline: "Экран, голос и кружок с камеры. Бесплатно, без ограничений.",
    screen: "Экран", camera: "Кружок с камеры", mic: "Микрофон", system: "Звук компьютера",
    systemNote: "Пока только в Windows", size: "Размер кружка", dragHint: "Кружок можно перетащить мышкой в любое место экрана.",
    folder: "Сохранять в", change: "Изменить", start: "Начать запись", stop: "Стоп", pause: "Пауза", resume: "Дальше",
    hotkeys: "Горячие клавиши работают из любой программы", hkRecord: "начать / остановить", hkPause: "пауза", hkBubble: "показать / скрыть кружок", hkNotes: "показать / скрыть шпаргалку",
    notes: "Шпаргалка", notesNote: "Сценарий или подсказки рядом с экраном. В видео не попадают.", notesOpen: "Открыть шпаргалку", notesPick: "Выбрать файл", notesEmpty: "Файл не выбран", notesReload: "Обновить", bigger: "A+", smaller: "A−",
    saved: "Сохранено", play: "Открыть", showFolder: "Показать в папке", defaultDevice: "По умолчанию",
    camDenied: "Нет доступа к камере. Проверьте настройки конфиденциальности или запишите без кружка.",
    micDenied: "Нет доступа к микрофону. Проверьте настройки конфиденциальности или запишите без голоса.",
    failed: "Запись не удалась: ", hideBubble: "Скрыть кружок", showBubble: "Показать кружок",
    noSystemAudio: "Звук компьютера здесь недоступен, в видео будет только микрофон.",
  },
};
window.bcT = (lang, key) => (window.BC_TEXT[lang] || window.BC_TEXT.en)[key] || key;
window.bcApplyText = (lang) => {
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = window.bcT(lang, el.dataset.i18n); });
  document.querySelectorAll("[data-i18n-title]").forEach((el) => { el.title = window.bcT(lang, el.dataset.i18nTitle); });
};
