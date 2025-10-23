# Software Documentation for pdf-table-viewer

**Author:** [Your Name]  
**Date:** [Today’s Date]

---

## 1. Relevant Background Information and Pre-Requisites

- **Familiarity Required:**  
  - Python (Backend, FastAPI, SQLAlchemy)
  - TypeScript/React (Frontend)
  - Docker (for deployment)
  - Database basics (SQLite or other, see `Viewer.db`)
- **Documentation Links:**  
  - [PEP8 Python Style Guide](https://www.python.org/dev/peps/pep-0008/)
  - [React Docs](https://react.dev/)
  - [FastAPI Docs](https://fastapi.tiangolo.com/)
- **Developer Notes:**  
  - Backend code in `Backend/`
  - Frontend code in `src/`
  - Database migrations in `Backend/alembic/`
  - Static assets in `public/` and `Backend/public/`

---

## 2. Requirements Overview

- **User Interfaces:**  
  - Web-based UI for uploading/viewing PDFs, table extraction, and project management.
- **Technical Interfaces:**  
  - REST API (FastAPI, see `Backend/src/routes/`)
  - Database (SQLite by default)
- **Runtime Constraints:**  
  - Requires Python 3.8+, Node.js 16+, Docker (optional for deployment)

---

## 3. TODO Section

### 3.1 Installation

- Backend:  
  - `cd Backend/`
  - `pip install -r requirements.txt`
  - (Optional) `docker-compose up`
- Frontend:  
  - `npm install`
  - `npm run dev`
- Dependencies:  
  - See `Backend/requirements.txt` and `package.json`

### 3.2 Getting Started

- Start backend: `python Backend/main.py`
- Start frontend: `npm run dev`
- Access via browser at `http://localhost:3000`

### 3.3 Context

- **Black-box View:**  
  - The system extracts tables from PDFs and allows user review and export.
- **Neighboring Systems:**  
  - None by default; can be extended for cloud storage, etc.
- **Information Exchange:**  
  - PDF/image files in, table data out (JSON, XLSX, PPTX)

### 3.4 Conventions

- **Python:** PEP8
- **TypeScript:** Standard React/TS best practices
- **Project-specific:**  
  - Use DTOs for API payloads (`Backend/src/dto/`)
  - Use models for DB and data (`Backend/src/models/`, `src/models/`)

### 3.5 Architecture Constraints

| Category    | Constraint     | Description                                      |
|-------------|---------------|--------------------------------------------------|
| OS          | Windows/Linux  | Developed/tested on both                         |
| Database    | SQLite         | Default, can be swapped                          |
| Frontend    | React/TS       | SPA                                              |
| Backend     | FastAPI        | RESTful API                                      |

### 3.6 Technical Interfaces

- **API:** REST (see `Backend/src/routes/`)
- **Database:** SQLAlchemy ORM (see `Backend/src/models/db/`)
- **File I/O:** PDF/image upload, static file serving

### 3.7 User Interfaces

- **Dynamic:**  
  - State transitions for project creation, document review, export
- **Static:**  
  - See `src/pages/` for main UI flows

### 3.8 Design Decisions

- **Backend/Frontend split** for scalability
- **DTO pattern** for API payloads
- **Alembic** for DB migrations
- **Docker** for deployment

### 3.9 Public Interfaces (Example)

**Backend API Example:**
```python
# Backend/src/routes/table_route.py
@router.post("/extract-table")
def extract_table(file: UploadFile):
    ...
```

**Frontend Component Example:**
```tsx
// src/pages/CreateProject/ReviewTable/ReviewTable.tsx
export function ReviewTable(props) { ... }
```

### 3.10 Solution Strategy

- Modular backend (routes, services, models, DTOs)
- Decoupled frontend (React SPA)
- Clear API contracts
- Extensible for new document types

### 3.11 Test Strategy

- **Backend:**  
  - See `Backend/test_screenshot_route.py`, `Backend/test_viewer_settings.py`
- **Frontend:**  
  - [Add test locations if present]
- **Manual Testing:**  
  - Upload, extract, review, export flows

### 3.12 Building Block View

- **Backend:**  
  - Routes → Services → Models/DB
- **Frontend:**  
  - Pages → Components → Store/Models

### 3.13 Runtime View

- **Startup:**  
  - Backend: Loads config, DB, starts API
  - Frontend: Loads SPA, fetches config
- **Typical Scenarios:**  
  - User uploads PDF → Table extraction → Review → Export

### 3.14 Deployment View

- **Docker Compose:**  
  - See `Backend/docker-compose.yaml`
- **Environment:**  
  - Local or server, with Docker or manual setup

### 3.15 Libraries and External Software

| Name         | URL/Author                  | License   | Description                |
|--------------|-----------------------------|-----------|----------------------------|
| FastAPI      | https://fastapi.tiangolo.com| MIT       | Backend API framework      |
| React        | https://react.dev/          | MIT       | Frontend UI                |
| SQLAlchemy   | https://sqlalchemy.org/     | MIT       | ORM for DB                 |
| Alembic      | https://alembic.sqlalchemy.org/ | MIT   | DB migrations              |
| Vite         | https://vitejs.dev/         | MIT       | Frontend build tool        |

### 3.16 About arc42

- This documentation structure is based on the arc42 template.

---

## Literature and References

- [arc42 Documentation](http://www.arc42.de/)
- [FastAPI Docs](https://fastapi.tiangolo.com/)
- [React Docs](https://react.dev/)

---

## Acknowledgements and Collaborators

- [List your team, contributors, and any external collaborators here]

---

## Index

- Backend API
- Frontend Components
- Database Models
- DTOs
- Services

---

**Next Steps:**  
- Fill in each section with more project-specific details as needed.
- Add diagrams/screenshots for UI and architecture where helpful.
- Keep this document updated as the project evolves.

---

## 3D Viewer Module

The 3D Viewer Module enables CAD model visualization and interaction using the O3DV library.

#### 3.17.1 Architecture and Integration

- **Component:** `src/pages/ViewerModule/ViewerPage.tsx`
- **Engine:** O3DV (Online 3D Viewer) in `src/vendor/o3dv/`
- **Git for Engine:** https://github.com/kovacsv/Online3DViewer
- **Formats:** STEP (.stp, .step), other CAD formats
- **Database:** SQLite storage for projects, pipelines, visibility settings

#### 3.17.2 STEP File Import Limitations

**Known Issues:**
- Missing names for parts of STEP Files
- Hierarchical structure not fully resolved (occt-import-js limitation)
- Fallback to numeric IDs: `meshKey.slice(0, 8)`

#### 3.17.3 Identical Parts Recognition

**Geometric Fingerprinting:**
```javascript
// Generate coordinate fingerprint: [x, y, z, radius, volume]
const fingerprint = [
  boundingSphere.center.x, boundingSphere.center.y, boundingSphere.center.z,
  boundingSphere.radius,
  calculateVolume(boundingBox)
];
```

**Feature Matching:**
- Tolerance-based comparison of geometric properties
- Bounding sphere center (x,y,z) for spatial identification
- Radius and volume for additional verification
- Applied to visibility settings across model versions

#### 3.17.4 Database Integration

**Storage Format:**
```javascript
// Visibility entries stored as coordinate strings
visibility: [
  "12.345,67.890,-3.210,5.678,123.456|true",  // x,y,z,radius,volume|visible
  "-0.001,0.002,0.003,0.004,0.005|false"
]
```

**Unused Legacy Models (Time Constraints):**
```python
# Backend/src/models/viewer_data.py - Incomplete implementation
class Mesh(BaseModel):
    x: int      # Integer precision insufficient
    y: int
    z: int  
    name: str

class Meshlist(BaseModel):
    meshs: List[Mesh] = []
    Size: int = len(meshs)
```

#### 3.17.5 Key Terms and Concepts

**Core Terminology:**



**Terminology:**
The UI use sometimes diffrent terms as the Codebase to create a more intuitive User experience. To clearfy the condition we provide a mapping Table 

| **What Users See (UI)** | **What Code Uses (Internal)** | **Database Field** | **File Location** |
|-------------------------|-------------------------------|-------------------|------------------|
| **"Routine"** | `pipeline` | `pipeline_name` | #PipelineManagementPage.tsx |
| **"Routine Management"** | `PipelineManagementPage` | - | Page title |
| **"Add Routine"** | `createPipelineAPI()` | - | Button/API call |
| **"Delete Routine"** | `deletePipelineAPI()` | - | Button/API call |
| **"Screenshots"** | `settings` | `viewer_settings` table | Database |
| **"Screenshot in routine"** | `ViewerSettings` object | `name`, `camera`, `visibility` | Individual setting |
| **"No screenshots in routine"** | `settings.length === 0` | - | Empty state message |




**File Structure:**
- **ViewerPage.tsx** - Main component, mesh enumeration, user interaction
- **viewerApi.js** - Screenshot generation, coordinate matching algorithms  
- **viewer_data.py** - Pydantic models (including unused Mesh/Meshlist)

**Workflow Summary:**
1. **Load STEP** → Extract meshes → Generate fingerprints
2. **Save Settings** → Store camera + visibility as coordinate strings  
3. **Load Settings** → Match coordinates → Apply visibility + camera
4. **Generate Screenshots** → Iterate through pipeline settings → Capture images

