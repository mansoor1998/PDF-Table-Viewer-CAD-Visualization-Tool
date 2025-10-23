import { IsLower } from '../geometry/geometry.js';
import { PhongMaterial } from '../model/material.js';
import { RGBColor, IntegerToHexString } from '../model/color.js';
import { LoadExternalLibraryFromUrl } from '../io/externallibs.js';

export function NameFromLine (line, startIndex, commentChar)
{
	let name = line.substring (startIndex);
	let commentStart = name.indexOf (commentChar);
	if (commentStart !== -1) {
		name = name.substring (0, commentStart);
	}
	return name.trim ();
}

export function ParametersFromLine (line, commentChar)
{
	if (commentChar !== null) {
		let commentStart = line.indexOf (commentChar);
		if (commentStart !== -1) {
			line = line.substring (0, commentStart).trim ();
		}
	}
	return line.split (/\s+/u);
}

export function ReadLines (str, onLine)
{
	function LineFound (line, onLine)
	{
		let trimmed = line.trim ();
		if (trimmed.length > 0) {
			onLine (trimmed);
		}
	}

	let cursor = 0;
	let next = str.indexOf ('\n', cursor);
	while (next !== -1) {
		LineFound (str.substring (cursor, next), onLine);
		cursor = next + 1;
		next = str.indexOf ('\n', cursor);
	}
	LineFound (str.substring (cursor), onLine);
}

export function IsPowerOfTwo (x)
{
	return (x & (x - 1)) === 0;
}

export function NextPowerOfTwo (x)
{
	if (IsPowerOfTwo (x)) {
		return x;
	}
	let npot = Math.pow (2, Math.ceil (Math.log (x) / Math.log (2)));
	return parseInt (npot, 10);
}

export function UpdateMaterialTransparency (material)
{
	material.transparent = false;
	if (IsLower (material.opacity, 1.0)) {
		material.transparent = true;
	}
}

export class ColorToMaterialConverter
{
	constructor (model)
	{
		this.model = model;
		this.colorToMaterialIndex = new Map ();
	}

	GetMaterialIndex (r, g, b, a)
	{
		let colorKey =
			IntegerToHexString (r) +
			IntegerToHexString (g) +
			IntegerToHexString (b);
		let hasAlpha = (a !== undefined && a !== null);
		if (hasAlpha) {
			colorKey += IntegerToHexString (a);
		}

		if (this.colorToMaterialIndex.has (colorKey)) {
			return this.colorToMaterialIndex.get (colorKey);
		} else {
            let material = new PhongMaterial ();
            material.name = colorKey.toUpperCase ();
            material.color = new RGBColor (r, g, b);
            if (hasAlpha && a < 255) {
                material.opacity = a / 255.0;
                UpdateMaterialTransparency (material);
            }
            let materialIndex = this.model.AddMaterial (material);
            this.colorToMaterialIndex.set (colorKey, materialIndex);
            return materialIndex;
		}
	}
}

let occtWorkerUrl = null;

