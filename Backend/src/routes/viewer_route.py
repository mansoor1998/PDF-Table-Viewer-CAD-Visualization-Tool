from fastapi import APIRouter, HTTPException, Depends
from sqlalchemy.orm import Session, joinedload
from typing import List
from datetime import datetime

from src.repository import viewer_repository, project_repository
from src.repository.base_engine import get_db
from src.models.viewer_data import ViewerPipelineData
from src.models.db.pipeline import Pipeline
from src.models.db.viewer_setting import ViewerSettings
import json


router = APIRouter(
    prefix="/api/viewer",
    tags=["3DViewer"]
)

# ✅ Neue Pipeline erstellen
@router.post("/{project_id}/create_pipeline/{name}")
def create_pipeline(project_id: int, name:str, db: Session = Depends(get_db)):
    project = project_repository.find_project(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Projekt nicht gefunden.")

    pipeline = Pipeline(project_id=project_id,name=name)
    db.add(pipeline)
    db.commit()
    db.refresh(pipeline)

    return {"message": "Pipeline erstellt", "pipeline_id": pipeline.id}


# ✅ Settings zur Pipeline hinzufügen
@router.post("/{project_id}/add_settings/{pipeline_id}/{name}")
def add_settings(project_id: int, pipeline_id: int, name: str, data: ViewerPipelineData, db: Session = Depends(get_db)):
    pipeline = db.query(Pipeline).filter_by(id=pipeline_id, project_id=project_id).first()
    if not pipeline:
        raise HTTPException(status_code=404, detail="Pipeline nicht gefunden.")

    order_offset = db.query(ViewerSettings).filter_by(pipeline_id=pipeline_id).count()

    if not data.settings:
        raise HTTPException(status_code=400, detail="Keine Settings übergeben.")

    new_settings = []
    for i, setting_data in enumerate(data.settings):
        setting = ViewerSettings(
            name=name,
            pipeline_id=pipeline_id,
            camera=setting_data.camera,
            visibility=setting_data.visibility,
            OpNummer=getattr(setting_data, "OpNummer", 0),  # Standardwert 0, falls nicht vorhanden
            PPtyp=getattr(setting_data, "PPtyp", ""),       # Standardwert "", falls nicht vorhanden
            order=order_offset + i,
            created_at=datetime.utcnow(),
            updated_at=datetime.utcnow()
        )
        db.add(setting)
        new_settings.append(setting)

    db.commit()

    return {
        "message": f"{len(new_settings)} Settings zur Pipeline {pipeline_id} hinzugefügt",
        "setting_id": new_settings[-1].id if new_settings else None,
        "settings_name": new_settings[-1].name if new_settings else None,
    }

# PATCH: OPNummer und PPtyp eines Settings aktualisieren
@router.patch("/{project_id}/update_setting/{setting_id}")
def update_setting(project_id: int, setting_id: int, payload: dict, db: Session = Depends(get_db)):
    setting = db.query(ViewerSettings).filter_by(id=setting_id).first()
    if not setting:
        raise HTTPException(status_code=404, detail="Setting nicht gefunden.")
    if "OpNummer" in payload:
        setting.OpNummer = payload["OpNummer"]
    if "PPtyp" in payload:
        setting.PPtyp = payload["PPtyp"]
    db.commit()
    return {"message": "Setting aktualisiert"}

# ✅ Alle Pipelines eines Projekts inkl. Settings
@router.get("/{project_id}/pipelines")
def get_pipelines_by_project(project_id: int, db: Session = Depends(get_db)):
    pipelines = db.query(Pipeline).options(joinedload(Pipeline.settings)).filter_by(project_id=project_id).all()
    return [
        {
            "pipeline_id": p.id,
            "pipeline_name": p.name,
            "settings": [
                {
                    "id": s.id,
                    "name": s.name,
                    "camera": s.camera,
                    "visibility": s.visibility,
                    "order": s.order,
                    "OpNummer": s.OpNummer,
                    "PPtyp": s.PPtyp
                } for s in sorted(p.settings, key=lambda x: x.order)
            ]
        } for p in pipelines
    ]

@router.get("/{project_id}/pipeline/{pipeline_id}")
def get_single_pipeline(project_id: int, pipeline_id: int, db: Session = Depends(get_db)):
    pipeline = db.query(Pipeline).options(joinedload(Pipeline.settings)).filter_by(id=pipeline_id, project_id=project_id).first()
    if not pipeline:
        raise HTTPException(status_code=404, detail="Pipeline nicht gefunden.")
    return {
        "pipeline_id": pipeline.id,
        "pipeline_name": pipeline.name,
        "settings": [
            {
                "id": s.id,
                "name": s.name,
                "camera": s.camera,
                "visibility": s.visibility,
                "order": s.order,
                "OpNummer": s.OpNummer,
                "PPtyp": s.PPtyp
            } for s in sorted(pipeline.settings, key=lambda x: x.order)
        ]
    }

@router.get("/{project_id}/{pipeline_id}/setting/{setting_id}")
def get_single_setting(project_id: int, pipeline_id: int, setting_id: int, db: Session = Depends(get_db)):
    setting = db.query(ViewerSettings).filter_by(id=setting_id, pipeline_id=pipeline_id).first()
    if not setting:
        raise HTTPException(status_code=404, detail="Setting nicht gefunden.")
    return {
        "id": setting.id,
        "name": setting.name,
        "camera": setting.camera,
        "visibility": setting.visibility,
        "order": setting.order,
        "OpNummer": setting.OpNummer,
        "PPtyp": setting.PPtyp
    }

# ✅ Reihenfolge der Settings aktualisieren
@router.post("/{project_id}/reorder_settings/{pipeline_id}")
def reorder_settings(pipeline_id: int, new_order: List[int], db: Session = Depends(get_db)):
    settings = db.query(ViewerSettings).filter_by(pipeline_id=pipeline_id).all()
    setting_dict = {s.id: s for s in settings}

    if set(new_order) != set(setting_dict.keys()):
        raise HTTPException(status_code=400, detail="Ungültige Setting-IDs zur Neuordnung.")

    for index, setting_id in enumerate(new_order, start=1):
        setting_dict[setting_id].order = index

    db.commit()
    return {"message": "Reihenfolge aktualisiert"}


# ✅ Einzelnes Setting löschen
@router.delete("/{project_id}/delete_setting/{setting_id}")
def delete_setting(setting_id: int, db: Session = Depends(get_db)):
    setting = db.query(ViewerSettings).filter_by(id=setting_id).first()
    if not setting:
        raise HTTPException(status_code=404, detail="Setting nicht gefunden.")
    
    db.delete(setting)
    db.commit()
    return {"message": f"Setting {setting_id} gelöscht"}


# ✅ Pipeline löschen (inkl. Settings über CASCADE)
@router.delete("/{project_id}/delete_pipeline/{pipeline_id}")
def delete_pipeline(pipeline_id: int, db: Session = Depends(get_db)):
    pipeline = db.query(Pipeline).filter_by(id=pipeline_id).first()
    if not pipeline:
        raise HTTPException(status_code=404, detail="Pipeline nicht gefunden.")

    db.delete(pipeline)
    db.commit()
    return {"message": f"Pipeline {pipeline_id} gelöscht"}
