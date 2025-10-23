from fastapi import APIRouter, HTTPException, BackgroundTasks, Body, UploadFile, File
from fastapi.responses import FileResponse, JSONResponse
import pptx
import json
import os
import re
import shutil
from pptx.util import Inches, Pt
from pydantic import BaseModel
from typing import Dict, List, Optional, Any
import tempfile
import uuid
from pdf2image import convert_from_path
import subprocess
import time
from src.repository.project_repository import find_project
from src.repository.viewer_repository import find_settings_by_pipeline
from src.models.db.screenshot import Screenshot
from src.repository.base_engine import get_db
import io
from PIL import Image
import base64


router = APIRouter(tags=["ppt_export"])

class OperationItem(BaseModel):
    op_number: str
    part_name: str
    image: str

class PositionItem(BaseModel):
    position: str
    part_name: str
    image: str

class OutputItem(BaseModel):
    part_name: str
    image: str
    ot_number: Optional[str] = None
    op_number: Optional[str] = None

class WeldItem(BaseModel):
    weld_id: str
    measurement: str
    robot: Optional[str] = None
    image: Optional[str] = None

class ContactInfo(BaseModel):
    phone: str
    name: str
    date: str

class PPTExportData(BaseModel):
    project_name: str
    customer_logo: str
    contact_info: ContactInfo
    operations: List[OperationItem]
    positions: List[PositionItem]
    outputs: List[OutputItem]
    weld_plan: List[WeldItem]
    images: Optional[Dict[str, str]] = None

class PPTExportRequest(BaseModel):
    project_id: int
    pipeline_id: int

def update_opbox(slide, placeholder_pattern, new_text):
    pattern = re.compile(re.escape(placeholder_pattern).replace("\\<x\\>", "\\d*"), re.IGNORECASE)
    for shape in slide.shapes:
        if shape.has_text_frame and shape.text:
            if pattern.search(shape.text):
                shape.text_frame.clear()
                shape.text_frame.text = new_text
                return

def update_valbox(slide, placeholder_pattern, new_text, font_size=Pt(11)):
    pattern = re.compile(placeholder_pattern, re.IGNORECASE)
    for shape in slide.shapes:
        if shape.has_text_frame and shape.text:
            if pattern.search(shape.text):
                shape.text_frame.paragraphs[0].text = new_text
                shape.text_frame.paragraphs[0].runs[0].font.size = font_size
                return

def update_textbox(slide, placeholder_pattern, new_text, font_size=Pt(11)):
    pattern = re.compile(re.escape(placeholder_pattern).replace("\\<x\\>", "\\d*"), re.IGNORECASE)
    for shape in slide.shapes:
        if shape.has_text_frame and shape.text:
            if pattern.search(shape.text):
                shape.text_frame.clear()
                p = shape.text_frame.paragraphs[0]
                run = p.add_run()
                run.text = new_text
                run.font.size = font_size
                return

def add_image(slide, placeholder_pattern, image_path):
    pattern = re.compile(re.escape(placeholder_pattern).replace("\\<x\\>", "\\d*"), re.IGNORECASE)
    for shape in slide.shapes:
        if shape.has_text_frame and shape.text:
            if pattern.search(shape.text):
                left, top = shape.left, shape.top
                width, height = shape.width, shape.height
                if os.path.exists(image_path):
                    slide.shapes.add_picture(image_path, left, top, width, height)
                    shape.text_frame.clear()
                else:
                    print(f"Warning: Image path not found: {image_path}")
                return

def debug_placeholders(presentation):
    for i, slide in enumerate(presentation.slides):
        print(f"--- Slide {i+1} ---")
        for shape in slide.shapes:
            if shape.has_text_frame and shape.text:
                print(f"Found placeholder: {shape.text}")

def add_inputs_to_slide(slide, inputs, presentation):
    input_idx = 0
    for shape in slide.shapes:
        if input_idx >= len(inputs):
            break
        if shape.has_text_frame and shape.text and re.search(r"Input ?<x>|Input ?\d+|Example drawing", shape.text, re.IGNORECASE):
            left, top, width, height = shape.left, shape.top, shape.width, shape.height
            try:
                slide.shapes.add_picture(inputs[input_idx]['image'], left, top, width, height)
            except Exception as e:
                print(f"Could not add image {inputs[input_idx]['image']}: {e}")
            shape.text_frame.clear()
            shape.text_frame.text = inputs[input_idx]['name']
            input_idx += 1

