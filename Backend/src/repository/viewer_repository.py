from sqlalchemy.orm import Session
from src.models.db.pipeline import Pipeline
from src.models.db.project import Project
from src.models.db.viewer_setting import ViewerSettings
from src.repository.base_engine import get_db

def find_pipelines(project_id: int):
    with get_db() as session:
        return session.query(Pipeline).filter(Pipeline.project_id == project_id).all()

def find_pipeline_by_ids(project_id: int, pipeline_id: int):
    with get_db() as session:
        return session.query(Pipeline).filter(
            Pipeline.project_id == project_id,
            Pipeline.id == pipeline_id
        ).first()

def insert_pipeline(pipeline: Pipeline):
    with get_db() as session:
        session.add(pipeline)
        session.commit()
        session.refresh(pipeline)
        return pipeline

def insert_settings(pipeline_id: int, settings: list[ViewerSettings]):
    with get_db() as session:
        for index, setting_data in enumerate(settings, start=1):
            setting = ViewerSettings(
                pipeline_id=pipeline_id,
                camera=setting_data.camera,
                visibility=setting_data.visibility,
                order=index
    )
            session.add(setting)
        session.commit()

def update_pipeline(pipeline: Pipeline):
    with get_db() as session:
        session.commit()
        session.refresh(pipeline)
        return pipeline

def find_settings_by_pipeline(pipeline_id: int):
    with get_db() as session:
        return session.query(ViewerSettings).filter(
            ViewerSettings.pipeline_id == pipeline_id
        ).order_by(ViewerSettings.order).all()

def find_setting_by_ids(pipeline_id: int, setting_id: int):
    with get_db() as session:
        return session.query(ViewerSettings).filter(
            ViewerSettings.pipeline_id == pipeline_id,
            ViewerSettings.id == setting_id
        ).first()

def delete_setting(setting_id: int):
    with get_db() as session:
        setting = session.query(ViewerSettings).filter(ViewerSettings.id == setting_id).first()
        if setting:
            session.delete(setting)
            session.commit()
            return True
        return False

def delete_pipeline(pipeline_id: int):
    with get_db() as session:
        pipeline = session.query(Pipeline).filter(Pipeline.id == pipeline_id).first()
        if pipeline:
            session.delete(pipeline)
            session.commit()
            return True
        return False

def reorder_settings(pipeline_id: int, new_order: list[int]):
    with get_db() as session:
        settings = session.query(ViewerSettings).filter(ViewerSettings.pipeline_id == pipeline_id).all()
        current_ids = {s.id for s in settings}
        if set(new_order) != current_ids:
            raise ValueError("Die neue Reihenfolge stimmt nicht mit den vorhandenen Settings überein.")
        for index, setting_id in enumerate(new_order, start=1):
            setting = session.query(ViewerSettings).filter(
                ViewerSettings.id == setting_id,
                ViewerSettings.pipeline_id == pipeline_id
            ).first()
            if setting:
                setting.order = index
        session.commit()

