# src/models/db/cadfile.py
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from datetime import datetime
from src.models.db.base import Base

class CADFile(Base):
    __tablename__ = "cadfile"

    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)
    file_type = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    project_id = Column(Integer,ForeignKey("project.id", ondelete="CASCADE"),nullable=False)
    project = relationship("Project", back_populates="cad_files")
