// src/vendor/o3dv/source/engine/parameters/viewerApi.js

import { ParameterConverter } from './parameterlist.js';
import { DownloadUrlAsFile } from '../../website/utils.js';
import { addScreenshot, addImageToScreenshot } from "./screenshotApi";
import { areMeshesSimilar, areMeshesAdvanced, normalizedFeatureDistance, weightedFeatureDistance } from './featureCompare';
import { compressSync } from 'fflate';
import * as THREE from 'three';

const API_BASE_URL = "http://localhost:8000/api/viewer";
const API_URL = "http://localhost:8000/api";


// Hilfsfunktion: DataURL zu Blob
function dataURLtoBlob(dataurl) {
  const arr = dataurl.split(',');
  const mime = arr[0].match(/:(.*?);/)[1];
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) u8arr[n] = bstr.charCodeAt(n);
  return new Blob([u8arr], { type: mime });
}


// Toleranz für Fingerprint-Vergleich - angepasst für bessere Genauigkeit
const FP_TOLERANCE = 30; // Reduziert von 150 auf 0.1 für präziseres Matching

/**
 * Erstellt Screenshots aus der Pipeline.
 * Sichtbarkeit: Nur Meshes mit übereinstimmendem Fingerprint und flag=true sind sichtbar.
 * Unbekannte Meshes werden per einmaligem Dialog sichtbar/unsichtbar geschaltet.
 */
