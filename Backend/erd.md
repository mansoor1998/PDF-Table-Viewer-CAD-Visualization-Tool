Enttiy Relationship diagram

```mermaid
erDiagram
    Project {
        int id PK
        string name
        string description
        datetime created_at
        datetime updated_at
    }
    
    File {
        int id PK
        string file_name
        string format
        datetime created_at
        string scanned_file_name
        file_type string
        datetime scanned_at
        int project_id FK
    }

    CADFile {
        string name
        string file_type
        datetime created_at
        int id PK
        int project_id FK
    }

        ScreenshotList {
        string name
        datetime created_at
        int id PK
        int Pipeline_id FK
    }

        Screenshot {
        string name
        string CAD_File_name
        file_type string
        datetime created_at
        int id PK
        int ViewerSettings_id FK
    }

    MetaData {
        int id PK
        int project_id FK
    }

    TableData {
        int id PK
        int row_count
        int col_count
        string polygon
        int metadata_id FK
    }

    TableCell {
        int id PK
        string kind
        int row_index
        int col_index
        int col_span
        int row_span
        string content
        boolean selectable
        int tabledata_id FK
    }

    PowerpointTemplate {
        int id
        string template_path
        string name
        datetime created_at
        datetime updated_at
    }

    ProjectPowerpoint {
        int id PK
        int project_id FK
        int template_id FK
        string instance_path
        datetime created_at
        datetime updated_at
    }

    PageVersion {
        int id
        int project_powerpoint_id FK
        int template_page_version_id FK
        boolean is_template
        datetime created_at
        datetime updated_at
    }

    Page {
        int id
        int page_version_id
        int order_no
    }

    PlaceholderKey {
        int id
        int page_id
        string key
        string value
        string type
    }

    Pipeline {
        string name
        int id PK
        int project_id FK
        datetime created_at
        datetime updated_at
    }

    ViewerSettings {
        string name
        string camera
        int order
        int id PK
        int pipeline_id FK
    }

    Meshlist {
        list Meshs
        int Size
        int id PK
        int ViewerSettings_id FK
    }

    Mesh {
        int x
        int y
        int z
        string name
        int id PK
        int Meshlist_id FK
    }




    Project ||--o{ File : has
    Project ||--o{ CADFile : has
    Project ||--o{ CADFile : has
    Project ||--o{ MetaData : has
    MetaData ||--o{ TableData : has
    TableData ||--o{ TableCell : has

    Project ||--o{ Pipeline : has
    Pipeline ||--o{ ViewerSettings : has
    Pipeline ||--o{ ScreenshotList : has
    ScreenshotList ||--o{ Screenshot : has
    Pipeline ||--o{ ScreenshotList : has
    ScreenshotList ||--o{ Screenshot : has
    ViewerSettings ||--o{ Meshlist  : has
    Meshlist ||--o{ Mesh  : has

    Project ||--o{ ProjectPowerpoint : has
    PowerpointTemplate ||--o{ ProjectPowerpoint : has
    ProjectPowerpoint ||--o{ PageVersion : has
    PowerpointTemplate ||--o{ PageVersion : has
    PageVersion ||--o{ Page : has
    Page ||--o{ PlaceholderKey : has

    
```