def add_outputs_to_slide(slide, outputs, presentation):
    output_idx = 0
    for shape in slide.shapes:
        if output_idx >= len(outputs):
            break
        if shape.has_text_frame and shape.text and re.search(r"Output ?<x>|Output ?\d+|Example output", shape.text, re.IGNORECASE):
            left, top, width, height = shape.left, shape.top, shape.width, shape.height
            try:
                slide.shapes.add_picture(outputs[output_idx]['image'], left, top, width, height)
            except Exception as e:
                print(f"Could not add image {outputs[output_idx]['image']}: {e}")
            shape.text_frame.clear()
            shape.text_frame.text = outputs[output_idx]['name']
            output_idx += 1

def update_pptx(pptx_path, json_data, output_path):
    presentation = pptx.Presentation(pptx_path)
    debug_placeholders(presentation)
    slides = presentation.slides
    # Update <project name> & Customer Logo on ALL slides
    for slide in slides:
        update_textbox(slide, "<project name>", json_data["project_name"])
        for shape in slide.shapes:
            if shape.has_text_frame and shape.text.strip() == "Add Customer logo":
                print(f"Replacing customer logo on slide {slides.index(slide) + 1}")
                add_image(slide, shape.text, json_data["customer_logo"])
    # For each part_flow, create/update a slide (assume one slide per part_flow for now)
    for idx, part_flow in enumerate(json_data.get("part_flows", [])):
        if idx >= len(slides):
            break
        slide = slides[idx]
        update_opbox(slide, "OP<x> | Part Flow", f"{part_flow['op_number']} | Part Flow")
        update_textbox(slide, "OP<x> | <part name>", f"{part_flow['op_number']} | {part_flow['part_name']}")
        for i, inp in enumerate(part_flow.get('inputs', [])):
            op_placeholder = f"OP<x{i}> | <part name>"
            pos_placeholder = f"Pos. <x{i}> | <part name>"
            op_text = f"OP{part_flow['op_number'][2:]},{i} | {inp['name']}"
            pos_text = f"Pos. {i} | {inp['name']}"
            update_textbox(slide, op_placeholder, op_text)
            update_textbox(slide, pos_placeholder, pos_text)
        for i, out in enumerate(part_flow.get('outputs', [])):
            op_placeholder = f"OP<x{i}> | <part name>"
            pos_placeholder = f"Pos. <x{i}> | <part name>"
            op_text = f"OP{part_flow['op_number'][2:]},{i} | {out['name']}"
            pos_text = f"Pos. {i} | {out['name']}"
            update_textbox(slide, op_placeholder, op_text)
            update_textbox(slide, pos_placeholder, pos_text)
            update_textbox(slide, "<op output name>", out['name'])
        add_inputs_to_slide(slide, part_flow.get('inputs', []), presentation)
        add_outputs_to_slide(slide, part_flow.get('outputs', []), presentation)
        if part_flow.get('outputs'):
            add_image(slide, "Example output", part_flow['outputs'][0]['image'])
    # Remove slides where none of the placeholders were replaced
    slides_to_remove = []
    for idx, slide in enumerate(list(slides)):
        has_main_placeholder = False
        for shape in slide.shapes:
            if shape.has_text_frame and shape.text:
                if re.search(r"OP<x> \| Part Flow", shape.text):
                    has_main_placeholder = True
                    break
        if has_main_placeholder:
            slides_to_remove.append(idx)
    for idx in reversed(slides_to_remove):
        rId = slides._sldIdLst[idx].rId
        slides._sldIdLst.remove(slides._sldIdLst[idx])
    presentation.save(output_path)
    print(f"Updated PowerPoint saved as {output_path}")

def cleanup_temp_files(file_path):
    """Delete temporary files after they have been sent to the client"""
    if os.path.exists(file_path):
        os.remove(file_path)

def delayed_cleanup(path, delay_seconds=600):
    time.sleep(delay_seconds)
    if os.path.exists(path):
        shutil.rmtree(path)