export async function CreateScreenshots(viewer, projectId, pipelineId, cadFileName, settingsList = null) {
  console.log("🎬 Starting CreateScreenshots for pipeline:", pipelineId);
  
  // 1) Settings laden, falls nicht übergeben
  if (settingsList === null) {
    const pipelines = await listViewerSettingsAPI(projectId);
    const pipeline = pipelines.find(x => x.pipeline_id === pipelineId);
    if (!pipeline) {
      console.error("❌ Pipeline not found:", pipelineId);
      return;
    }
    settingsList = pipeline.settings;
  }
  
  console.log("📋 Processing", settingsList.length, "settings");

  // 2) Ursprungs-Kamera & Sichtbarkeit sichern
  const startCamera = viewer.GetCamera();
  const startVisibility = [];
  const allMeshes = [];
  viewer.mainModel.EnumerateMeshesAndLines(mesh => {
    if (mesh) {
      allMeshes.push(mesh);
      startVisibility.push(mesh.visible);
    }
  });
  
  console.log("📊 Found", allMeshes.length, "meshes in model");

  // 3) Parallele Listen von UserData und Mesh-Objekten
  const muds = [];
  const meshes = [];
  viewer.EnumerateMeshesAndLinesUserData(mud => { if (mud) muds.push(mud); });
  viewer.mainModel.EnumerateMeshesAndLines(mesh => { if (mesh) meshes.push(mesh); });
  
  console.log("🔗 UserData entries:", muds.length, "| Mesh entries:", meshes.length);

  // 4) Für jedes gespeicherte Setting...
  for (let settingIndex = 0; settingIndex < settingsList.length; settingIndex++) {
    const setting = settingsList[settingIndex];
    console.log(`\n📸 Processing Setting ${settingIndex + 1}/${settingsList.length}:`, setting.name);
    
    try {
      // 4a) Kamera wiederherstellen
      if (setting.camera) {
        try {
          viewer.SetCamera(ParameterConverter.StringToCamera(setting.camera));
          console.log("📷 Camera applied successfully");
        } catch (err) {
          console.warn("❌ Camera parse error:", err);
        }
      }

      // 4b) Gespeicherte Fingerprints parsen (unterstützt beide Formate: x,y,z und x,y,z,r,v)
      const saved = (setting.visibility || []).map(entry => {
        const [coordStr, flag] = entry.split('|');
        const coords = coordStr.split(',').map(v => parseFloat(v));
        
        // Rückwärtskompatibilität: Alte Formate (x,y,z) erweitern
        if (coords.length === 3) {
          // Für alte Einträge: Radius und Volumen auf 0 setzen (werden ignoriert beim Vergleich)
          coords.push(0, 0); // [x, y, z, 0, 0]
          console.log(`🔄 Legacy format detected for entry, extended to: [${coords.join(', ')}]`);
        } else if (coords.length !== 5) {
          console.warn(`⚠️ Invalid coordinate format: expected 3 or 5 values, got ${coords.length}: [${coords.join(', ')}]`);
          return null;
        }
        
        const visibilityState = { coords, vis: flag === "true" };
        console.log(`💾 Saved entry: [${coords.map(c => c.toFixed(3)).join(', ')}] -> visible: ${visibilityState.vis}`);
        return visibilityState;
      }).filter(item => item !== null); // Ungültige Einträge herausfiltern
      
      console.log("💾 Loaded", saved.length, "saved visibility states");
      
      // Analyse der gespeicherten Sichtbarkeitszustände
      const savedVisibleCount = saved.filter(s => s.vis === true).length;
      const savedHiddenCount = saved.filter(s => s.vis === false).length;
      console.log(`📊 Saved visibility analysis: ${savedVisibleCount} visible, ${savedHiddenCount} hidden`);
      
      if (savedVisibleCount === 0) {
        console.warn("⚠️ WARNING: All saved meshes are marked as HIDDEN! This will result in an empty screenshot.");
      }

      // 4c) Aktuelle MeshData mit Fingerprint berechnen (verbesserte Fehlerbehandlung)
      const meshData = [];
      let skippedMeshes = 0;
      
      for (let i = 0; i < muds.length && i < meshes.length; i++) {
        const mud = muds[i];
        const mesh = meshes[i];
        
        if (!mud || !mesh) {
          console.warn(`⚠️ Missing data for mesh ${i}: mud=${!!mud}, mesh=${!!mesh}`);
          skippedMeshes++;
          continue;
        }
        
        try {
          // Bessere Validierung der MUD-Daten
          if (!mud.originalMeshInstance || !mud.originalMeshInstance.id) {
            console.warn(`⚠️ Invalid originalMeshInstance for mesh ${i}`);
            skippedMeshes++;
            continue;
          }
          
          const sph = viewer.GetBoundingSphere(m =>
            m.originalMeshInstance.id.GetKey() === mud.originalMeshInstance.id.GetKey()
          );
          
          // Zusätzlich BoundingBox für Volumen-Berechnung holen
          const bbox = viewer.GetBoundingBox(m =>
            m.originalMeshInstance.id.GetKey() === mud.originalMeshInstance.id.GetKey()
          );
          
          if (sph && sph.center && bbox && bbox.min && bbox.max &&
              typeof sph.center.x === 'number' && 
              typeof sph.center.y === 'number' && 
              typeof sph.center.z === 'number' &&
              typeof sph.radius === 'number') {
            
            const coords = [sph.center.x, sph.center.y, sph.center.z];
            
            // Bounding Box Volumen berechnen
            const width = bbox.max.x - bbox.min.x;
            const height = bbox.max.y - bbox.min.y;
            const depth = bbox.max.z - bbox.min.z;
            const volume = width * height * depth;
            
            // Zusätzliche Validierung: Keine NaN oder Infinity-Werte
            if (coords.some(c => !isFinite(c)) || !isFinite(sph.radius) || !isFinite(volume)) {
              console.warn(`⚠️ Invalid coordinates/features for mesh ${i}: coords=[${coords.join(', ')}], radius=${sph.radius}, volume=${volume}`);
              skippedMeshes++;
              continue;
            }
            
            meshData.push({
              mesh: mesh,
              coords: coords,
              radius: sph.radius,
              volume: volume,
              index: i
            });
            console.log(`📐 Mesh ${i}: coords=[${coords.map(c => c.toFixed(3)).join(', ')}], radius=${sph.radius.toFixed(3)}, volume=${volume.toFixed(3)}`);
          } else {
            console.warn(`⚠️ Invalid bounding sphere/box for mesh ${i}:`, { sph, bbox });
            skippedMeshes++;
          }
        } catch (err) {
          console.warn(`❌ Error getting bounding sphere for mesh ${i}:`, err.message);
          skippedMeshes++;
        }
      }
      
      if (skippedMeshes > 0) {
        console.warn(`⚠️ Skipped ${skippedMeshes} meshes due to errors`);
      }
      
      console.log("📏 Successfully processed", meshData.length, "mesh coordinates");
      
      // Debug: Koordinaten-Analyse durchführen
      if (meshData.length > 0 && saved.length > 0) {
        const currentCoords = meshData.map(md => [md.coords[0], md.coords[1], md.coords[2], md.radius, md.volume]);
        const savedCoords = saved.map(s => s.coords);
        analyzeCoordinateDistribution(currentCoords, savedCoords);
      }

      // 4d) Unbekannte zählen und einmalig fragen
      let defaultUnknownVis = false;
      const unknownMeshes = [];
      const matchedMeshes = [];
      
      meshData.forEach(md => {
        const match = saved.find(s => {
          // Zuerst: Legacy-Vergleich (nur Position) - dieser funktioniert zuverlässig
          const legacyMatch = areMeshesSimilar(
            { center: { x: s.coords[0], y: s.coords[1], z: s.coords[2] } },
            { center: { x: md.coords[0], y: md.coords[1], z: md.coords[2] } },
            FP_TOLERANCE
          );
          
          // Falls Legacy-Match gefunden: zusätzlich erweiterte Prüfung bei 5D-Vektoren
          if (legacyMatch && s.coords.length === 5 && md.coords.length >= 3) {
            console.log(`🔍 Legacy match found for Mesh ${md.index}, checking with 5D features...`);
            
            const advancedMatch = areMeshesAdvanced(
              { 
                center: { x: s.coords[0], y: s.coords[1], z: s.coords[2] }, 
                radius: s.coords[3], 
                volume: s.coords[4] 
              },
              { 
                center: { x: md.coords[0], y: md.coords[1], z: md.coords[2] }, 
                radius: md.radius, 
                volume: md.volume 
              },
              FP_TOLERANCE * 5, // Größere Toleranz für 5D-Features
              { position: 1.0, radius: 0.1, volume: 0.01 } // Angepasste Gewichtungen für euklidische Distanz
            );
            
            if (!advancedMatch) {
              console.log(`⚠️ 5D-Check failed for Mesh ${md.index}, using legacy match anyway`);
            }
            
            return legacyMatch; // Legacy-Match hat Priorität
          }
          
          return legacyMatch;
        });
        
        if (match) {
          matchedMeshes.push({ meshData: md, savedData: match });
        } else {
          unknownMeshes.push(md);
        }
      });
      
      console.log(`🎯 Matching results: ${matchedMeshes.length} matched, ${unknownMeshes.length} unknown`);
      
      if (unknownMeshes.length > 0) {
        console.log("❓ Unknown meshes:", unknownMeshes.map(um => `Mesh ${um.index}: [${um.coords.map(c => c.toFixed(3)).join(', ')}]`));
        defaultUnknownVis = confirm(
          `Es wurden ${unknownMeshes.length} unbekannte Mesh(es) gefunden.\n` +
          `OK = sichtbar, Abbrechen = unsichtbar`
        );
        console.log("👤 User choice for unknown meshes:", defaultUnknownVis ? "visible" : "hidden");
      }

      // 4e) Sichtbarkeit anwenden mit detailliertem Logging
      let visibleCount = 0;
      let hiddenCount = 0;
      
      meshData.forEach(({ mesh, coords, radius, volume, index }) => {
        const match = saved.find(s => {
          // Zuerst: Legacy-Vergleich (nur Position) - dieser funktioniert zuverlässig
          const legacyMatch = areMeshesSimilar(
            { center: { x: s.coords[0], y: s.coords[1], z: s.coords[2] } },
            { center: { x: coords[0], y: coords[1], z: coords[2] } },
            FP_TOLERANCE
          );
          
          // Falls Legacy-Match gefunden: zusätzlich erweiterte Prüfung bei 5D-Vektoren
          if (legacyMatch && s.coords.length === 5) {
            const advancedMatch = areMeshesAdvanced(
              { 
                center: { x: s.coords[0], y: s.coords[1], z: s.coords[2] }, 
                radius: s.coords[3], 
                volume: s.coords[4] 
              },
              { 
                center: { x: coords[0], y: coords[1], z: coords[2] }, 
                radius: radius, 
                volume: volume 
              },
              FP_TOLERANCE * 5, // Größere Toleranz für 5D-Features
              { position: 1.0, radius: 0.1, volume: 0.01 } // Angepasste Gewichtungen für euklidische Distanz
            );
            
            if (!advancedMatch) {
              console.log(`⚠️ 5D-Check failed for Mesh ${index}, using legacy match anyway`);
            }
            
            return legacyMatch; // Legacy-Match hat Priorität
          }
          
          return legacyMatch;
        });
        
        const shouldBeVisible = match ? match.vis : defaultUnknownVis;
        mesh.visible = shouldBeVisible;
        
        if (shouldBeVisible) {
          visibleCount++;
          if (match) {
            console.log(`👁️ Mesh ${index}: VISIBLE (matched coords: [${match.coords.map(c => c.toFixed(3)).join(', ')}])`);
          } else {
            console.log(`👁️ Mesh ${index}: VISIBLE (unknown - user choice)`);
          }
        } else {
          hiddenCount++;
          if (match) {
            console.log(`🙈 Mesh ${index}: HIDDEN (matched coords: [${match.coords.map(c => c.toFixed(3)).join(', ')}], saved as invisible)`);
          } else {
            console.log(`🙈 Mesh ${index}: HIDDEN (unknown - user choice)`);
          }
        }
      });
      
      console.log(`📊 Final visibility: ${visibleCount} visible, ${hiddenCount} hidden`);
      
      // Warnung wenn keine Meshes sichtbar sind
      if (visibleCount === 0) {
        console.warn("⚠️ WARNING: No meshes are visible! Screenshot will be empty.");
      }

      // 4f) Render & Screenshot
      viewer.Render();
      
      // Kurze Pause für stabiles Rendering
      await new Promise(resolve => setTimeout(resolve, 100));
      
      const url = viewer.GetImageAsDataUrl(1920, 1080, true);
      DownloadUrlAsFile(url, `screenshot_P${pipelineId}_S${setting.name}.png`);
      const blob = dataURLtoBlob(url);
      
      console.log("📸 Screenshot created successfully");
      
      // Screenshot-Eintrag anlegen
      const screenshotMeta = {
        name: setting.name || `Screenshot_${setting.id}`,
        CAD_file_name: cadFileName,
        file_type: "image/png",
        setting_id: setting.id
      };
      
      try {
        const { screenshot_id } = await addScreenshot(screenshotMeta);
        await addImageToScreenshot(screenshot_id, blob);
        console.log("✅ Screenshot uploaded successfully");
      } catch (uploadErr) {
        console.error("❌ Upload failed:", uploadErr);
      }
      
    } catch (err) {
      console.error(`❌ Error processing setting ${setting.name}:`, err);
    }
  }

  // 5) Ursprungs-Zustand wiederherstellen
  console.log("🔄 Restoring original state...");
  viewer.SetCamera(startCamera);
  allMeshes.forEach((mesh, i) => {
    mesh.visible = startVisibility[i];
  });
  viewer.Render();
  
  console.log("✅ CreateScreenshots completed");
}



