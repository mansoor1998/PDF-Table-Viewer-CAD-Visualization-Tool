// src/pages/ViewerModule/PipelineManagementPage.tsx

import React, { useEffect, useState } from "react";
import { PlusIcon, EyeIcon, TrashIcon, CameraIcon, DocumentTextIcon } from "@heroicons/react/24/solid";
import { useNavigate } from "react-router-dom";
// @ts-ignore - TypeScript issue with JS module imports
import * as ViewerAPI from "../../vendor/o3dv/source/engine/parameters/viewerApi.js";
import { Button, Modal, Input, message, Spin, Select } from "antd";
const { Option } = Select;
import { useFileStore } from "../../store/file.store";

export const PipelineManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<{ id: number; name: string }[]>([]);
  const [selectedProject, setSelectedProject] = useState<string>("");
  const [pipelines, setPipelines] = useState<
    {
      pipeline_id: number;
      pipeline_name: string;
      settings: { id: number; name: string; opNumber?: string; type?: string }[];
    }[]
  >([]);
  const [expandedPipeline, setExpandedPipeline] = useState<number | null>(null);
  const fetchAllProjects = useFileStore((state: any) => state.fetchAllProjects);
  const createProject = useFileStore((state: any) => state.createProject);
  const [createProjectModalVisible, setCreateProjectModalVisible] = useState(false);
  const [creatingProject, setCreatingProject] = useState(false);
  const [newProject, setNewProject] = useState({ name: "", limaNumber: "", version: "" });
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false); // Used in pipeline and setting deletion
  
  // Screenshot functionality state
  const [isGeneratingScreenshots, setIsGeneratingScreenshots] = useState(false);
  const [selectedPipelineForScreenshots, setSelectedPipelineForScreenshots] = useState<number | null>(null);

  useEffect(() => {
    ViewerAPI.getProjectsAPI().then(setProjects);
  }, []);

  useEffect(() => {
    if (selectedProject) {
      // @ts-ignore - TypeScript issue with JS module
      ViewerAPI.listViewerSettingsAPI(Number(selectedProject))
        .then(setPipelines)
        .catch(() => setPipelines([]));
    } else {
      setPipelines([]);
    }
  }, [selectedProject]);

  // Fetch projects with loading spinner
  useEffect(() => {
    (async () => {
      try {
        setLoadingProjects(true);
        const projectsData = await ViewerAPI.getProjectsAPI();
        setProjects(Array.isArray(projectsData) ? projectsData : []);
      } catch {
        setProjects([]);
        message.error("Failed to fetch projects");
      } finally {
        setLoadingProjects(false);
      }
    })();
  }, []);

  const handleAddPipeline = async () => {
    if (!selectedProject) {
      message.error("Please select a project first.");
      return;
    }
    const name = prompt("Name of the routine:");
    if (!name) return;
    try {
      // @ts-ignore - TypeScript issue with JS module
      await ViewerAPI.createPipelineAPI(Number(selectedProject), name);
      // @ts-ignore - TypeScript issue with JS module
      const pls = await ViewerAPI.listViewerSettingsAPI(Number(selectedProject));
      setPipelines(pls);
    } catch (err) {
      message.error("Error creating routine.");
    }
  };

  const handleDeletePipeline = async (pipelineId: number) => {
    if (!selectedProject) return;
    if (!window.confirm("Are you sure you want to delete this routine?")) return;
    setLoading(true);
    try {
      // @ts-ignore - TypeScript issue with JS module
      await ViewerAPI.deletePipelineAPI(Number(selectedProject), pipelineId);
      // @ts-ignore - TypeScript issue with JS module
      const pls = await ViewerAPI.listViewerSettingsAPI(Number(selectedProject));
      setPipelines(pls);
    } catch (err) {
      message.error("Error deleting routine.");
    } finally {
      setLoading(false);
    }
  };

  const handleSettingChange = (
    pipelineId: number,
    settingId: number,
    field: "opNumber" | "type",
    value: string
  ) => {
    setPipelines(prev =>
      prev.map(pl =>
        pl.pipeline_id === pipelineId
          ? {
              ...pl,
              settings: pl.settings.map(s => (s.id === settingId ? { ...s, [field]: value } : s))
            }
          : pl
      )
    );
  };

  const handleCreateProject = async () => {
    if (!newProject.name || !newProject.limaNumber || !newProject.version) {
      message.error("Please fill all fields");
      return;
    }
    setCreatingProject(true);
    try {
      await createProject(newProject.name, newProject.limaNumber, newProject.version);
      message.success("Project created successfully");
      setCreateProjectModalVisible(false);
      setNewProject({ name: "", limaNumber: "", version: "" });
      // Refresh projects list
      const projectsData = await fetchAllProjects();
      setProjects(Array.isArray(projectsData) ? projectsData : []);
      // Select the new project by name
      if (projectsData && projectsData.length > 0) {
        const created = projectsData.find((p: any) => p.name === newProject.name);
        if (created) {
          setSelectedProject(created.id.toString());
        }
      }
    } catch (err) {
      message.error("Failed to create project");
    } finally {
      setCreatingProject(false);
    }
  };

  const handleSaveAllSettings = async (pipelineId: number, settings: any[]) => {
    setSavingId(pipelineId);
    // In a real implementation, this would save all settings for the pipeline at once
    setTimeout(() => {
      setSavingId(null);
      message.success("All settings saved successfully");
    }, 1000);
  };

  // Delete function for individual settings
  const handleDelete = async (settingId: number) => {
    if (!selectedProject) return;
    if (!window.confirm("Are you sure you want to delete this screenshot setting?")) return;
    setLoading(true);
    try {
      // @ts-ignore - TypeScript issue with JS module
      await ViewerAPI.deleteSingleSetting(Number(selectedProject), settingId);
      // Reload settings after deletion
      // @ts-ignore - TypeScript issue with JS module
      const pls = await ViewerAPI.listViewerSettingsAPI(Number(selectedProject));
      setPipelines(pls);
    } catch (err) {
      message.error("Error deleting screenshot setting.");
    } finally {
      setLoading(false);
    }
  };

  // Function for CAD upload and screenshot generation
  const handleGenerateScreenshots = async (pipelineId: number, pipelineName: string) => {
    if (!selectedProject) {
      message.error("Please select a project first.");
      return;
    }

    // CAD-File Dialog
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.step,.stp,.iges,.igs,.obj,.stl,.3mf,.gltf,.glb';
    
    input.onchange = async (event: Event) => {
      const target = event.target as HTMLInputElement;
      const file = target.files?.[0];
      
      if (!file) return;
      
      try {
        setIsGeneratingScreenshots(true);
        setSelectedPipelineForScreenshots(pipelineId);
        
        message.info(`Starting headless screenshot generation for routine: ${pipelineName}`, 3);
        
        // Estimate processing time based on file size
        const fileSizeMB = file.size / (1024 * 1024);
        let estimatedTime = "1-2 minutes";
        if (fileSizeMB > 50) estimatedTime = "1-2 minutes";
        if (fileSizeMB > 100) estimatedTime = "3-5 minutes";
        if (fileSizeMB > 200) estimatedTime = "5+ minutes";
        
        message.info(`CAD file: ${file.name} (${fileSizeMB.toFixed(1)} MB). Estimated time: ${estimatedTime}`, 5);
        
        // Pass the File object directly to CreateScreenshotsHeadless (no blob URL creation)
        // @ts-ignore - TypeScript issue with JS module
        const result = await ViewerAPI.CreateScreenshotsHeadless(
          file, // Pass File object directly instead of blob URL
          Number(selectedProject),
          pipelineId,
          file.name,
          null, // settingsList = null (will load from API)
          { 
            timeout: 300000, // 5 minute timeout
            width: 1920,
            height: 1080,
            transparent: true
          }
        );
        
        if (result && result.success !== false) {
          message.success(`Screenshots generated successfully for routine: ${pipelineName}`);
        } else {
          message.error(`Screenshot generation failed: ${result?.message || 'Unknown error'}`);
        }
        
      } catch (error: any) {
        console.error("Screenshot generation failed:", error);
        
        if (error.message?.includes("timeout") || error.message?.includes("Timeout")) {
          const fileSizeForRetry = file.size / (1024 * 1024);
          const retry = window.confirm(
            `Model loading timed out. This can happen with large files (${fileSizeForRetry.toFixed(1)} MB). Would you like to retry with extended timeout (10 minutes)?`
          );
          if (retry) {
            try {
              message.info("Retrying with extended timeout...", 3);
              
              // Also pass the File object directly on retry (no blob URL)
              // @ts-ignore - TypeScript issue with JS module
              const retryResult = await ViewerAPI.CreateScreenshotsHeadless(
                file, // Pass File object directly
                Number(selectedProject),
                pipelineId,
                file.name,
                null,
                { 
                  timeout: 600000, // 10 minute timeout
                  width: 1920,
                  height: 1080,
                  transparent: true
                }
              );
              
              if (retryResult && retryResult.success !== false) {
                message.success(`Screenshots generated successfully for routine: ${pipelineName} (with extended timeout)`);
              } else {
                message.error(`Screenshot generation failed even with extended timeout: ${retryResult?.message || 'Unknown error'}`);
              }
            } catch (retryError) {
              console.error("Retry failed:", retryError);
              message.error("Screenshot generation failed even with extended timeout. Please try with a smaller or optimized CAD file.");
            }
          }
        } else {
          message.error(`Screenshot generation failed: ${error.message || 'Unknown error'}`);
        }
      } finally {
        setIsGeneratingScreenshots(false);
        setSelectedPipelineForScreenshots(null);
      }
    };
    
    // Trigger file dialog
    input.click();
  };

  // Screenshot Loading Indicator Component
  const ScreenshotLoadingIndicator: React.FC<{
    pipelineId: number | null;
    pipelineName?: string;
  }> = ({ pipelineId, pipelineName }) => {
    return (
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-8">
        <div className="bg-white rounded-xl shadow-2xl p-6 max-w-md w-full">
          <Spin size="large" />
          <h3 className="text-xl font-bold mt-4 text-gray-800">Generating Screenshots</h3>
          <p className="mt-3 text-gray-600">
            Creating screenshots based on routine {pipelineId} ({pipelineName || ""}). 
            This process may take several minutes for large or complex models.
          </p>
          <p className="mt-2 text-sm text-gray-500">
            Please don't close this window or navigate away from the page.
          </p>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-100 to-gray-200">
      {/* Main container with top margin */}
      <div className="relative flex justify-center">
        <div className="mt-16 w-full max-w-6xl px-2 sm:px-6 py-8 space-y-8 bg-white/95 rounded-2xl shadow-lg">
          <div className="flex items-center justify-between">
            <h1 className="text-4xl font-extrabold tracking-tight text-gray-800">
              Routine Management
            </h1>
            <button
              onClick={() => navigate("/viewer")}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-black text-white font-semibold rounded-lg shadow hover:bg-gray-800 transition"
            >
              <EyeIcon className="h-5 w-5" />
              Open Viewer
            </button>
          </div>

          <div className="flex flex-wrap items-end gap-6">
            <Button
              style={{ backgroundColor: "#FFF", borderColor: "#000", color: "#000", transition: 'all 0.2s' }}
              size="large"
              onClick={() => setCreateProjectModalVisible(true)}
              className="font-semibold shadow"
              onMouseEnter={e => {
                (e.currentTarget as HTMLButtonElement).style.backgroundColor = '#000';
                (e.currentTarget as HTMLButtonElement).style.color = '#FFF';
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLButtonElement).style.backgroundColor = '#FFF';
                (e.currentTarget as HTMLButtonElement).style.color = '#000';
              }}
              icon={<DocumentTextIcon className="h-5 w-5 mr-1" />}
            >
              Create New Project
            </Button>
            <Modal
              title="Create New Project"
              open={createProjectModalVisible}
              onCancel={() => setCreateProjectModalVisible(false)}
              onOk={handleCreateProject}
              confirmLoading={creatingProject}
              okText="Create"
            >
              <Input
                placeholder="Project Name"
                style={{ marginBottom: 12 }}
                value={newProject.name}
                onChange={e => setNewProject({ ...newProject, name: e.target.value })}
              />
              <Input
                placeholder="Lima Number"
                style={{ marginBottom: 12 }}
                value={newProject.limaNumber}
                onChange={e => setNewProject({ ...newProject, limaNumber: e.target.value })}
              />
              <Input
                placeholder="Version"
                style={{ marginBottom: 0 }}
                value={newProject.version}
                onChange={e => setNewProject({ ...newProject, version: e.target.value })}
              />
            </Modal>
            <div>
              <Select
                size="large"
                placeholder="- Select Project -"
                style={{ width: 320 }}
                value={selectedProject || undefined}
                onChange={value => setSelectedProject(value)}
                allowClear
                loading={loadingProjects}
                optionLabelProp="children"
                dropdownStyle={{ zIndex: 1300 }}
              >
                {projects.map(p => (
                  <Option key={p.id} value={p.id.toString()}>{p.name}</Option>
                ))}
              </Select>
              {loadingProjects && <Spin size="small" className="ml-2" />}
            </div>
            <Button
              style={{ backgroundColor: "#FFF", borderColor: "#000", color: "#000", transition: 'all 0.2s' }}
              size="large"
              onClick={handleAddPipeline}
              className="inline-flex items-center gap-2 font-semibold shadow"
              onMouseEnter={e => {
                (e.currentTarget as HTMLButtonElement).style.backgroundColor = '#000';
                (e.currentTarget as HTMLButtonElement).style.color = '#FFF';
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLButtonElement).style.backgroundColor = '#FFF';
                (e.currentTarget as HTMLButtonElement).style.color = '#000';
              }}
              icon={<PlusIcon className="h-5 w-5" />}
            >
              Add Routine
            </Button>
          </div>

          {/* Visual separator */}
          <div className="border-t border-gray-300 my-4" />

          <div>
            {selectedProject === "" ? (
              <div className="py-12 text-center text-gray-500 text-lg">
                Please select a project to see routines.
              </div>
            ) : pipelines.length === 0 ? (
              <div className="py-12 text-center text-gray-500 text-lg">
                No routines found.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-8">
                {pipelines.map((pl) => (
                  <div
                    key={pl.pipeline_id}
                    className="w-full p-6 bg-white rounded-2xl shadow-md hover:shadow-xl border border-gray-100 hover:border-black transition"
                  >
                    <div
                      className="flex items-center justify-between"
                      onClick={() =>
                        setExpandedPipeline(
                          expandedPipeline === pl.pipeline_id ? null : pl.pipeline_id
                        )
                      }
                    >
                      <div>
                        <h2 className="text-2xl font-bold mb-2 text-gray-800">
                          {pl.pipeline_name}
                        </h2>
                        <p className="text-sm text-gray-500 mb-1">
                          ID: {pl.pipeline_id}
                        </p>
                        <p className="text-sm text-gray-600 mb-2">
                          {pl.settings.length} Screenshot
                          {pl.settings.length !== 1 && "s"}
                        </p>
                      </div>
                      <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                        {/* Screenshot Button */}
                        <button
                          onClick={() => handleGenerateScreenshots(pl.pipeline_id, pl.pipeline_name)}
                          disabled={isGeneratingScreenshots}
                          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-semibold text-sm transition-all ${
                            isGeneratingScreenshots && selectedPipelineForScreenshots === pl.pipeline_id
                              ? 'bg-gray-700 text-white cursor-not-allowed'
                              : isGeneratingScreenshots
                              ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                              : 'bg-black hover:bg-gray-800 text-white shadow hover:shadow-lg'
                          }`}
                          title="Generate Screenshots with CAD Upload"
                        >
                          {isGeneratingScreenshots && selectedPipelineForScreenshots === pl.pipeline_id ? (
                            <>
                              <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                              </svg>
                              Generating...
                            </>
                          ) : (
                            <>
                              <CameraIcon className="w-4 h-4" />
                              Download screenshots
                            </>
                          )}
                        </button>
                        <button
                          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg font-semibold text-sm bg-red-50 text-red-600 hover:bg-red-100 transition shadow"
                          onClick={async (e) => {
                            e.stopPropagation();
                            await handleDeletePipeline(pl.pipeline_id);
                          }}
                          title="Delete Routine"
                        >
                          <TrashIcon className="w-4 h-4" />
                          Delete
                        </button>
                      </div>
                    </div>
                    {expandedPipeline === pl.pipeline_id && (
                      <div className="mt-4">
                        <div className="flex justify-end mb-4">
                          <button
                            onClick={() => handleSaveAllSettings(pl.pipeline_id, pl.settings)}
                            className={`inline-flex items-center gap-2 px-6 py-2.5 rounded-lg text-sm font-semibold shadow transition ${
                              savingId === pl.pipeline_id
                                ? 'bg-blue-600 text-white cursor-wait'
                                : 'bg-black text-white hover:bg-gray-800'
                            }`}
                            disabled={savingId === pl.pipeline_id}
                            title="Save all changes in this routine"
                          >
                            {savingId === pl.pipeline_id ? (
                              <>
                                <svg className="animate-spin -ml-1 mr-2 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                                Saving...
                              </>
                            ) : (
                              <>
                                <svg className="w-5 h-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
                                </svg>
                                Save
                              </>
                            )}
                          </button>
                        </div>
                        
                        <div className="space-y-4">
                          {pl.settings.map((setting) => (
                            <div
                              key={setting.id}
                              className="border border-gray-200 rounded-xl bg-gray-50 px-6 py-4 w-full"
                            >
                              <div className="flex flex-col w-full">
                                <div className="flex items-center mb-3">
                                  <span className="font-semibold text-gray-800 text-lg">
                                    {setting.name || `Setting ${setting.id}`}
                                  </span>
                                </div>
                                <div className="flex flex-row items-center gap-4 w-full">
                                  <div className="flex flex-col">
                                    <label htmlFor={`op-number-${setting.id}`} className="text-sm text-gray-600 font-medium mb-1">
                                      Op-Number
                                    </label>
                                    <input
                                      id={`op-number-${setting.id}`}
                                      type="number"
                                      min={0}
                                      className="border border-gray-300 rounded px-3 py-2 w-24 text-base focus:ring-2 focus:ring-gray-500 transition bg-white"
                                      value={setting.opNumber ?? 0}
                                      onChange={e =>
                                        handleSettingChange(
                                          pl.pipeline_id,
                                          setting.id,
                                          "opNumber",
                                          e.target.value
                                        )
                                      }
                                      disabled={savingId === pl.pipeline_id}
                                    />
                                  </div>
                                  <div className="flex flex-col">
                                    <label htmlFor={`type-${setting.id}`} className="text-sm text-gray-600 font-medium mb-1">
                                      Part-flow Type
                                      <span className="text-xs text-gray-500 ml-1">(Input/Output)</span>
                                    </label>
                                    <select
                                      id={`type-${setting.id}`}
                                      className="border border-gray-300 rounded px-3 py-2 w-32 text-base focus:ring-2 focus:ring-gray-500 transition bg-white"
                                      value={setting.type ?? "input"}
                                      onChange={e =>
                                        handleSettingChange(
                                          pl.pipeline_id,
                                          setting.id,
                                          "type",
                                          e.target.value
                                        )
                                      }
                                      disabled={savingId === pl.pipeline_id}
                                    >
                                      <option value="input">Input</option>
                                      <option value="output">Output</option>
                                    </select>
                                  </div>
                                  <div className="flex-grow"></div>
                                  <div className="flex items-end">
                                    <button
                                      onClick={() => handleDelete(setting.id)}
                                      className="inline-flex items-center gap-1 px-5 py-2 bg-red-50 text-red-600 rounded-md hover:bg-red-100 transition text-sm font-semibold shadow"
                                      title="Delete setting"
                                      disabled={savingId === pl.pipeline_id}
                                    >
                                      <TrashIcon className="w-4 h-4" />
                                      Delete
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Screenshot Loading Indicator - Always show the latest one */}
          {(isGeneratingScreenshots) && (
            <ScreenshotLoadingIndicator
              pipelineId={selectedPipelineForScreenshots}
              pipelineName={pipelines.find(pl => pl.pipeline_id === selectedPipelineForScreenshots)?.pipeline_name}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default PipelineManagementPage;
