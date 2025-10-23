import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { Row, Col, Typography, Button, Space, Select, Form, Avatar, Upload, message, Spin } from 'antd';
import type { UploadFile, UploadProps } from 'antd/es/upload/interface';
import type { RcFile } from 'antd/es/upload'; 
import { UploadOutlined } from '@ant-design/icons';
import { useFileStore } from '../../../../store/file.store';
// @ts-ignore: Allow JS import without declaration
import { listViewerSettingsAPI, CreateScreenshotsHeadless } from '../../../../vendor/o3dv/source/engine/parameters/viewerApi.js';

const { Title, Text, Paragraph } = Typography;
const { Option } = Select;

const UploadModelPage: React.FC = () => {
  const navigate = useNavigate();
  const fetchAllProjects = useFileStore((state) => state.fetchAllProjects);
  const [form] = Form.useForm();
  const [modelFileList, setModelFileList] = useState<UploadFile[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [pipelines, setPipelines] = useState<any[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number | undefined>(undefined);
  const [selectedProject, setSelectedProject] = useState<any | null>(null);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [loadingPipelines, setLoadingPipelines] = useState(false);
  const [models, setModels] = useState<any[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [generatingScreenshots, setGeneratingScreenshots] = useState(false);

  useEffect(() => {
    const fetchProjects = async () => {
      setLoadingProjects(true);
      try {
        const projectsData = await fetchAllProjects();
        setProjects(Array.isArray(projectsData) ? projectsData : []);
      } catch (err) {
        setProjects([]);
        message.error('Failed to fetch projects');
      } finally {
        setLoadingProjects(false);
      }
    };
    fetchProjects();
  }, [fetchAllProjects]);

  // Fetch pipelines when project changes
  useEffect(() => {
    if (selectedProjectId) {
      setLoadingPipelines(true);
      listViewerSettingsAPI(selectedProjectId)
        .then((data: any[]) => {
          if (Array.isArray(data)) {
            setPipelines(data.filter(p => p.pipeline_id && p.pipeline_name));
          } else {
            setPipelines([]);
          }
        })
        .catch(() => {
          setPipelines([]);
          message.error('Failed to fetch Routine');
        })
        .finally(() => setLoadingPipelines(false));
    } else {
      setPipelines([]);
    }
  }, [selectedProjectId]);

  // Fetch models when project changes (separate from pipelines)

  {/*
    ----- NO MODELS FETCH IMPLEMENTED ----
     useEffect(() => {
    if (selectedProjectId) {
      setLoadingModels(true);
      fetch(`/api/viewer/${selectedProjectId}/cadfiles`)
        .then(res => res.json())
        .then((data) => {
          if (Array.isArray(data)) {
            setModels(data);
          } else {
            setModels([]);
          }
        })
        .catch(() => {
          setModels([]);
          message.error('Failed to fetch models');
        })
        .finally(() => setLoadingModels(false));
    } else {
      setModels([]);
    }
  }, [selectedProjectId]);
  ______________________________
*/}
  const handleModelFileChange: UploadProps['onChange'] = (info) => {
    let newFileList = [...info.fileList];
    newFileList = newFileList.slice(-1);
    setModelFileList(newFileList);

    if (info.file.status === 'done') {
      message.success(`${info.file.name} file uploaded successfully`);
    } else if (info.file.status === 'error') {
      message.error(`${info.file.name} file upload failed.`);
    }
  };

  const beforeUploadHandler = (file: RcFile) => {
    setModelFileList([file]);
    return false;
  };

  // Generate screenshots and then handle navigation with selected project, pipeline, and model
  const handleSubmit = async (values: any) => {
    const { selectedExistingProject, selectedExistingPipeline, selectedExistingModel } = values;
    
    // Fix: Ensure we correctly access the File object from modelFileList
    let uploadedModelFile = null;
    if (modelFileList.length > 0) {
      // Try to get the File object in different ways (browser differences)
      uploadedModelFile = modelFileList[0].originFileObj || 
                         (modelFileList[0] as any).file || 
                         modelFileList[0];
    }

    // Requirements to generate screenshots (uploaded or selected)
    if (!uploadedModelFile && !selectedExistingModel) {
      message.error('Please upload a new model or select an existing one.');
      return;
    }

    if (!selectedExistingProject) {
      message.error('Please select a project.');
      return;
    }

    if (!selectedExistingPipeline) {
      message.error('Please select a pipeline.');
      return;
    }

    // Generate screenshots first
    setGeneratingScreenshots(true);
    try {
      message.info(`Starting headless screenshot generation for pipeline...`, 3);
      
      // Estimate processing time based on file size
      if (uploadedModelFile) {
        const fileSizeMB = uploadedModelFile.size / (1024 * 1024);
        let estimatedTime = "1-2 minutes";
        if (fileSizeMB > 50) estimatedTime = "3-5 minutes";
        if (fileSizeMB > 100) estimatedTime = "5-10 minutes";
        if (fileSizeMB > 200) estimatedTime = "10+ minutes";
        
        message.info(`CAD file: ${uploadedModelFile.name} (${fileSizeMB.toFixed(1)} MB). Estimated time: ${estimatedTime}`, 5);
        
        console.log("Debug - Using file:", uploadedModelFile);
        console.log("Debug - File type:", Object.prototype.toString.call(uploadedModelFile));
        console.log("Debug - Is File instance:", uploadedModelFile instanceof File);
      }
      
      // Generate screenshots using direct File object (similar to PipelineManagementPage)
      let result;
      try {
        result = await CreateScreenshotsHeadless(
          uploadedModelFile, // Pass File object directly
          Number(selectedExistingProject),
          selectedExistingPipeline,
          uploadedModelFile?.name || 'model',
          null, // settingsList = null (will load from API)
          { 
            timeout: 300000, // 5 minute timeout
            width: 1920,
            height: 1080,
            transparent: true
          }
        );
        
        console.log("Debug - Screenshot result:", result);
      } catch (screenshotError) {
        console.error("Inner screenshot error:", screenshotError);
        throw screenshotError; // Re-throw to be caught by outer catch
      }
      
      // Ensure we have a valid result before proceeding
      if (result && typeof result === 'object') {
        if (result.success === false) {
          throw new Error(result.message || "Screenshot generation failed");
        }
        
        message.success(`Screenshots generated successfully`);
        // Now navigate to the next page
        console.log("Debug - Navigating to next page with result:", result);
        
        // Navigate to the next page with the screenshot results
        navigate('/ppt/create/preview-screenshot', { 
          state: { 
            projectId: selectedExistingProject, 
            pipelineId: selectedExistingPipeline,
            screenshotResults: result
          } 
        });
      } else {
        // Handle case where result is undefined or not an object
        console.warn("Screenshot result is invalid:", result);
        throw new Error("Invalid screenshot result returned");
      }
    } catch (error: any) {
      console.error("Screenshot generation failed:", error);
      
      if (error.message?.includes("timeout") || error.message?.includes("Timeout")) {
        const fileSizeForRetry = uploadedModelFile?.size ? uploadedModelFile.size / (1024 * 1024) : 0;
        const retry = window.confirm(
          `Model loading timed out. This can happen with large files (${fileSizeForRetry.toFixed(1)} MB). Would you like to retry with extended timeout (10 minutes)?`
        );
        
        if (retry) {
          try {
            message.info("Retrying with extended timeout...", 3);
            
            const retryResult = await CreateScreenshotsHeadless(
              uploadedModelFile,
              Number(selectedExistingProject),
              selectedExistingPipeline,
              uploadedModelFile?.name || 'model',
              null,
              { 
                timeout: 600000, // 10 minute timeout
                width: 1920,
                height: 1080,
                transparent: true
              }
            );
            
            // Same check for retry result
            if (retryResult && typeof retryResult === 'object') {
              if (retryResult.success === false) {
                throw new Error(retryResult.message || "Retry screenshot generation failed");
              }
              
              message.success(`Screenshots generated successfully with extended timeout`);
              navigate('/ppt/create/preview-screenshot', { 
                state: { 
                  projectId: selectedExistingProject, 
                  pipelineId: selectedExistingPipeline,
                  screenshotResults: retryResult
                } 
              });
            } else {
              throw new Error("Invalid retry screenshot result returned");
            }
          } catch (retryError: any) {
            console.error("Retry failed:", retryError);
            message.error(`Screenshot generation failed with extended timeout: ${retryError.message || 'Unknown error'}`);
          }
        } else {
          // User declined retry - offer to continue anyway
          const continueAnyway = window.confirm("Would you like to continue to the next step anyway? (Screenshots won't be available)");
          if (continueAnyway) {
            navigate('/ppt/create/preview-screenshot', { 
              state: { 
                projectId: selectedExistingProject, 
                pipelineId: selectedExistingPipeline
              }
            });
          } else {
            // Auch wenn der Benutzer abbricht, trotzdem zur nächsten Seite navigieren
            setTimeout(() => {
              navigate('/ppt/create/preview-screenshot', { 
                state: { 
                  projectId: selectedExistingProject, 
                  pipelineId: selectedExistingPipeline
                }
              });
            }, 500); // Kurze Verzögerung, um die Fehlermeldung sichtbar zu machen
          }
        }
      } else {
        message.error(`Screenshot generation failed: ${error.message || 'Unknown error'}`);
        
        // Offer to continue anyway on error
        const continueAnyway = window.confirm("Would you like to continue to the next step anyway? (Screenshots won't be available)");
        if (continueAnyway) {
          navigate('/ppt/create/preview-screenshot', { 
            state: { 
              projectId: selectedExistingProject, 
              pipelineId: selectedExistingPipeline
            }
          });
        } else {
          // Auch wenn der Benutzer abbricht, trotzdem zur nächsten Seite navigieren
          setTimeout(() => {
            navigate('/ppt/create/preview-screenshot', { 
              state: { 
                projectId: selectedExistingProject, 
                pipelineId: selectedExistingPipeline
              }
            });
          }, 500); // Kurze Verzögerung, um die Fehlermeldung sichtbar zu machen
        }
      }
    } finally {
      setGeneratingScreenshots(false);
    }
  };

  const commonFileAccepts = [
    '.step',
    '.stp',
    '.dwg',
    '.dxf',
    '.obj',
    '.fbx',
    '.glb',
    '.gltf',
    '.sldprt',
    '.sldasm',
    '.iges',
    '.igs',
    '.stl',
    'application/STEP',
    'application/sla',
    'model/gltf-binary',
  ].join(',');

  // Screenshot Loading Indicator Component
  const ScreenshotLoadingIndicator: React.FC = () => {
    return (
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-8">
        <div className="bg-white rounded-xl shadow-2xl p-6 max-w-md w-full">
          <Spin size="large" />
          <h3 className="text-xl font-bold mt-4 text-gray-800">Generating Screenshots</h3>
          <p className="mt-3 text-gray-600">
            Creating screenshots for the selected model and pipeline. 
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
    <div style={{ padding: '32px', backgroundColor: '#ffffff', minHeight: '100vh' }}>
      {/* Header with title and generate screenshots button */}
      <Row justify="space-between" align="middle" style={{ marginBottom: 56 }}>
        <Col>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <Title level={3} style={{ margin: 0 }}>Upload 3D Model</Title>
          </div>
        </Col>
        <Col>
          <Button
            type="primary"
            size="large"
            style={{ background: '#222', borderColor: '#222' }}
            onClick={() => form.submit()}
            loading={generatingScreenshots}
          >
            {generatingScreenshots ? 'Generating Screenshots...' : 'Generate Screenshots'}
          </Button>
        </Col>
      </Row>
      <Form
        form={form}
        layout="vertical"
        onFinish={handleSubmit}
        initialValues={{
          selectedExistingModel: undefined,
        }}
      >
        <Row gutter={48}>
          <Col xs={24} lg={12}>
            <Space direction="vertical" size={24} style={{ width: '100%' }}>
              <Space align="center" size="middle">
                <Avatar
                  size={32}
                  style={{
                    backgroundColor: 'rgb(51, 51, 51)',
                    color: 'white',
                    fontWeight: 'bold',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  1
                </Avatar>
                <Title level={4} style={{ margin: 0 }}>
                  Select Project and Routine
                </Title>
              </Space>
              <Paragraph type="secondary" style={{ marginBottom: '16px' }}>
                Select the project and associated Routine you want to work with.
              </Paragraph>
              <Form.Item
                name="selectedExistingProject"
                label={<Text strong>Select from existing Projects</Text>}
                style={{ marginBottom: 0 }}
              >
                <Select
                  size="large"
                  placeholder="Project Name"
                  style={{ width: '100%' }}
                  allowClear
                  loading={loadingProjects}
                  onChange={(value) => {
                    setSelectedProjectId(value);
                    const selected = projects.find((p) => p.id === value);
                    setSelectedProject(selected || null);
                    form.setFieldsValue({ selectedExistingPipeline: undefined });
                  }}
                >
                  {Array.isArray(projects) && projects.map((project) => (
                    <Option key={project.id} value={project.id}>
                      {project.name}
                    </Option>
                  ))}
                </Select>
              </Form.Item>
              {selectedProject && (
                <div style={{ margin: '8px 0', fontWeight: 500, color: '#222' }}>
                  Selected Project: <span style={{ color: '#1677ff' }}>{selectedProject.name}</span>
                </div>
              )}
              <Form.Item
                name="selectedExistingPipeline"
                label={<Text strong>Select from existing Routine</Text>}
                style={{ marginBottom: 0 }}
              >
                <Select
                  size="large"
                  placeholder="Routine Name"
                  style={{ width: '100%' }}
                  allowClear
                  loading={loadingPipelines}
                  disabled={!selectedProjectId}
                >
                  {Array.isArray(pipelines) && pipelines.map((pipeline) => (
                    <Option key={pipeline.pipeline_id} value={pipeline.pipeline_id}>
                      {pipeline.pipeline_name}
                    </Option>
                  ))}
                </Select>
              </Form.Item>
            </Space>
          </Col>
          <Col xs={24} lg={12}>
            <Space direction="vertical" size={24} style={{ width: '100%' }}>
              <Space align="center" size="middle">
                <Avatar
                  size={32}
                  style={{
                    backgroundColor: 'rgb(51, 51, 51)',
                    color: 'white',
                    fontWeight: 'bold',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  2
                </Avatar>
                <Title level={4} style={{ margin: 0 }}>
                  Upload 3D model
                </Title>
              </Space>
              <Paragraph type="secondary" style={{ marginBottom: '16px' }}>
                Supported formats include .step, .stp, and .obj 
              </Paragraph>
              <Upload
                name="modelFile"
                accept={commonFileAccepts}
                beforeUpload={beforeUploadHandler}
                onChange={handleModelFileChange}
                fileList={modelFileList}
                maxCount={1}
                showUploadList={{
                  showRemoveIcon: true,
                  showPreviewIcon: false,
                }}
              >
                <Button
                  style={{ backgroundColor: '#000000', borderColor: '#000000', color: 'white' }}
                  icon={<UploadOutlined />}
                  size="large"
                  block
                >
                  Upload new model
                </Button>
              </Upload>
{/* Please uncomment below code for future implementation for fetching existing cad files.
Please note: Backend API for fetching existing models is not implemented yet.
*/}
{/*
              <Text
                strong
                style={{
                  display: 'block',
                  textAlign: 'center',
                  margin: '16px 0',
                }}
              >
                OR
              </Text>
               <Form.Item
                name="selectedExistingModel"
                label={<Text strong>Select from an existing uploaded model</Text>}
                style={{ marginBottom: 0 }}
              >
                <Select
                  size="large"
                  placeholder="Model Name"
                  style={{ width: '100%' }}
                  allowClear
                  loading={loadingModels}
                  disabled={!selectedProjectId}
                >
                  {Array.isArray(models) && models.length > 0 ? (
                    models.map((model) => (
                      <Option key={model.id} value={model.id}>
                        {model.name}
                      </Option>
                    ))
                  ) : (
                    <Option value={undefined} disabled>
                      {selectedProjectId ? 'No models found for this project' : 'Select a project first'}
                    </Option>
                  )}
                </Select>
              </Form.Item>
 */}            
            </Space>
          </Col>
        </Row>
      </Form>
      {generatingScreenshots && <ScreenshotLoadingIndicator />}
    </div>
  );
};

export default UploadModelPage;