/**
 * Speichert ein neues Setting in einer Pipeline.
 * Jeder Eintrag im visibility-Array ist "x,y,z|true" oder "x,y,z|false".
 */
export async function saveViewerSettingsAPI(
  viewer,
  projectId = null,
  pipelineId = null,
  name = "NoName",
  opNumber = 0,
  type = "input"
) {
  if (!viewer || typeof viewer.GetCamera !== "function") {
    console.error("❌ Viewer ist ungültig.");
    return;
  }

  // IDs prüfen
  if (!projectId || isNaN(projectId)) {
    alert("❗ Keine gültige Projekt-ID.");
    return;
  }
  if (!pipelineId || isNaN(pipelineId)) {
    alert("❗ Keine gültige Pipeline-ID.");
    return;
  }
  if (!name?.trim()) {
    alert("❗ Kein gültiger Name eingegeben.");
    return;
  }

  // Kamera serialisieren
  const cameraString = ParameterConverter.CameraToString(viewer.GetCamera());

  // MUDs und Meshes parallel sammeln
  const muds = [];
  const meshes = [];
  viewer.EnumerateMeshesAndLinesUserData(mud => { if (mud) muds.push(mud); });
  viewer.mainModel.EnumerateMeshesAndLines(mesh => { if (mesh) meshes.push(mesh); });

  // BoundingSphere-Mittelpunkte + Sichtbarkeit zusammenführen (verbesserte Validierung)
  const visibilityStates = [];
  let validMeshCount = 0;
  let skippedMeshCount = 0;
  
  muds.forEach((mud, i) => {
    try {
      if (!mud || !mud.originalMeshInstance || !mud.originalMeshInstance.id) {
        console.warn(`⚠️ Invalid MUD data for index ${i}`);
        skippedMeshCount++;
        return;
      }
      
      const sph = viewer.GetBoundingSphere(m =>
        m.originalMeshInstance.id.GetKey() === mud.originalMeshInstance.id.GetKey()
      );
      
      // Zusätzlich BoundingBox für Volumen-Berechnung holen
      const bbox = viewer.GetBoundingBox(m =>
        m.originalMeshInstance.id.GetKey() === mud.originalMeshInstance.id.GetKey()
      );
      
      if (!sph || !sph.center || !bbox || !bbox.min || !bbox.max ||
          typeof sph.center.x !== 'number' || 
          typeof sph.center.y !== 'number' || 
          typeof sph.center.z !== 'number' ||
          typeof sph.radius !== 'number') {
        console.warn(`⚠️ Invalid bounding sphere/box for index ${i}:`, { sph, bbox });
        skippedMeshCount++;
        return;
      }
      
      const { x, y, z } = sph.center;
      const radius = sph.radius;
      
      // Bounding Box Volumen berechnen
      const width = bbox.max.x - bbox.min.x;
      const height = bbox.max.y - bbox.min.y;
      const depth = bbox.max.z - bbox.min.z;
      const volume = width * height * depth;
      
      // Validierung auf finite Werte
      if (!isFinite(x) || !isFinite(y) || !isFinite(z) || !isFinite(radius) || !isFinite(volume)) {
        console.warn(`⚠️ Non-finite coordinates/features for index ${i}: [${x}, ${y}, ${z}, ${radius}, ${volume}]`);
        skippedMeshCount++;
        return;
      }
      
      // Erweiterte Koordinaten: x,y,z,radius,volume
      const coords = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)},${radius.toFixed(3)},${volume.toFixed(3)}`;
      const vis = (meshes[i] && meshes[i].visible) ? "true" : "false";
      visibilityStates.push(`${coords}|${vis}`);
      validMeshCount++;
      
    } catch (err) {
      console.warn(`❌ Error processing mesh ${i} for visibility state:`, err.message);
      skippedMeshCount++;
    }
  });
  
  console.log(`💾 Saved visibility for ${validMeshCount} meshes (skipped ${skippedMeshCount})`);
  
  if (visibilityStates.length === 0) {
    console.error("❌ No valid visibility states found!");
    alert("❗ Fehler: Keine gültigen Mesh-Daten gefunden.");
    return;
  }

  // Payload & POST
  const payload = {
    settings: [
      {
        camera:     cameraString,
        visibility: visibilityStates,
        OpNummer:   opNumber,
        PPtyp:      type
      }
    ]
  };
  const resp = await fetch(
    `${API_BASE_URL}/${projectId}/add_settings/${pipelineId}/${encodeURIComponent(name)}/`,
    {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify(payload)
    }
  );
  if (!resp.ok) throw new Error("❌ Fehler beim Speichern.");
}

/**
 * Erstellt eine neue Pipeline.
 */
export async function createPipelineAPI(projectId, name = "noName") {
  const resp = await fetch(
    `${API_BASE_URL}/${projectId}/create_pipeline/${encodeURIComponent(name)}`,
    { method: "POST" }
  );
  if (!resp.ok) throw new Error("❌ Fehler beim Erstellen der Pipeline.");
  const { pipeline_id } = await resp.json();
  return pipeline_id;
}

/**
 * Löscht eine Pipeline.
 */
export async function deletePipelineAPI(projectId, pipelineId) {
  const resp = await fetch(
    `${API_BASE_URL}/${projectId}/delete_pipeline/${pipelineId}`,
    { method: "DELETE" }
  );
  if (!resp.ok) throw new Error("❌ Fehler beim Löschen der Pipeline.");
}

/**
 * Löscht ein einzelnes Setting.
 */
export async function deleteSingleSetting(projectId, settingId) {
  const resp = await fetch(
    `${API_BASE_URL}/${projectId}/delete_setting/${settingId}`,
    { method: "DELETE" }
  );
  if (!resp.ok) throw new Error("❌ Fehler beim Löschen des Settings.");
}

/**
 * Reordert Settings.
 */
export async function reorderSettingsAPI(projectId, pipelineId, newOrderArray) {
  const resp = await fetch(
    `${API_BASE_URL}/${projectId}/reorder_settings/${pipelineId}`,
    {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify(newOrderArray)
    }
  );
  if (!resp.ok) throw new Error("❌ Fehler beim Aktualisieren der Reihenfolge.");
}

/**
 * Alle Pipelines eines Projekts inkl. Settings (mit OpNummer und PPtyp)
 */
export async function listViewerSettingsAPI(projectId) {
  const res = await fetch(`${API_BASE_URL}/${projectId}/pipelines`);
  console.log("listViewerSettingsAPI", res);
  if (!res.ok) throw new Error("Fehler beim Laden der Pipelines");
  const data = await res.json();
  return data.map(pipeline => ({
    pipeline_id: pipeline.pipeline_id,
    pipeline_name: pipeline.pipeline_name,
    settings: (pipeline.settings || []).map(s => ({
      id: s.id,
      name: s.name,
      camera: s.camera,
      visibility: s.visibility,
      order: s.order,
      opNumber: s.OpNummer, // Mapping Backend → Frontend
      type: s.PPtyp         // Mapping Backend → Frontend
    }))
  }));
}

/**
 * Einzelne Pipeline inkl. Settings (mit OpNummer und PPtyp)
 */
export async function getSinglePipelineAPI(projectId, pipelineId) {
  const res = await fetch(`${API_BASE_URL}/${projectId}/pipeline/${pipelineId}`);
  if (!res.ok) throw new Error("Fehler beim Laden der Pipeline");
  const pipeline = await res.json();
  return {
    pipeline_id: pipeline.pipeline_id,
    pipeline_name: pipeline.pipeline_name,
    settings: (pipeline.settings || []).map(s => ({
      id: s.id,
      name: s.name,
      camera: s.camera,
      visibility: s.visibility,
      order: s.order,
      opNumber: s.OpNummer,
      type: s.PPtyp
    }))
  };
}

/**
 * Einzelnes Setting einer Pipeline (mit OpNummer und PPtyp)
 */
export async function getSingleSettingAPI(projectId, pipelineId, settingId) {
  const res = await fetch(`${API_BASE_URL}/${projectId}/${pipelineId}/setting/${settingId}`);
  if (!res.ok) throw new Error("Fehler beim Laden des Settings");
  const s = await res.json();
  return {
    id: s.id,
    name: s.name,
    camera: s.camera,
    visibility: s.visibility,
    order: s.order,
    opNumber: s.OpNummer,
    type: s.PPtyp
  };
}

/**
 * Listet alle Projekte.
 */
export async function getProjectsAPI() {
  try {
    const resp = await fetch(`${API_URL}/project/all`);
    if (!resp.ok) throw new Error("Fehler beim Laden der Projekte");
    return await resp.json();
  } catch {
    return [];
  }
}

/**
 * Aktualisiert ein bestehendes Setting.
 */
export async function updateSettingAPI(projectId, settingId, opNumber, type) {
  const resp = await fetch(
    `${API_BASE_URL}/${projectId}/update_setting/${settingId}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        OpNummer: opNumber,
        PPtyp: type
      })
    }
  );
  if (!resp.ok) throw new Error("Fehler beim Aktualisieren des Settings");
  return await resp.json();
}