export function CreateOcctWorker (worker)
{
	return new Promise ((resolve, reject) => {
		if (occtWorkerUrl !== null) {
			try {
				const worker = new Worker(occtWorkerUrl);
				setupWorkerHandlers(worker, resolve, reject);
			} catch (error) {
				console.error('Failed to create worker from cached URL:', error);
				occtWorkerUrl = null; // Reset the URL as it's invalid
				// Try again with a fresh URL
				CreateOcctWorker().then(resolve).catch(reject);
			}
			return;
		}
		
		// Try to locate the worker file
		const paths = [
			'../libs/occt/occt-import-js-worker.js', // Relative path
			'/src/vendor/o3dv/libs/occt/occt-import-js-worker.js', // Absolute path from root
			'../../../libs/occt/occt-import-js-worker.js' // Alternative relative path
		];
		
		// Try each path until one works
		tryWorkerPaths(paths, 0, resolve, reject);
	});
	
	// Helper function to try each path in sequence
	function tryWorkerPaths(paths, index, resolve, reject) {
		if (index >= paths.length) {
			// We've tried all paths, fall back to inline worker
			fallbackToInlineWorker(resolve, reject);
			return;
		}
		
		const path = paths[index];
		console.log(`Trying to create worker from ${path}`);
		
		try {
			occtWorkerUrl = path;
			const worker = new Worker(occtWorkerUrl);
			setupWorkerHandlers(worker, resolve, reject, () => {
				// If worker setup fails, try the next path
				tryWorkerPaths(paths, index + 1, resolve, reject);
			});
		} catch (error) {
			console.error(`Failed to create worker from ${path}:`, error);
			// Try the next path
			tryWorkerPaths(paths, index + 1, resolve, reject);
		}
	}
	
	// Helper function to set up worker event handlers
	function setupWorkerHandlers(worker, resolve, reject, onFail) {
		let isResolved = false;
		
		// Set up a safety timeout
		const timeoutId = setTimeout(() => {
			if (!isResolved) {
				console.error('Worker initialization timed out');
				worker.terminate(); // Terminate the stuck worker
				if (onFail) onFail();
				else fallbackToInlineWorker(resolve, reject);
			}
		}, 5000); // Increased timeout for slower machines
		
		// Listen for initialization message
		const messageHandler = (event) => {
			console.log('Worker sent message:', event.data);
			
			// Check if it's a status message
			if (event.data && event.data.status) {
				if (event.data.status === 'script-loaded' || event.data.status === 'initializing') {
					console.log('Worker initialized successfully');
					clearTimeout(timeoutId);
					worker.removeEventListener('message', messageHandler);
					isResolved = true;
					resolve(worker);
				} else if (event.data.status === 'script-failed') {
					console.error('Worker failed to load script');
					clearTimeout(timeoutId);
					worker.terminate();
					if (onFail) onFail();
					else fallbackToInlineWorker(resolve, reject);
				}
			}
		};
		
		// Handle worker error
		worker.onerror = (error) => {
			console.error('Worker creation failed with error:', error);
			clearTimeout(timeoutId);
			worker.terminate();
			if (!isResolved && onFail) onFail();
			else if (!isResolved) fallbackToInlineWorker(resolve, reject);
		};
		
		// Listen for messages from the worker
		worker.addEventListener('message', messageHandler);
		
		// After a short delay, if we haven't heard from the worker,
		// assume it's working but didn't send an initialization message
		setTimeout(() => {
			if (!isResolved) {
				console.log('Worker did not send initialization message, assuming it\'s working');
				clearTimeout(timeoutId);
				worker.removeEventListener('message', messageHandler);
				isResolved = true;
				resolve(worker);
			}
		}, 1000);
	}
	
	// Fallback function that creates an inline worker without external dependencies
	function fallbackToInlineWorker(resolve, reject) {
		console.log('Using inline worker fallback');
		
		try {
			// Create a minimal inline worker that responds with an error
			const inlineWorkerCode = `
			self.onmessage = function(e) {
				console.log('Inline worker received message:', e.data);
				self.postMessage({
					success: false,
					status: 'fallback',
					message: 'OCCT library could not be loaded. Please check that occt-import-js files are available.'
				});
			};
			`;
			
			const blob = new Blob([inlineWorkerCode], { type: 'text/javascript' });
			occtWorkerUrl = URL.createObjectURL(blob);
			const worker = new Worker(occtWorkerUrl);
			resolve(worker);
		} catch (finalError) {
			console.error('Failed to create inline worker fallback:', finalError);
			reject(new Error('Could not create OCCT worker: ' + finalError.message));
		}
	}
}

export function LoadExternalLibrary (libraryName)
{
	if (libraryName === 'rhino3dm') {
		return LoadExternalLibraryFromUrl ('https://cdn.jsdelivr.net/npm/rhino3dm@8.4.0/rhino3dm.min.js');
	} else if (libraryName === 'webifc') {
		return LoadExternalLibraryFromUrl ('https://cdn.jsdelivr.net/npm/web-ifc@0.0.55/web-ifc-api-iife.js');
	} else if (libraryName === 'draco3d') {
		return LoadExternalLibraryFromUrl ('https://cdn.jsdelivr.net/npm/draco3d@1.5.7/draco_decoder_nodejs.min.js');
	} else {
		return null;
	}
}
