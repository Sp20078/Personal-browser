'use strict';

/* Orbit auto-update. Reads latest.yml (Windows installer) and latest-linux.yml (AppImage) from GitHub Releases. */
function initAutoUpdate({ app, dialog, getWindow }) {
  if (!app.isPackaged) return false;
  // The portable Windows .exe runs from a temporary folder and cannot update itself.
  if (process.env.PORTABLE_EXECUTABLE_DIR) return false;
  let autoUpdater;
  try {
    autoUpdater = require('electron-updater').autoUpdater;
  } catch {
    return false;
  }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('error', () => { /* offline, or no release file yet */ });
  autoUpdater.on('update-downloaded', async (info) => {
    const win = getWindow();
    if (!win || win.isDestroyed()) return;
    try {
      const { response } = await dialog.showMessageBox(win, {
        type: 'info',
        buttons: ['Restart now', 'Later'],
        defaultId: 0,
        cancelId: 1,
        title: 'Orbit update ready',
        message: `Orbit ${info.version} is ready to install.`,
        detail: 'Restart Orbit to use the new version.'
      });
      if (response === 0) autoUpdater.quitAndInstall();
    } catch { /* keep the app running if the dialog cannot open */ }
  });
  setTimeout(() => { autoUpdater.checkForUpdates().catch(() => {}); }, 4000);
  return true;
}

module.exports = { initAutoUpdate };