/**
 * Debug-Utility: Analysiert die Koordinaten-Verteilung und empfiehlt Toleranz-Werte
 */
function analyzeCoordinateDistribution(currentCoords, savedCoords) {
  console.log("\n📊 === COORDINATE ANALYSIS (5D Feature Vectors) ===");
  
  const distances = [];
  const matches = [];
  
  currentCoords.forEach((current, currentIndex) => {
    let closestDistance = Infinity;
    let closestSavedIndex = -1;
    
    savedCoords.forEach((saved, savedIndex) => {
      // Erweiterte Distanz-Berechnung mit gewichteten Features
      const currentVector = current.length >= 5 ? current : [...current, 0, 0];
      const savedVector = saved.length >= 5 ? saved : [...saved, 0, 0];
      
      // Position (x,y,z)
      const positionDistance = Math.sqrt(
        Math.pow(currentVector[0] - savedVector[0], 2) +
        Math.pow(currentVector[1] - savedVector[1], 2) +
        Math.pow(currentVector[2] - savedVector[2], 2)
      );
      
      // Features (radius, volume)
      const radiusDistance = Math.abs(currentVector[3] - savedVector[3]);
      const volumeDistance = Math.abs(currentVector[4] - savedVector[4]);
      
      // Gewichtete Gesamtdistanz
      const totalDistance = 
        (positionDistance * 1.0) +
        (radiusDistance * 0.3) +
        (volumeDistance * 0.2);
      
      if (totalDistance < closestDistance) {
        closestDistance = totalDistance;
        closestSavedIndex = savedIndex;
      }
    });
    
    distances.push(closestDistance);
    matches.push({
      currentIndex,
      savedIndex: closestSavedIndex,
      distance: closestDistance,
      currentCoords: current,
      savedCoords: savedCoords[closestSavedIndex]
    });
  });
  
  distances.sort((a, b) => a - b);
  
  console.log("📏 Weighted distance statistics:");
  console.log("  Min distance:", distances[0]?.toFixed(6) || "N/A");
  console.log("  Max distance:", distances[distances.length - 1]?.toFixed(6) || "N/A");
  console.log("  Median distance:", distances[Math.floor(distances.length / 2)]?.toFixed(6) || "N/A");
  
  // Toleranz-Empfehlungen für gewichtete Distanz
  const toleranceRecommendations = [0.1, 1.0, 5.0, 10.0, 20.0, 50.0];
  console.log("🎯 Weighted tolerance analysis:");
  
  toleranceRecommendations.forEach(tolerance => {
    const matchCount = distances.filter(d => d <= tolerance).length;
    const percentage = (matchCount / distances.length * 100).toFixed(1);
    console.log(`  Tolerance ${tolerance}: ${matchCount}/${distances.length} matches (${percentage}%)`);
  });
  
  console.log("ℹ️ Feature weights: Position=1.0, Radius=0.3, Volume=0.2");
  console.log("==============================================\n");
  
  return { distances, matches };
}

