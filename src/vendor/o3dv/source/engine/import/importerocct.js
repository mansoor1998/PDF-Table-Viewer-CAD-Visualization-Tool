import { Direction } from '../geometry/geometry.js';
import { Node } from '../model/node.js';
import { RGBColorFromFloatComponents } from '../model/color.js';
import { ConvertThreeGeometryToMesh } from '../threejs/threeutils.js';
import { ImporterBase } from './importerbase.js';
import { ColorToMaterialConverter, CreateOcctWorker } from './importerutils.js';
import { Unit } from '../model/unit.js';
import { Loc } from '../core/localization.js';

export class ImporterOcct extends ImporterBase
{
    constructor ()
    {
        super ();
		this.worker = null;
    }

    CanImportExtension (extension)
    {
        return extension === 'stp' || extension === 'step' || extension === 'igs' || extension === 'iges' || extension === 'brp' || extension === 'brep';
    }

    GetUpDirection ()
    {
        return Direction.Y;
    }

	ClearContent ()
	{
        if (this.worker !== null) {
            this.worker.terminate ();
            this.worker = null;
        }
	}

    ResetContent ()
    {
        this.worker = null;
    }

    ImportContent (fileContent, onFinish)
    {
        CreateOcctWorker ().then ((worker) => {
            this.worker = worker;
            
            // Handle all messages from the worker
            this.worker.addEventListener ('message', (ev) => {
                console.log('Received message from OCCT worker:', ev.data);
                
                // Handle status messages
                if (ev.data && ev.data.status) {
                    // Just log status updates, don't process as results
                    console.log('OCCT worker status update:', ev.data.status, ev.data.message || '');
                    
                    // If it's an error status, show the error
                    if (!ev.data.success) {
                        this.SetError(ev.data.message || Loc('Failed to process file.'));
                    }
                    return;
                }
                
                // Handle the actual result data
                this.ImportResultJson(ev.data, onFinish);
            });
            
            // Handle worker errors
            this.worker.addEventListener ('error', (ev) => {
                console.error('OCCT worker error:', ev);
                this.SetError (Loc ('Failed to load occt-import-js.'));
                onFinish ();
            });

            let format = null;
            if (this.extension === 'stp' || this.extension === 'step') {
                format = 'step';
            } else if (this.extension === 'igs' || this.extension === 'iges') {
                format = 'iges';
            } else if (this.extension === 'brp' || this.extension === 'brep') {
                format = 'brep';
            } else {
                onFinish ();
                return;
            }

            if (format === 'step' || format === 'iges') {
                this.model.SetUnit (Unit.Millimeter);
            }

            let params = {
                linearUnit: 'millimeter',
                linearDeflectionType: 'bounding_box_ratio',
                linearDeflection: 0.001,
                angularDeflection: 0.5
            };
            
            // Convert file content to a typed array buffer
            let fileBuffer = new Uint8Array(fileContent);
            
            console.log('Sending file to OCCT worker, format:', format, 'buffer size:', fileBuffer.length);
            
            try {
                // Send the file data to the worker
                this.worker.postMessage({
                    format: format,
                    buffer: fileBuffer,
                    params: params
                });
                console.log('Message sent to OCCT worker successfully');
            } catch (error) {
                console.error('Failed to send message to OCCT worker:', error);
                this.SetError(Loc('Failed to send file to occt-import-js worker.'));
                onFinish();
            }
        }).catch ((error) => {
            console.error('Failed to create OCCT worker:', error);
            this.SetError (Loc ('Failed to load occt-import-js.'));
            onFinish ();
        });
    }

	ImportResultJson (resultContent, onFinish)
	{
        // Check if the result is valid
        if (!resultContent) {
            console.error('Invalid or empty result from OCCT worker');
            this.SetError(Loc('Invalid or empty result from occt-import-js.'));
            onFinish();
            return;
        }
        
        // Handle error cases
        if (!resultContent.success) {
            console.error('OCCT worker processing failed:', resultContent.message || 'Unknown error');
            this.SetError(resultContent.message || Loc('Failed to process file.'));
            onFinish();
            return;
        }
        
        // Handle case where root is missing
        if (!resultContent.root) {
            console.error('OCCT worker returned success but no root node');
            this.SetError(Loc('Invalid result structure from occt-import-js.'));
            onFinish();
            return;
        }
        
        try {
            // Process the successful result
            console.log('Processing successful OCCT result');
            let colorToMaterial = new ColorToMaterialConverter(this.model);
            let rootNode = this.model.GetRootNode();
            this.ImportNode(resultContent, resultContent.root, rootNode, colorToMaterial);
            console.log('OCCT import completed successfully');
            onFinish();
        } catch (error) {
            console.error('Error processing OCCT result:', error);
            this.SetError(Loc('Error processing result: ') + error.message);
            onFinish();
        }
	}

    ImportNode (resultContent, occtNode, parentNode, colorToMaterial)
    {
        for (let nodeMeshIndex of occtNode.meshes) {
            let occtMesh = resultContent.meshes[nodeMeshIndex];
            let mesh = this.ImportMesh (occtMesh, colorToMaterial);
            let meshIndex = this.model.AddMesh (mesh);
            parentNode.AddMeshIndex (meshIndex);
        }
        for (let childOcctNode of occtNode.children) {
            let childNode = new Node ();
            childNode.SetName (childOcctNode.name);
            parentNode.AddChildNode (childNode);
            this.ImportNode (resultContent, childOcctNode, childNode, colorToMaterial);
        }
    }

    ImportMesh (occtMesh, colorToMaterial)
    {
        let materialIndex = null;
        if (occtMesh.color) {
            let color = RGBColorFromFloatComponents (occtMesh.color[0], occtMesh.color[1], occtMesh.color[2]);
            materialIndex = colorToMaterial.GetMaterialIndex (color.r, color.g, color.b, null);
        }
        let mesh = ConvertThreeGeometryToMesh (occtMesh, materialIndex, null);
        if (occtMesh.name) {
            mesh.SetName (occtMesh.name);
        }
        for (let brepFace of occtMesh.brep_faces) {
            if (brepFace.color === null) {
                continue;
            }
            let faceColor = RGBColorFromFloatComponents (brepFace.color[0], brepFace.color[1], brepFace.color[2]);
            let faceMaterialIndex = colorToMaterial.GetMaterialIndex (faceColor.r, faceColor.g, faceColor.b, null);
            for (let i = brepFace.first; i <= brepFace.last; i++) {
                let triangle = mesh.GetTriangle (i);
                triangle.SetMaterial (faceMaterialIndex);
            }
        }
        return mesh;
    }
}
