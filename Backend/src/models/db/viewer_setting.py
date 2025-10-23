# src/models/db/viewer_setting.py
from sqlalchemy import Column, Integer, String,JSON, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from datetime import datetime
from src.models.db.base import Base

class ViewerSettings(Base):
    __tablename__ = "viewer_settings"

    id = Column(Integer, primary_key=True)
    name = Column(String)
    pipeline_id = Column(Integer, ForeignKey("pipeline.id", ondelete="CASCADE"))
    camera = Column(String) 
    visibility = Column(JSON)
    OpNummer = Column(Integer, default=0)
    PPtyp = Column(String, default="")
    order = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    pipeline = relationship("Pipeline", back_populates="settings")

    # Rückbeziehung zu Screenshot
    screenshots = relationship("Screenshot", back_populates="setting", cascade="all, delete-orphan")

