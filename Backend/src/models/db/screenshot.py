# src/models/db/screenshot.py
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, LargeBinary
from sqlalchemy.orm import relationship
from datetime import datetime
from src.models.db.base import Base

class Screenshot(Base):
    __tablename__ = "screenshot"

    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)
    image_data = Column(LargeBinary, nullable=False)
    CAD_file_name = Column(String, nullable=False)
    file_type = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    setting_id = Column(Integer, ForeignKey("viewer_settings.id", ondelete="CASCADE"), nullable=False)

    # Beziehung zu ViewerSettings
    setting = relationship("ViewerSettings", back_populates="screenshots")
