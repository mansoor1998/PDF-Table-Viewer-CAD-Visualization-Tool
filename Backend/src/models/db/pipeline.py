from sqlalchemy import Column, Integer,String, ForeignKey, DateTime, func
from sqlalchemy.orm import relationship
from src.models.db.base import Base

class Pipeline(Base):
    __tablename__ = "pipeline"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String)
    project_id = Column(Integer, nullable=False)
    created_at = Column(DateTime, default=func.now())
    updated_at = Column(DateTime, default=func.now(), onupdate=func.now())

    # One-to-Many: Pipeline hat mehrere Settings
    settings = relationship("ViewerSettings", back_populates="pipeline", cascade="all, delete-orphan")