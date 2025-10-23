// Get absolute path to script (workaround for worker)
const scriptPath = self.location.href;
const basePath = scriptPath.substring(0, scriptPath.lastIndexOf('/') + 1);

// Log the path information for debugging
console.log('OCCT Worker: Script location is', scriptPath);
console.log('OCCT Worker: Base path is', basePath);

// Global variable to track if we've already loaded the module
let occtModule = null;

// Notify that we're starting up
self.postMessage({
    success: true,
    status: 'initializing',
    message: 'OCCT Worker initializing'
});

// Try to load the JS script with an absolute path
try {
    console.log('OCCT Worker: Importing script from', basePath + 'occt-import-js.js');
    importScripts(basePath + 'occt-import-js.js');
    console.log('OCCT Worker: Successfully imported occt-import-js.js');
    
    // Notify that we've loaded the script
    self.postMessage({
        success: true,
        status: 'script-loaded',
        message: 'OCCT script loaded successfully'
    });
} catch (error) {
    console.error('OCCT Worker: Failed to import script:', error);
    self.postMessage({
        success: false,
        status: 'script-failed',
        message: 'Failed to load OCCT script: ' + error.message
    });
}

// Function to load the OCCT module if it's not already loaded
async function loadOcctModule() {
    if (occtModule !== null) {
        return occtModule;
    }
    
    const modulOverrides = {
        locateFile: function (path) {
            // Make sure we load the WASM file from the same directory
            console.log('OCCT Worker: Locating file', path);
            const fullPath = basePath + path;
            console.log('OCCT Worker: Full path is', fullPath);
            return fullPath;
        }
    };
    
    try {
        console.log('OCCT Worker: Loading WASM module');
        occtModule = await occtimportjs(modulOverrides);
        console.log('OCCT Worker: Library loaded successfully');
        return occtModule;
    } catch (error) {
        console.error('OCCT Worker: Error loading module:', error);
        throw new Error('Failed to load OCCT module: ' + error.message);
    }
}

// Handle messages from the main thread
onmessage = async function (ev) {
    // Log the message received for debugging
    console.log('OCCT Worker: Processing message', ev.data.format);
    
    try {
        // Load the OCCT module if not already loaded
        const occt = await loadOcctModule();
        
        // Process the file
        console.log('OCCT Worker: Starting to read file');
        let result = occt.ReadFile(ev.data.format, ev.data.buffer, ev.data.params);
        console.log('OCCT Worker: File processed successfully');
        
        // Send the result back
        self.postMessage(result);
    } catch (error) {
        console.error('OCCT Worker: Error processing file', error);
        self.postMessage({
            success: false,
            status: 'processing-failed',
            message: 'Failed to process file: ' + error.message
        });
    }
};
