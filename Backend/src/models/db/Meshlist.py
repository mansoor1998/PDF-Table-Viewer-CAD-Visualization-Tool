# src/models/db/viewer_setting.py
from sqlalchemy import Column, Integer, String,JSON, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from datetime import datetime
from src.models.db.base import Base

class Meshlist(Base):
    __tablename__ = "meshlist"

    id = Column(Integer, primary_key=True)
    Size = property(lambda self: len(self.meshes))  # entspricht Size = len(meshes)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    viewer_settings_id = Column(Integer,ForeignKey("viewer_settings.id", ondelete="CASCADE"))
    viewer_settings = relationship("ViewerSettings",back_populates="meshlists")
    meshes = relationship("Mesh",back_populates="meshlist",cascade="all, delete-orphan")