@router.post("/api/export/ppt")
async def export_ppt(
    background_tasks: BackgroundTasks,
    request: PPTExportRequest
):
    """
    Export a PowerPoint presentation using project_id and pipeline_id, fetching info from the DB.
    """
    try:
        project_id = request.project_id
        pipeline_id = request.pipeline_id
        if not project_id or not pipeline_id:
            raise HTTPException(status_code=400, detail="project_id and pipeline_id are required")
        project = find_project(project_id)
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")
        project_name = project.name or f"Project_{project_id}"
        db = get_db()
        settings = find_settings_by_pipeline(pipeline_id)
        part_flows = []
        op_groups = {}
        for setting in settings:
            op_number = f"OP{getattr(setting, 'OpNummer', getattr(setting, 'op_nummer', ''))}"
            if op_number not in op_groups:
                op_groups[op_number] = []
            op_groups[op_number].append(setting)
        for op_number, group in op_groups.items():
            group_sorted = sorted(group, key=lambda s: getattr(s, 'order', 0))
            inputs = []
            outputs = []
            for setting in group_sorted:
                screenshot = (
                    db.query(Screenshot)
                    .filter(Screenshot.setting_id == setting.id)
                    .order_by(Screenshot.created_at.desc())
                    .first()
                )
                image_path = None
                if screenshot and screenshot.image_data:
                    image_path = f"temp_screenshot_{screenshot.id}.png"
                    with open(image_path, "wb") as f:
                        f.write(screenshot.image_data)
                entry = {
                    "name": getattr(setting, 'name', ''),
                    "image": image_path or "",
                    "order": getattr(setting, 'order', 0)
                }
                pptyp = getattr(setting, "PPtyp", "").lower()
                if pptyp == "input":
                    inputs.append(entry)
                elif pptyp == "output":
                    outputs.append(entry)
            inputs_sorted = sorted(inputs, key=lambda e: e['order'])
            outputs_sorted = sorted(outputs, key=lambda e: e['order'])
            part_flows.append({
                "op_number": op_number,
                "part_name": getattr(group_sorted[0], 'name', ''),
                "inputs": inputs_sorted,
                "outputs": outputs_sorted
            })
        db.close()
        json_data = {
            "project_name": project_name,
            "customer_logo": "data/customer_logo.png",
            "contact_info": {
                "phone": "+49-123-4567890",
                "name": "John Doe",
                "date": "2025-03-11"
            },
            "part_flows": part_flows,
            "positions": [],
            "weld_plan": [],
            "images": {}
        }
        temp_dir = tempfile.mkdtemp()
        output_filename = f"export_{uuid.uuid4()}.pptx"
        output_path = os.path.join(temp_dir, output_filename)
        template_path = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "template_ppt1.pptx")
        if not os.path.exists(template_path):
            raise HTTPException(status_code=404, detail="PowerPoint template not found")
        update_pptx(template_path, json_data, output_path)
        background_tasks.add_task(cleanup_temp_files, output_path)
        background_tasks.add_task(shutil.rmtree, temp_dir)
        return FileResponse(
            path=output_path,
            filename=f"{project_name}_export.pptx",
            media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation"
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate PowerPoint from DB: {str(e)}")

@router.post("/api/export/ppt/preview")
async def preview_ppt_data(export_data: PPTExportData = Body(...)):
    """
    Preview the data structure that will be used to generate the PowerPoint presentation.
    Useful for debugging.
    """
    try:
        return {
            "message": "PPT export data is valid",
            "data": export_data.model_dump()
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid PPT export data: {str(e)}")

@router.post("/api/export/ppt/preview-images")
async def export_ppt_preview_images(
    file: UploadFile = File(...),
    background_tasks: BackgroundTasks = None
):
    """
    Convert an uploaded PPTX file to a series of preview images using LibreOffice and pdf2image.
    """
    try:
        # Ensure temp directories are inside the project for static serving
        project_temp_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'temp'))
        os.makedirs(project_temp_dir, exist_ok=True)
        temp_dir = tempfile.mkdtemp(dir=project_temp_dir)
        output_filename = f"preview_{uuid.uuid4()}"
        pptx_path = os.path.join(temp_dir, output_filename + ".pptx")
        pdf_path = os.path.join(temp_dir, output_filename + ".pdf")
        images_dir = os.path.join(temp_dir, "images")
        os.makedirs(images_dir, exist_ok=True)

        # Save uploaded file
        with open(pptx_path, "wb") as buffer:
            content = await file.read()
            buffer.write(content)

        #macos path
        macos_path= '/Applications/LibreOffice.app/Contents/MacOS/soffice'
        # Convert PPTX to PDF using LibreOffice
        libreoffice_cmds = [
            ['libreoffice', '--headless', '--convert-to', 'pdf', '--outdir', temp_dir, pptx_path],
            [r'C:\\Program Files\\LibreOffice\\program\\soffice.exe', '--headless', '--convert-to', 'pdf', '--outdir', temp_dir, pptx_path],
            [macos_path, '--headless', '--convert-to', 'pdf', '--outdir', temp_dir, pptx_path] # For macOS
        ]
        conversion_success = False
        for cmd in libreoffice_cmds:
            try:
                subprocess.run(cmd, check=True)
                conversion_success = True
                break
            except FileNotFoundError:
                continue
            except Exception as e:
                last_exception = e
        if not conversion_success:
            raise HTTPException(status_code=500, detail="LibreOffice (soffice) not found or failed to run. Please ensure LibreOffice is installed and available in PATH or at the default location.")

        # Convert PDF to images and return them as data URLs
        images = convert_from_path(pdf_path)
        image_data_urls = [] 
        for i, image in enumerate(images):
            image_path = os.path.join(images_dir, f"slide_{i+1}.png")
            image.save(image_path, "PNG")
            
            # Read the image file in binary mode
            with open(image_path, "rb") as image_file:
                # Encode the binary data into a Base64 string
                encoded_string = base64.b64encode(image_file.read()).decode('utf-8')
                # Create a data URL and add it to our list
                data_url = f"data:image/png;base64,{encoded_string}"
                image_data_urls.append(data_url)

        # Schedule delayed cleanup (10 minutes)
        if background_tasks:
            background_tasks.add_task(delayed_cleanup, temp_dir, 600)

        return JSONResponse({
            "image_data_urls": image_data_urls,
            "total_slides": len(images),
            "pptx_file_path": pptx_path
        })
    except Exception as e:
        if os.path.exists(temp_dir):
            shutil.rmtree(temp_dir)
        raise HTTPException(status_code=500, detail=f"Failed to generate preview images: {str(e)}")

