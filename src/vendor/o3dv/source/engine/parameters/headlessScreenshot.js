import { Viewer } from '../viewer/viewer.js';
import { ParameterConverter } from './parameterlist.js';
import { areMeshesSimilar } from './featureCompare';
import { DownloadUrlAsFile } from '../../website/utils.js';
import { addScreenshot, addImageToScreenshot } from "./screenshotApi";

/**
 * Erzeugt Screenshots im Hintergrund (ohne sichtbaren ViewerPage-UI).
 * @param {File[]} files - CAD-Dateien als File-Objekte
 * @param {Array} settingsList - Liste der Settings (Kamera, Sichtbarkeit, etc.)
 * @param {string} cadFileName - Name der CAD-Datei
 * @param {number} projectId
 * @param {number} pipelineId
 */
export async function createHeadlessScreenshots(files, settingsList, cadFileName, projectId, pipelineId) {
  // 1. Unsichtbares Canvas erzeugen
  const canvas = document.createElement('canvas');
  canvas.width = 1920;
  canvas.height = 1080;
  canvas.style.display = 'none';
  document.body.appendChild(canvas);

  // 2. Viewer initialisieren
  const viewer = new Viewer();
  viewer.Init(canvas);

  // 3. Modell laden (wie in ViewerPage)
  // Hier musst du ggf. deinen Loader anpassen!
  // Beispiel:
  // await viewer.LoadModelFromFiles(files);

  // 4. Für jedes Setting Screenshot erzeugen
  for (const setting of settingsList) {
    try {
      // Kamera setzen
      if (setting.camera) {
        viewer.SetCamera(ParameterConverter.StringToCamera(setting.camera));
      }

      // Sichtbarkeit setzen (wie in CreateScreenshots)
      // ... hier ggf. Meshes suchen und Sichtbarkeit setzen ...

      // Rendern & Screenshot erzeugen
      viewer.Render();
      const url = viewer.GetImageAsDataUrl(1920, 1080, true);
      DownloadUrlAsFile(url, `screenshot:P${pipelineId}_S${setting.name}.png`);
      const blob = dataURLtoBlob(url);

      // Screenshot-Eintrag anlegen (optional)
      const screenshotMeta = {
        name: setting.name || `screenshot_P${pipelineId}_S${setting.name}.png` || `Screenshot_${setting.id}`,
        CAD_file_name: cadFileName,
        file_type: "image/png",
        setting_id: setting.id
      };
      const { screenshot_id } = await addScreenshot(screenshotMeta);
      await addImageToScreenshot(screenshot_id, blob);

    } catch (err) {
      console.error("Fehler beim Screenshot für Setting", setting, err);
    }
  }

  // 5. Canvas wieder entfernen
  document.body.removeChild(canvas);
}

// Hilfsfunktion: DataURL zu Blob (wie in viewerApi.js)
function dataURLtoBlob(dataurl) {
  const arr = dataurl.split(',');
  const mime = arr[0].match(/:(.*?);/)[1];
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) u8arr[n] = bstr.charCodeAt(n);
  return new Blob([u8arr], { type: mime });
}