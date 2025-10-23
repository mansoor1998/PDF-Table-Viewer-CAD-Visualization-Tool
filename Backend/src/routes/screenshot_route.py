from fastapi import APIRouter, HTTPException, Depends, UploadFile, File
from sqlalchemy.orm import Session
from datetime import datetime
from pydantic import BaseModel
from src.models.db.screenshot import Screenshot
from src.repository.base_engine import get_db
import base64
from fastapi.responses import Response, StreamingResponse
import io
import zipfile

router = APIRouter(
    prefix="/api/screenshot",
    tags=["Screenshot"]
)

# Pydantic model for screenshot creation
class ScreenshotCreate(BaseModel):
    name: str
    CAD_file_name: str
    file_type: str = None
    setting_id: int

# 1. Screenshot (ohne Bild) anlegen
@router.post("/add")
def add_screenshot(
    data: ScreenshotCreate,
    db: Session = Depends(get_db)
):
    """
    Create a new screenshot entry or update existing one for the setting.
    Only one screenshot per setting_id is allowed.
    """
    try:
        # Check for existing screenshot for this setting (only one screenshot per setting allowed)
        existing_screenshot = db.query(Screenshot).filter_by(
            setting_id=data.setting_id
        ).first()
        if existing_screenshot:
            # If a screenshot for this setting exists, delete it before creating a new one
            db.delete(existing_screenshot)
            db.commit()
        
        # Create new screenshot
        screenshot = Screenshot(
            name=data.name,
            CAD_file_name=data.CAD_file_name,
            file_type=data.file_type,
            setting_id=data.setting_id,
            created_at=datetime.utcnow(),
            image_data=b""  # Leeres Bild als Platzhalter
        )
        db.add(screenshot)
        db.commit()
        db.refresh(screenshot)
        return {"message": "Screenshot created", "screenshot_id": screenshot.id}
    finally:
        db.close()

# 2. Bild zu bestehendem Screenshot hinzufügen
@router.post("/add_image/{screenshot_id}")
async def add_image_to_screenshot(
    screenshot_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db)
):
    """
    Upload image data for an existing screenshot.
    """
    try:
        screenshot = db.query(Screenshot).filter_by(id=screenshot_id).first()
        if not screenshot:
            raise HTTPException(status_code=404, detail="Screenshot nicht gefunden.")
        image_data = await file.read()
        if not image_data:
            raise HTTPException(status_code=400, detail="Leere Bilddatei.")
        screenshot.image_data = image_data
        screenshot.file_type = screenshot.file_type or file.content_type
        db.commit()
        db.refresh(screenshot)
        return {"message": "Bild zum Screenshot hinzugefügt", "screenshot_id": screenshot.id}
    finally:
        db.close()

# 7. Alle Screenshots abrufen (ohne Bilddaten)
@router.get("/all")
def get_all_screenshots(db: Session = Depends(get_db)):
    """
    Return all screenshots (without image data).
    """
    try:
        screenshots = db.query(Screenshot).all()
        return [
            {
                "id": s.id,
                "name": s.name,
                "CAD_file_name": s.CAD_file_name,
                "file_type": s.file_type,
                "created_at": s.created_at,
                "setting_id": s.setting_id
            } for s in screenshots
        ]
    finally:
        db.close()

# 8. Alle Screenshot-Bilder abrufen
@router.get("/all_images")
def get_all_screenshot_images(db: Session = Depends(get_db)):
    """
    Return all screenshot image URLs.
    """
    try:
        screenshots = db.query(Screenshot).all()
        return [
            {
                "id": s.id,
                "file_type": s.file_type,
                "image_url": f"/api/screenshot/image/{s.id}"
            } for s in screenshots if s.image_data
        ]
    finally:
        db.close()

# 9. Alle Screenshot-Bilder als ZIP herunterladen
@router.get("/all_images_download")
def download_all_screenshot_images(db: Session = Depends(get_db)):
    """
    Download all screenshot images as a ZIP archive.
    """
    try:
        screenshots = db.query(Screenshot).all()
        zip_buffer = io.BytesIO()
        with zipfile.ZipFile(zip_buffer, "w") as zip_file:
            for s in screenshots:
                if s.image_data:
                    ext = (s.file_type or "image/png").split("/")[-1]
                    filename = f"screenshot_{s.id}.{ext}"
                    zip_file.writestr(filename, s.image_data)
        zip_buffer.seek(0)
        return StreamingResponse(
            zip_buffer,
            media_type="application/x-zip-compressed",
            headers={"Content-Disposition": "attachment; filename=screenshots.zip"}
        )
    finally:
        db.close()

# 3. Alle Screenshots zu einer ViewerSettings-ID abrufen
@router.get("/by_setting/{setting_id}")
def get_screenshots_by_setting(
    setting_id: int,
    db: Session = Depends(get_db)
):
    """
    Retrieve all screenshots for a given setting_id.
    """
    try:
        screenshots = db.query(Screenshot).filter_by(setting_id=setting_id).all()
        return [
            {
                "id": s.id,
                "name": s.name,
                "CAD_file_name": s.CAD_file_name,
                "file_type": s.file_type,
                "created_at": s.created_at
            } for s in screenshots
        ]
    finally:
        db.close()

# 4. Einzelnen Screenshot abrufen (ohne Bilddaten)
@router.get("/{screenshot_id}")
def get_single_screenshot(
    screenshot_id: int,
    db: Session = Depends(get_db)
):
    """
    Retrieve a single screenshot by its ID (without image data).
    """
    try:
        screenshot = db.query(Screenshot).filter_by(id=screenshot_id).first()
        if not screenshot:
            raise HTTPException(status_code=404, detail="Screenshot nicht gefunden.")
        return {
            "id": screenshot.id,
            "name": screenshot.name,
            "CAD_file_name": screenshot.CAD_file_name,
            "file_type": screenshot.file_type,
            "created_at": screenshot.created_at,
            "setting_id": screenshot.setting_id
        }
    finally:
        db.close()

# 5. Screenshot-Bild abrufen
@router.get("/image/{screenshot_id}")
def get_screenshot_image(
    screenshot_id: int,
    db: Session = Depends(get_db)
):
    """
    Retrieve the image data for a screenshot.
    """
    try:
        screenshot = db.query(Screenshot).filter_by(id=screenshot_id).first()
        if not screenshot or not screenshot.image_data:
            raise HTTPException(status_code=404, detail="Screenshot oder Bild nicht gefunden.")
        return Response(content=screenshot.image_data, media_type=screenshot.file_type or "image/png")
    finally:
        db.close()

# 6. Screenshot löschen
@router.delete("/delete/{screenshot_id}")
def delete_screenshot(
    screenshot_id: int,
    db: Session = Depends(get_db)
):
    """
    Delete a screenshot by its ID.
    """
    try:
        screenshot = db.query(Screenshot).filter_by(id=screenshot_id).first()
        if not screenshot:
            raise HTTPException(status_code=404, detail="Screenshot nicht gefunden.")
        db.delete(screenshot)
        db.commit()
        return {"message": f"Screenshot {screenshot_id} gelöscht"}
    finally:
        db.close()