/**
 * Debug-Utility: Exportiert Mesh-Koordinaten für manuellen Vergleich
 */
function exportMeshCoordinatesForDebug(viewer) {
  console.log("\n🔍 === EXPORTING MESH COORDINATES ===");
  
  const muds = [];
  const meshes = [];
  viewer.EnumerateMeshesAndLinesUserData(mud => { if (mud) muds.push(mud); });
  viewer.mainModel.EnumerateMeshesAndLines(mesh => { if (mesh) meshes.push(mesh); });
  
  const coordinates = [];
  
  for (let i = 0; i < muds.length && i < meshes.length; i++) {
    try {
      const mud = muds[i];
      const mesh = meshes[i];
      
      const sph = viewer.GetBoundingSphere(m =>
        m.originalMeshInstance.id.GetKey() === mud.originalMeshInstance.id.GetKey()
      );
      
      if (sph && sph.center) {
        // Auch BoundingBox für Debug-Export holen
        const bbox = viewer.GetBoundingBox(m =>
          m.originalMeshInstance.id.GetKey() === mud.originalMeshInstance.id.GetKey()
        );
        
        let volume = 0;
        if (bbox && bbox.min && bbox.max) {
          const width = bbox.max.x - bbox.min.x;
          const height = bbox.max.y - bbox.min.y;
          const depth = bbox.max.z - bbox.min.z;
          volume = width * height * depth;
        }
        
        const coord = {
          index: i,
          x: sph.center.x,
          y: sph.center.y,
          z: sph.center.z,
          radius: sph.radius,
          volume: volume,
          visible: mesh.visible,
          coords_string: `${sph.center.x.toFixed(3)},${sph.center.y.toFixed(3)},${sph.center.z.toFixed(3)},${sph.radius.toFixed(3)},${volume.toFixed(3)}`
        };
        coordinates.push(coord);
        console.log(`Mesh ${i}: [${coord.coords_string}] visible=${coord.visible}`);
      }
    } catch (err) {
      console.warn(`Error exporting coordinates for mesh ${i}:`, err);
    }
  }
  
  console.log("===============================\n");
  return coordinates;
}

/**
 * Globale Debug-Funktion - kann in der Browser-Konsole aufgerufen werden
 */
window.debugMeshCoordinates = function(viewer) {
  console.log("🔧 DEBUG: Analyzing mesh coordinates...");
  return exportMeshCoordinatesForDebug(viewer);
};

/**
 * Globale Debug-Funktion - Toleranz-Test
 */
