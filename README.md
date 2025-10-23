# PDF Table Viewer & CAD Visualization Tool

This application provides tools for:

1. PDF document analysis and table extraction
2. 3D CAD model viewing and screenshot generation

## Core Components

- **PDF Table Viewer**: Extract and edit tabular data from PDF documents
- **CAD Visualization**: View and generate screenshots of 3D CAD models

## Documentation

- [CAD Viewer Documentation](./CAD_VIEWER_DOCS.md): Usage guide for the CAD viewer and screenshot functionality
- [Feature Vector Guide](./FEATURE_VECTOR_GUIDE.md): Information on feature vector processing
- [Debug Guide](./DEBUG_GUIDE.md): Troubleshooting help
- [Mesh Debug Guide](./MESH_DEBUG_GUIDE.md): Help with mesh-related issues

## Technology Stack

- React + TypeScript + Vite

This application is built with React and TypeScript using Vite for fast development.

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type aware lint rules:

- Configure the top-level `parserOptions` property like this:

```js
export default {
  // other rules...
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
    project: ['./tsconfig.json', './tsconfig.node.json'],
    tsconfigRootDir: __dirname,
  },
}
```

- Replace `plugin:@typescript-eslint/recommended` to `plugin:@typescript-eslint/recommended-type-checked` or `plugin:@typescript-eslint/strict-type-checked`
- Optionally add `plugin:@typescript-eslint/stylistic-type-checked`
- Install [eslint-plugin-react](https://github.com/jsx-eslint/eslint-plugin-react) and add `plugin:react/recommended` & `plugin:react/jsx-runtime` to the `extends` list


TODOs:

Backend (DONE)
- Patch Request for the table cells,
	- get the project id metatable id information
	- body request is the following
 		[{ id: 2, content: "change in data" }] -> an example of how the data is going to look like. id to be changed is table cell id and the content is new value that will be assigned.

Frontend
- the recents section in the home page should load the project file data from the backend. (DONE)
- refactor the upload drawing page, remove impediments and make it better (DONE)
- if the file exists the send a patch request for the project update (not important we can do this later.)


- implement the table review page. (DONE)
- implement the table export page.

- implement restrictions on the form creation. i.e, the step form can only move forward once the user uploads, export functionality can only go forward after review etc. (Partially done.)

- create a small alert pop up if the user wants to return outside the project creation page without completing it first.

- create another route where user can see the table information (just use the same review route without letting the user to make any edits.)  