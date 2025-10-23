from typing import List, Optional
from pydantic import BaseModel, Field

class ViewerSettings(BaseModel):
    name:   str = "noName"
    camera: str
    visibility: List[str] = Field(default_factory=list)  # immer ein Array
    OpNummer: int = 0
    PPtyp: str = ""

class ViewerPipelineData(BaseModel):
    settings: List[ViewerSettings] = []

class Mesh(BaseModel):
    x:    int 
    y:    int 
    z:    int 
    name: str

class Meshlist(BaseModel):
    meshs: List[Mesh] = []
    Size:  int = len(meshs)