window.testMeshTolerance = function(viewer, savedVisibilityArray, testTolerance = 10.0) {
  console.log(`🔧 DEBUG: Testing tolerance ${testTolerance} with 5D feature vectors...`);
  
  const coords = exportMeshCoordinatesForDebug(viewer);
  const currentCoords = coords.map(c => [c.x, c.y, c.z, c.radius, c.volume]);
  
  const savedCoords = savedVisibilityArray.map(entry => {
    const [coordStr] = entry.split('|');
    const coords = coordStr.split(',').map(v => parseFloat(v));
    // Rückwärtskompatibilität: 3D zu 5D erweitern
    return coords.length === 3 ? [...coords, 0, 0] : coords;
  });
  
  return analyzeCoordinateDistribution(currentCoords, savedCoords);
};

/**
 * Globale Debug-Funktion - Gewichtungs-Test
 */
window.testMeshWeights = function(viewer, savedVisibilityArray, weights = { position: 1.0, radius: 0.1, volume: 0.01 }) {
  console.log(`🔧 DEBUG: Testing weights`, weights);
  
  const coords = exportMeshCoordinatesForDebug(viewer);
  
  savedVisibilityArray.forEach((entry, idx) => {
    const [coordStr, visStr] = entry.split('|');
    const savedCoords = coordStr.split(',').map(v => parseFloat(v));
    
    // Rückwärtskompatibilität: 3D zu 5D erweitern
    const savedVector = savedCoords.length === 3 ? [...savedCoords, 0, 0] : savedCoords;
    
    coords.forEach((currentMesh, meshIdx) => {
      const currentVector = [currentMesh.x, currentMesh.y, currentMesh.z, currentMesh.radius, currentMesh.volume];
      
      const distance = weightedFeatureDistance(savedVector, currentVector, weights);
      const isMatch = distance <= 10.0; // Standard-Toleranz
      
      console.log(`Saved[${idx}] vs Current[${meshIdx}]: Distance = ${distance.toFixed(3)}, Match = ${isMatch}`);
      if (isMatch) {
        console.log(`  ✅ MATCH FOUND! Saved: [${savedVector.join(', ')}] Current: [${currentVector.join(', ')}]`);
      }
    });
  });
};

/**
 * Globale Debug-Funktion - Gewichtungen zur Laufzeit setzen
 */
window.setMeshWeights = function(position = 1.0, radius = 0.1, volume = 0.01) {
  console.log(`🔧 DEBUG: Setting new default weights - Position: ${position}, Radius: ${radius}, Volume: ${volume}`);
  
  // Diese Funktion kann später erweitert werden, um die Gewichtungen
  // dynamisch zu ändern, falls nötig
  const newWeights = { position, radius, volume };
  console.log("Use these weights in areMeshesAdvanced() calls:", newWeights);
  return newWeights;
};

/**
 * Globale Debug-Funktion - Analysiert gespeicherte Visibility-Zustände
 */
window.analyzeVisibilityStates = function(savedVisibilityArray) {
  console.log("🔧 DEBUG: Analyzing saved visibility states...");
  
  const visibleEntries = [];
  const hiddenEntries = [];
  
  savedVisibilityArray.forEach((entry, index) => {
    const [coordStr, flag] = entry.split('|');
    const coords = coordStr.split(',').map(v => parseFloat(v));
    const isVisible = flag === "true";
    
    const entryInfo = {
      index,
      coords: coords.map(c => c.toFixed(3)),
      visible: isVisible,
      rawEntry: entry
    };
    
    if (isVisible) {
      visibleEntries.push(entryInfo);
    } else {
      hiddenEntries.push(entryInfo);
    }
  });
  
  console.log(`📊 Total entries: ${savedVisibilityArray.length}`);
  console.log(`👁️ Visible entries: ${visibleEntries.length}`);
  console.log(`🙈 Hidden entries: ${hiddenEntries.length}`);
  
  if (visibleEntries.length > 0) {
    console.log("\n👁️ VISIBLE ENTRIES:");
    visibleEntries.forEach(entry => {
      console.log(`  ${entry.index}: [${entry.coords.join(', ')}]`);
    });
  }
  
  if (hiddenEntries.length > 0) {
    console.log("\n🙈 HIDDEN ENTRIES:");
    hiddenEntries.forEach(entry => {
      console.log(`  ${entry.index}: [${entry.coords.join(', ')}]`);
    });
  }
  
  if (visibleEntries.length === 0) {
    console.warn("⚠️ WARNING: No visible entries found! Screenshots will be empty.");
    console.log("💡 TIP: You may need to create a new setting with some meshes set to visible.");
  }
  
  return { visibleEntries, hiddenEntries };
};

/**
 * Globale Debug-Funktion - Korrigiert Visibility-Zustände für Tests
 */
window.fixVisibilityForTesting = function(settingsList, makeAllVisible = true) {
  console.log("🔧 DEBUG: Fixing visibility states for testing...");
  
  const fixedSettings = settingsList.map(setting => {
    const fixedVisibility = setting.visibility.map(entry => {
      const [coordStr, flag] = entry.split('|');
      // Alle auf sichtbar setzen oder die ursprüngliche Logik umkehren
      const newFlag = makeAllVisible ? "true" : (flag === "true" ? "false" : "true");
      return `${coordStr}|${newFlag}`;
    });
    
    return {
      ...setting,
      visibility: fixedVisibility
    };
  });
  
  console.log(`✅ Fixed ${fixedSettings.length} settings. All meshes set to visible: ${makeAllVisible}`);
  return fixedSettings;
};

/**
 * Globale Debug-Funktion - Erstellt ein Test-Setting mit allen Meshes sichtbar
 */
