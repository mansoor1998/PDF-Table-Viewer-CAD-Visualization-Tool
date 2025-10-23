/**
 * Berechnet den euklidischen Abstand zwischen zwei 3D-Punkten.
 * @param {number[]} a - [x, y, z]
 * @param {number[]} b - [x, y, z]
 * @returns {number}
 */
export function euclideanDistance(a, b) {
  if (!a || !b || a.length !== 3 || b.length !== 3) return Infinity;
  return Math.sqrt(
    Math.pow(a[0] - b[0], 2) +
    Math.pow(a[1] - b[1], 2) +
    Math.pow(a[2] - b[2], 2)
  );
}

/**
 * Berechnet den gewichteten euklidischen Abstand zwischen zwei 5D-Merkmalsvektoren (x,y,z,r,v).
 * @param {number[]} a - [x, y, z, radius, volume]
 * @param {number[]} b - [x, y, z, radius, volume]
 * @param {object} weights - Gewichtungen für verschiedene Features
 * @returns {number}
 */
export function weightedFeatureDistance(a, b, weights = { position: 1.0, radius: 0.1, volume: 0.01 }) {
  if (!a || !b) return Infinity;
  
  // Rückwärtskompatibilität: 3D-Koordinaten zu 5D erweitern
  const vectorA = a.length === 3 ? [...a, 0, 0] : a;
  const vectorB = b.length === 3 ? [...b, 0, 0] : b;
  
  if (vectorA.length !== 5 || vectorB.length !== 5) return Infinity;
  
  // **KORRIGIERT: Echte gewichtete euklidische Distanz im 5D-Raum**
  const totalDistance = Math.sqrt(
    Math.pow((vectorA[0] - vectorB[0]) * weights.position, 2) +    // X-gewichtet
    Math.pow((vectorA[1] - vectorB[1]) * weights.position, 2) +    // Y-gewichtet  
    Math.pow((vectorA[2] - vectorB[2]) * weights.position, 2) +    // Z-gewichtet
    Math.pow((vectorA[3] - vectorB[3]) * weights.radius, 2) +      // Radius-gewichtet
    Math.pow((vectorA[4] - vectorB[4]) * weights.volume, 2)        // Volumen-gewichtet
  );
    
  return totalDistance;
}

/**
 * Berechnet den normalisierten euklidischen Abstand zwischen zwei 5D-Merkmalsvektoren.
 * Alle Dimensionen werden auf ähnliche Größenordnungen skaliert.
 * @param {number[]} a - [x, y, z, radius, volume]
 * @param {number[]} b - [x, y, z, radius, volume]
 * @param {object} scalingFactors - Skalierungsfaktoren zur Normalisierung
 * @returns {number}
 */
export function normalizedFeatureDistance(a, b, scalingFactors = { position: 1000, radius: 100, volume: 1000000 }) {
  if (!a || !b) return Infinity;
  
  // Rückwärtskompatibilität: 3D-Koordinaten zu 5D erweitern
  const vectorA = a.length === 3 ? [...a, 0, 0] : a;
  const vectorB = b.length === 3 ? [...b, 0, 0] : b;
  
  if (vectorA.length !== 5 || vectorB.length !== 5) return Infinity;

  // Normalisierte euklidische Distanz: Jede Dimension wird skaliert
  const normalizedDistance = Math.sqrt(
    Math.pow((vectorA[0] - vectorB[0]) / scalingFactors.position, 2) +
    Math.pow((vectorA[1] - vectorB[1]) / scalingFactors.position, 2) +
    Math.pow((vectorA[2] - vectorB[2]) / scalingFactors.position, 2) +
    Math.pow((vectorA[3] - vectorB[3]) / scalingFactors.radius, 2) +
    Math.pow((vectorA[4] - vectorB[4]) / scalingFactors.volume, 2)
  );
    
  return normalizedDistance;
}

