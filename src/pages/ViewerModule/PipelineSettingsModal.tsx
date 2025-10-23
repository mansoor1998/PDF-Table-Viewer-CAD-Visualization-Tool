// src/pages/ViewerModule/PipelineSettingsModal.tsx

import React, { useEffect, useState } from "react";
import {
  listViewerSettingsAPI,
  deleteSingleSetting,
  updateSettingAPI
} from "../../vendor/o3dv/source/engine/parameters/viewerApi.js";

interface Setting {
  id: number;
  name: string;
  opNumber?: string | number;
  type?: string;
}

interface PipelineSettingsModalProps {
  open: boolean;
  onClose: () => void;
  projectId: number | '';
  pipelineId: number | '';
}

const MODAL_HEIGHT = 540; // px

const PipelineSettingsModal: React.FC<PipelineSettingsModalProps> = ({
  open,
  onClose,
  projectId,
  pipelineId,
}) => {
  const [settings, setSettings] = useState<Setting[]>([]);
  const [pipelineName, setPipelineName] = useState<string>("");
  const [savingId, setSavingId] = useState<number | null>(null);

  useEffect(() => {
    if (!open || !projectId || !pipelineId) {
      setSettings([]);
      setPipelineName("");
      return;
    }
    loadSettings();
    // eslint-disable-next-line
  }, [open, projectId, pipelineId]);

  const loadSettings = async () => {
    const pipelines = await listViewerSettingsAPI(projectId);
    const pipeline = pipelines.find((p) => p.pipeline_id === pipelineId);
    setPipelineName(pipeline?.pipeline_name || "");
    setSettings(
      (pipeline?.settings || []).map((s: any) => ({
        id: s.id,
        name: s.name,
        opNumber: s.opNumber ?? 0,
        type: s.type ?? "input",
      }))
    );
  };

  // Delete setting
  const handleDelete = async (settingId: number) => {
    if (!projectId) return;
    if (!window.confirm("Are you sure you want to delete this setting?")) return;
    try {
      await deleteSingleSetting(projectId, settingId);
      await loadSettings();
    } catch (err: any) {
      alert("Error deleting setting: " + err.message);
    }
  };

  // Save all settings at once
  const handleSaveAll = async () => {
    if (!projectId) return;
    setSavingId(-1); // Set a special value to indicate all are being saved
    
    try {
      // Save all settings one by one
      for (const setting of settings) {
        await updateSettingAPI(projectId, setting.id, setting.opNumber, setting.type);
      }
      await loadSettings();
      alert("All settings saved successfully");
    } catch (err: any) {
      alert("Error saving settings: " + err.message);
    } finally {
      setSavingId(null);
    }
  };

  // Store changes in state
  const handleChange = (id: number, field: "opNumber" | "type", value: string) => {
    setSettings(prev =>
      prev.map(s =>
        s.id === id ? { ...s, [field]: field === "opNumber" ? value.replace(/\D/g, "") : value } : s
      )
    );
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div
        className="bg-white rounded-2xl shadow-2xl max-w-xl w-full p-0 relative flex flex-col"
        style={{ height: MODAL_HEIGHT, minHeight: MODAL_HEIGHT, maxHeight: MODAL_HEIGHT }}
      >
        <div className="flex items-center justify-between border-b px-7 py-5 bg-gray-100 rounded-t-2xl">
          <h2 className="text-xl font-semibold text-gray-800">
            Routines: <span className="font-normal text-gray-600">{pipelineName}</span>
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-700 text-2xl font-bold"
            aria-label="Close"
          >
            ×
          </button>
        </div>
        <div
          className="overflow-y-auto flex-1 px-7 py-4 bg-gray-50"
          style={{ minHeight: 0 }}
        >
          {settings.length === 0 ? (
            <div className="text-gray-500 text-sm text-center mt-10">No screenshots in routine.</div>
          ) : (
            <table className="w-full text-sm border-separate border-spacing-y-2">
              <thead>
                <tr className="text-gray-500 font-medium">
                  <th className="text-left px-2 py-1">Name</th>
                  <th className="text-left px-2 py-1">OP-Number</th>
                  <th className="text-left px-2 py-1">Type</th>
                  <th className="text-center px-2 py-1">Actions</th>
                </tr>
              </thead>
              <tbody>
                {settings.map((setting) => (
                  <tr
                    key={setting.id}
                    className="bg-gray-100 hover:bg-gray-200 rounded-lg transition"
                  >
                    <td className="px-2 py-2 rounded-l-lg font-medium text-gray-800 break-all align-middle">
                      {setting.name || `Setting ${setting.id}`}
                    </td>
                    <td className="px-2 py-2 align-middle">
                      <input
                        type="number"
                        min={0}
                        className="border border-gray-300 rounded px-2 py-1 w-24 text-sm focus:ring-2 focus:ring-gray-500 transition bg-white"
                        value={setting.opNumber ?? 0}
                        onChange={e =>
                          handleChange(setting.id, "opNumber", e.target.value)
                        }
                        disabled={savingId === setting.id}
                      />
                    </td>
                    <td className="px-2 py-2 align-middle">
                      <select
                        className="border border-gray-300 rounded px-2 py-1 w-28 text-sm focus:ring-2 focus:ring-gray-500 transition bg-white"
                        value={setting.type ?? "input"}
                        onChange={e =>
                          handleChange(setting.id, "type", e.target.value)
                        }
                        disabled={savingId === setting.id}
                      >
                        <option value="input">Input</option>
                        <option value="output">Output</option>
                      </select>
                    </td>
                    <td className="px-2 py-2 rounded-r-lg align-middle">
                      <div className="flex flex-row gap-2 justify-center items-center">
                        <button
                          onClick={() => handleDelete(setting.id)}
                          className="px-3.5 py-1 bg-gray-100 text-gray-700 rounded hover:bg-gray-200 transition-all text-xs font-medium border border-gray-200 shadow-sm flex items-center"
                          disabled={savingId !== null}
                          title="Delete this setting"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="flex justify-between border-t px-7 py-4 bg-gray-100 rounded-b-2xl">
          <button
            onClick={handleSaveAll}
            className="px-5 py-2 bg-black text-white rounded-lg font-semibold hover:bg-gray-800 shadow-sm transition-all duration-200 flex items-center"
            disabled={savingId !== null || settings.length === 0}
          >
            {savingId !== null ? (
              <>
                <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                Saving...
              </>
            ) : (
              <>
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 mr-1.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
                </svg>
                Save 
              </>
            )}
          </button>
          <button
            onClick={onClose}
            className="px-5 py-2 bg-white text-gray-800 rounded-lg font-medium hover:bg-gray-100 border border-gray-200 transition-all duration-200"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default PipelineSettingsModal;