window.createTestSetting = function(viewer, settingName = "TestSetting") {
  console.log("🔧 DEBUG: Creating test setting with all meshes visible...");
  
  const muds = [];
  const meshes = [];
  viewer.EnumerateMeshesAndLinesUserData(mud => { if (mud) muds.push(mud); });
  viewer.mainModel.EnumerateMeshesAndLines(mesh => { if (mesh) meshes.push(mesh); });
  
  const visibilityStates = [];
  
  muds.forEach((mud, i) => {
    try {
      if (!mud || !mud.originalMeshInstance || !mud.originalMeshInstance.id) {
        return;
      }
      
      const sph = viewer.GetBoundingSphere(m =>
        m.originalMeshInstance.id.GetKey() === mud.originalMeshInstance.id.GetKey()
      );
      
      const bbox = viewer.GetBoundingBox(m =>
        m.originalMeshInstance.id.GetKey() === mud.originalMeshInstance.id.GetKey()
      );
      
      if (sph && sph.center && bbox && bbox.min && bbox.max) {
        const { x, y, z } = sph.center;
        const radius = sph.radius;
        
        const width = bbox.max.x - bbox.min.x;
        const height = bbox.max.y - bbox.min.y;
        const depth = bbox.max.z - bbox.min.z;
        const volume = width * height * depth;
        
        if (isFinite(x) && isFinite(y) && isFinite(z) && isFinite(radius) && isFinite(volume)) {
          const coords = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)},${radius.toFixed(3)},${volume.toFixed(3)}`;
          visibilityStates.push(`${coords}|true`); // ALLE AUF SICHTBAR!
        }
      }
    } catch (err) {
      console.warn(`Error processing mesh ${i}:`, err.message);
    }
  });
  
  const testSetting = {
    id: Date.now(), // Eindeutige ID
    name: settingName,
    camera: viewer.GetCamera ? ParameterConverter.CameraToString(viewer.GetCamera()) : null,
    visibility: visibilityStates,
    order: 0,
    opNumber: 0,
    type: "test"
  };
  
  console.log(`✅ Created test setting with ${visibilityStates.length} visible meshes`);
  console.log("🎯 Use this setting for screenshot testing:");
  console.log("CreateScreenshots(viewer, projectId, pipelineId, cadFileName, [testSetting])");
  
  return testSetting;
};

console.log("🔧 Debug functions loaded:");
console.log("- window.debugMeshCoordinates(viewer)");
console.log("- window.testMeshTolerance(viewer, savedVisibilityArray, tolerance)");
console.log("- window.testMeshWeights(viewer, savedVisibilityArray, weights)");
console.log("- window.testNormalizedDistance(viewer, savedVisibilityArray, scalingFactors)");
console.log("- window.setMeshWeights(position, radius, volume)");
console.log("- window.analyzeVisibilityStates(savedVisibilityArray)");
console.log("- window.fixVisibilityForTesting(settingsList, makeAllVisible)");
console.log("- window.createTestSetting(viewer, settingName)");
console.log("- window.testHeadlessScreenshots(modelUrl, settingsArray, options)");
console.log("- window.batchHeadlessScreenshots(modelConfigs, globalOptions)");

// Neue Funktionen für Headless-Screenshots

/**
 * Erstellt Screenshots aus der Pipeline im Headless-Modus (unsichtbarer Viewer).
 * Diese Funktion erstellt einen unsichtbaren Viewer, lädt das CAD-Modell und 
 * delegiert dann an die bewährte CreateScreenshots Funktion für zuverlässige Screenshots.
 * @param {string|File} modelInput - URL oder File-Objekt zum CAD-Modell
 * @param {number} projectId - Projekt-ID
 * @param {number} pipelineId - Pipeline-ID
 * @param {string} cadFileName - Name der CAD-Datei
 * @param {Array} settingsList - Optional: Liste der Settings (sonst aus Pipeline laden)
 * @param {Object} options - Optionale Konfiguration
 */
export async function CreateScreenshotsHeadless(
  modelInput, 
  projectId, 
  pipelineId, 
  cadFileName, 
  settingsList = null,
  options = {}
) {
  console.log("🤖 Starting CreateScreenshotsHeadless (invisible viewer approach) for model:", typeof modelInput, modelInput);
  
  // Standard-Optionen
  const config = {
    width: options.width || 1920,
    height: options.height || 1080,
    transparent: options.transparent !== false, // Standard: true
    downloadScreenshots: options.downloadScreenshots !== false, // Standard: true
    uploadScreenshots: options.uploadScreenshots !== false, // Standard: true
    timeout: options.timeout || 300000, // 5 Minuten Standard-Timeout
    ...options
  };
  
  let headlessViewer = null;
  let canvas = null;
  let modelLoader = null;
  
  try {
    // 1) Unsichtbaren Canvas erstellen
    canvas = document.createElement('canvas');
    canvas.width = config.width;
    canvas.height = config.height;
    canvas.style.position = 'absolute';
    canvas.style.left = '-9999px';
    canvas.style.top = '-9999px';
    canvas.style.visibility = 'hidden';
    canvas.style.pointerEvents = 'none';
    canvas.style.zIndex = '-1000';
    canvas.style.opacity = '0';
    
    // Canvas muss ins DOM eingefügt werden für WebGL-Context
    document.body.appendChild(canvas);
    
    console.log("📦 Created invisible canvas:", config.width, 'x', config.height);
    console.log("📦 Canvas attached to DOM:", document.body.contains(canvas));
    
    // 2) O3DV Viewer initialisieren
    const { Viewer, ThreeModelLoader, InputFilesFromUrls, InputFilesFromFileObjects, ImportSettings, Direction } = await import('../../engine/main.js');
    
    headlessViewer = new Viewer();
    
    // Canvas dem Viewer zuweisen und initialisieren
    const initResult = headlessViewer.Init(canvas);
    console.log("🎮 Invisible viewer init result:", initResult);
    
    if (!initResult) {
      throw new Error("Failed to initialize invisible viewer");
    }
    
    // Viewer-Konfiguration
    headlessViewer.SetProjectionMode(0); // Perspective mode
    headlessViewer.ResizeRenderer(config.width, config.height);
    
    console.log("🎮 Invisible viewer created and configured");
    
    // WebGL-Context Validierung
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) {
      throw new Error("WebGL context not available on invisible canvas");
    }
    console.log("🔍 WebGL context ready on invisible canvas");

    // 3) Modell laden
    let inputFiles;
    
    if (typeof modelInput === 'string') {
      console.log("🔍 Loading model from URL:", modelInput.substring(0, 100) + "...");
      inputFiles = InputFilesFromUrls([modelInput]);
    } else if (modelInput instanceof File) {
      console.log("📁 Loading model from File object:", modelInput.name, modelInput.size, "bytes");
      inputFiles = InputFilesFromFileObjects([modelInput]);
    } else {
      throw new Error("Invalid model input type. Expected string (URL) or File object.");
    }
    
    const settings = new ImportSettings();
    modelLoader = new ThreeModelLoader();
    
    console.log("📋 Starting model load in invisible viewer...");
    
    // Model laden mit Promise-Wrapper
    await new Promise((resolve, reject) => {
      const loadingTimeout = setTimeout(() => {
        console.error("⏰ Model loading timeout after", config.timeout / 1000, "seconds");
        reject(new Error("Model loading timeout"));
      }, config.timeout);
      
      modelLoader.LoadModel(inputFiles, settings, {
        onLoadStart: () => {
          console.log("📁 Model load started...");
        },
        onFileListProgress: (current, total) => {
          console.log(`📊 File list progress: ${current}/${total}`);
        },
        onFileLoadProgress: (current, total) => {
          console.log(`📁 File load progress: ${current}/${total}`);
        },
        onImportStart: () => {
          console.log("📦 Model import started...");
        },
        onVisualizationStart: () => {
          console.log("🎨 Model visualization started...");
        },
        onModelFinished: (importResult, threeObject) => {
          clearTimeout(loadingTimeout);
          console.log("✅ Model loaded successfully in invisible viewer");
          
          try {
            // Model dem Viewer zuweisen
            headlessViewer.SetMainObject(threeObject);
            console.log("🎯 Model set in invisible viewer");
            
            // Kamera und Clipping Planes anpassen
            const boundingSphere = headlessViewer.GetBoundingSphere(() => true);
            if (boundingSphere && boundingSphere.center && boundingSphere.radius > 0) {
              headlessViewer.AdjustClippingPlanesToSphere(boundingSphere);
              headlessViewer.SetUpVector(Direction.Y, false);
              headlessViewer.FitSphereToWindow(boundingSphere, false);
              console.log("📷 Camera and clipping planes adjusted for invisible viewer");
            }
            
            // Initial render um sicherzustellen, dass alles bereit ist
            headlessViewer.Render();
            console.log("🎨 Initial render completed");
            
            resolve();
          } catch (setupError) {
            console.error("❌ Error setting up invisible viewer after model load:", setupError);
            reject(new Error(`Invisible viewer setup failed: ${setupError.message}`));
          }
        },
        onLoadError: (importError) => {
          clearTimeout(loadingTimeout);
          console.error("❌ Model loading failed in invisible viewer:", importError);
          
          let errorMessage = "Unknown import error";
          if (importError) {
            if (typeof importError === 'string') {
              errorMessage = importError;
            } else if (importError.message) {
              errorMessage = importError.message;
            } else if (importError.code) {
              errorMessage = `Import error code: ${importError.code}`;
            } else {
              try {
                errorMessage = JSON.stringify(importError);
              } catch {
                errorMessage = "Unparseable import error";
              }
            }
          }
          
          reject(new Error(`Model import failed: ${errorMessage}`));
        }
      });
    });
    
    // 4) Kurze Pause für Stabilität
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    console.log("🎯 Model fully loaded and ready. Now delegating to CreateScreenshots function...");
    
    // 5) HAUPTIDEE: Jetzt die bewährte CreateScreenshots Funktion verwenden!
    // Da der Viewer unsichtbar ist, werden alle Screenshots im Hintergrund erstellt
    // ohne die UI zu stören, aber mit der zuverlässigen Logik der Original-Funktion
    
    const screenshotResults = await CreateScreenshots(
      headlessViewer, 
      projectId, 
      pipelineId, 
      cadFileName, 
      settingsList
    );
    
    console.log("✅ CreateScreenshotsHeadless completed successfully using invisible viewer approach");
    
    // Rückgabe-Format anpassen für Kompatibilität
    return {
      success: true,
      method: "invisible_viewer_with_CreateScreenshots",
      modelLoaded: true,
      delegatedToCreateScreenshots: true,
      screenshotCount: settingsList ? settingsList.length : 0,
      message: "Screenshots created successfully using invisible viewer and delegated to CreateScreenshots function"
    };
    
  } catch (error) {
    console.error("❌ CreateScreenshotsHeadless failed:", error);
    return {
      success: false,
      method: "invisible_viewer_with_CreateScreenshots",
      error: error.message,
      modelLoaded: !!headlessViewer && !!headlessViewer.mainModel
    };
  } finally {
    // 6) Cleanup: Alle Ressourcen ordentlich aufräumen
    console.log("🧹 Starting cleanup of invisible viewer resources...");
    
    if (modelLoader) {
      try {
        if (typeof modelLoader.RevokeObjectUrls === 'function') {
          modelLoader.RevokeObjectUrls();
        }
        console.log("🧹 ModelLoader cleaned up");
      } catch (cleanupErr) {
        console.warn("⚠️ ModelLoader cleanup warning:", cleanupErr.message);
      }
    }
    
    if (headlessViewer) {
      try {
        // Erst alle Meshes entfernen
        if (headlessViewer.mainModel) {
          headlessViewer.Clear();
        }
        
        // Dann Viewer zerstören
        if (typeof headlessViewer.Destroy === 'function') {
          headlessViewer.Destroy();
        }
        console.log("🧹 Invisible viewer destroyed");
      } catch (cleanupErr) {
        console.warn("⚠️ Invisible viewer cleanup warning:", cleanupErr.message);
      }
    }
    
    if (canvas && document.body.contains(canvas)) {
      try {
        document.body.removeChild(canvas);
        console.log("🧹 Invisible canvas removed from DOM");
      } catch (cleanupErr) {
        console.warn("⚠️ Canvas cleanup warning:", cleanupErr.message);
      }
    }
    
    console.log("✅ Invisible viewer cleanup completed");
  }
}