/**
 * Vergleicht zwei Meshes anhand eines erweiterten Merkmalsvektors (x,y,z,r,v).
 * @param {object} meshA - Muss { center: { x, y, z }, radius?, volume? } haben
 * @param {object} meshB - Muss { center: { x, y, z }, radius?, volume? } haben  
 * @param {number} tolerance - Maximaler gewichteter Abstand
 * @param {object} weights - Gewichtungen für Features
 * @returns {boolean}
 */
export function areMeshesAdvanced(meshA, meshB, tolerance = 10.0, weights = { position: 1.0, radius: 0.1, volume: 0.01 }) {
  if (!meshA || !meshB) {
    console.warn("areMeshesAdvanced: Invalid mesh objects");
    return false;
  }
  
  if (!meshA.center || !meshB.center) {
    console.warn("areMeshesAdvanced: Missing center property");
    return false;
  }
  
  // Feature-Vektoren erstellen
  const vectorA = [
    meshA.center.x, 
    meshA.center.y, 
    meshA.center.z,
    meshA.radius || 0,
    meshA.volume || 0
  ];
  
  const vectorB = [
    meshB.center.x, 
    meshB.center.y, 
    meshB.center.z,
    meshB.radius || 0,
    meshB.volume || 0
  ];
  
  // Validierung
  if (vectorA.some(v => !isFinite(v)) || vectorB.some(v => !isFinite(v))) {
    console.warn("areMeshesAdvanced: Invalid feature values", { vectorA, vectorB });
    return false;
  }
  
  const distance = weightedFeatureDistance(vectorA, vectorB, weights);
  const isMatch = distance <= tolerance;
  
  // Debug-Ausgabe für enge Vergleiche
  if (distance <= tolerance * 1.5) {
    console.log(`🔍 Advanced mesh comparison:
      VectorA: [${vectorA.map(v => v.toFixed(3)).join(', ')}]
      VectorB: [${vectorB.map(v => v.toFixed(3)).join(', ')}]
      Distance: ${distance.toFixed(6)} (tolerance: ${tolerance})
      Match: ${isMatch}`);
  }
  
  return isMatch;
}

/**
 * Legacy-Funktion: Vergleicht zwei Meshes anhand des euklidischen Abstands (Rückwärtskompatibilität).
 * @param {object} meshA - Muss ein { center: { x, y, z } } Property haben
 * @param {object} meshB - Muss ein { center: { x, y, z } } Property haben
 * @param {number} tolerance - Maximaler Abstand, damit sie als "ähnlich" gelten
 * @returns {boolean}
 */
export function areMeshesSimilar(meshA, meshB, tolerance = 1e-3) {
  // Verbesserte Validierung
  if (!meshA || !meshB) {
    console.warn("areMeshesSimilar: Invalid mesh objects");
    return false;
  }
  
  if (!meshA.center || !meshB.center) {
    console.warn("areMeshesSimilar: Missing center property");
    return false;
  }
  
  // Koordinaten validieren
  const centerA = meshA.center;
  const centerB = meshB.center;
  
  if (typeof centerA.x !== 'number' || typeof centerA.y !== 'number' || typeof centerA.z !== 'number' ||
      typeof centerB.x !== 'number' || typeof centerB.y !== 'number' || typeof centerB.z !== 'number') {
    console.warn("areMeshesSimilar: Invalid coordinate data", { centerA, centerB });
    return false;
  }
  
  const a = [centerA.x, centerA.y, centerA.z];
  const b = [centerB.x, centerB.y, centerB.z];
  const distance = euclideanDistance(a, b);
  
  const isMatch = distance <= tolerance;
  
  // Debug-Ausgabe für enge Vergleiche
  if (distance <= tolerance * 1.5) {
    console.log(`🔍 Legacy mesh comparison: distance=${distance.toFixed(6)}, tolerance=${tolerance}, match=${isMatch}`);
  }
  
  return isMatch;
}