@router.get("/api/export/ppt/preview-images/{temp_folder}/{pptx_filename}")
async def preview_existing_pptx(
    temp_folder: str,
    pptx_filename: str,
    background_tasks: BackgroundTasks = None
):
    temp_dir = None  # Initialize to avoid UnboundLocalError
    try:
        # Build the file path inside the known temp directory
        file_path = os.path.join(os.path.dirname(__file__), 'temp', temp_folder, pptx_filename)
        if not os.path.exists(file_path):
            raise HTTPException(status_code=404, detail="PPTX file not found")

        # Ensure temp directories are inside the project for static serving
        project_temp_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), 'temp'))
        os.makedirs(project_temp_dir, exist_ok=True)
        temp_dir = tempfile.mkdtemp(dir=project_temp_dir)
        output_filename = f"preview_{uuid.uuid4()}"
        pdf_path = os.path.join(temp_dir, output_filename + ".pdf")
        images_dir = os.path.join(temp_dir, "images")
        os.makedirs(images_dir, exist_ok=True)

        # Convert PPTX to PDF using LibreOffice
        libreoffice_cmds = [
            ['libreoffice', '--headless', '--convert-to', 'pdf', '--outdir', temp_dir, file_path],
            [r'C:\\Program Files\\LibreOffice\\program\\soffice.exe', '--headless', '--convert-to', 'pdf', '--outdir', temp_dir, file_path]
        ]
        conversion_success = False
        for cmd in libreoffice_cmds:
            try:
                subprocess.run(cmd, check=True)
                conversion_success = True
                break
            except FileNotFoundError:
                continue
            except Exception as e:
                last_exception = e
        if not conversion_success:
            raise HTTPException(status_code=500, detail="LibreOffice (soffice) not found or failed to run. Please ensure LibreOffice is installed and available in PATH or at the default location.")

        # Convert PDF to images
        images = convert_from_path(pdf_path)
        image_urls = []
        for i, image in enumerate(images):
            image_path = os.path.join(images_dir, f"slide_{i+1}.png")
            image.save(image_path, "PNG")
            print(f"Saved image: {image_path}")
            image_urls.append(f"/static/temp/{os.path.basename(temp_dir)}/images/slide_{i+1}.png")

        # Schedule cleanup
        if background_tasks:
            background_tasks.add_task(shutil.rmtree, temp_dir)

        return JSONResponse({
            "image_urls": image_urls,
            "total_slides": len(images)
        })
    except Exception as e:
        if temp_dir and os.path.exists(temp_dir):
            shutil.rmtree(temp_dir)
        raise HTTPException(status_code=500, detail=f"Failed to generate preview images: {str(e)}")

@router.get("/api/export/ppt/template-fields")
def get_ppt_template_fields():
    """
    Returns the required input fields for the PPT export endpoint for better UX/documentation.
    """
    return {
        "project_id": 1,
        "pipeline_id": 2
    }
