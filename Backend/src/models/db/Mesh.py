# src/models/db/viewer_setting.py
from sqlalchemy import Column, Integer, String,JSON, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from datetime import datetime
from src.models.db.base import Base


class Mesh(Base):
    __tablename__ = "mesh"
    
    id = Column(Integer, primary_key=True)
    x = Column(Integer)
    y = Column(Integer)
    z = Column(Integer)
    name = Column(String)
    meshlist_id = Column( Integer,ForeignKey("meshlist.id", ondelete="CASCADE"))
    meshlist = relationship("Meshlist",back_populates="meshes")