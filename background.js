// src/background.js
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((err) => console.error("sidePanel behavior failed:", err));
