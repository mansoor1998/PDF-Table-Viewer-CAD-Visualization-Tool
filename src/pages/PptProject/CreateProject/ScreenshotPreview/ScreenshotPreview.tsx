import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Row, Col, Typography, Button, Select, message, Spin } from 'antd';
// @ts-ignore
import { getScreenshotsBySetting, getScreenshotImage } from '../../../../vendor/o3dv/source/engine/parameters/screenshotApi.js';
// @ts-ignore
import { listViewerSettingsAPI, getProjectsAPI } from '../../../../vendor/o3dv/source/engine/parameters/viewerApi.js';
const { Title } = Typography;
const { Option } = Select;

const ScreenshotPreviewPage: React.FC = () => {
  const location = useLocation();
  const initialProjectId = location.state?.projectId || '';
  const initialPipelineId = location.state?.pipelineId || '';
  const [projectId, setProjectId] = useState<number | ''>(initialProjectId);
  const [pipelineId, setPipelineId] = useState<number | ''>(initialPipelineId);
  const [settings, setSettings] = useState<any[]>([]);
  const [settingId, setSettingId] = useState<number | ''>('');
  const [screenshots, setScreenshots] = useState<any[]>([]);
  const [images, setImages] = useState<string[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [projects, setProjects] = useState<any[]>([]); // New state for projects
  const [pipelines, setPipelines] = useState<any[]>([]); // New state for pipelines from selected project
  const navigate = useNavigate();

  // Load projects on component mount
  useEffect(() => {
    const loadProjects = async () => {
      try {
        const fetchedProjects = await getProjectsAPI();
        setProjects(fetchedProjects);
        // If initialProjectId is set, try to find and set it
        if (initialProjectId) {
          const projectExists = fetchedProjects.some((p: any) => p.id == initialProjectId);
          if (projectExists) {
            setProjectId(initialProjectId);
          } else {
            setProjectId(''); // Clear if not found
          }
        }
      } catch (err) {
        message.error('Fehler beim Laden der Projekte');
      }
    };
    loadProjects();
  }, []);

  // Load pipelines when projectId changes
  useEffect(() => {
    const loadPipelines = async () => {
      setPipelines([]);
      setSettings([]);
      setSettingId('');
      setScreenshots([]);
      setImages([]);
      if (!projectId) return;
      try {
        // @ts-ignore - Ignoring TS error as the API requires projectId
        const fetchedPipelines = await listViewerSettingsAPI(projectId);
        setPipelines(fetchedPipelines);
        // If initialPipelineId is set and pipeline exists for this project, set it
        if (initialPipelineId) {
          const pipelineExists = fetchedPipelines.some((p: any) => p.pipeline_id == initialPipelineId);
          if (pipelineExists) {
            setPipelineId(initialPipelineId);
          } else {
            setPipelineId(''); // Clear if not found for this project
          }
        } else {
          setPipelineId(''); // Reset if no initial pipeline ID
        }
      } catch (err) {
        message.error('Fehler beim Laden der Pipelines');
      }
    };
    loadPipelines();
  }, [projectId]);

  // Load settings when pipelineId changes
  useEffect(() => {
    setSettings([]);
    setSettingId('');
    setScreenshots([]);
    setImages([]);
    if (!projectId || !pipelineId) return;

    const pipeline = pipelines.find((p: any) => p.pipeline_id == pipelineId);
    setSettings(pipeline ? pipeline.settings : []);
  }, [pipelineId, pipelines]); // Depend on pipelines state

  // Auto-load settings and screenshots if projectId/pipelineId are provided from navigation
  // This useEffect will be less critical now as project/pipeline loading will handle initial state
  useEffect(() => {
    if (initialProjectId && initialPipelineId) {
      setProjectId(initialProjectId);
      setPipelineId(initialPipelineId);
    }
  }, [initialProjectId, initialPipelineId]);


  // Load screenshots when settingId changes
  useEffect(() => {
    const loadScreenshots = async () => {
      setScreenshots([]);
      setImages([]);
      setSelectedIndex(0);
      if (!settingId) return;
      setLoading(true);
      try {
        const shots = await getScreenshotsBySetting(settingId);
        setScreenshots(shots);
        // Fetch images as data URLs
        const imgs = await Promise.all(
          shots.map(async (shot: any) => {
            try {
              const blob = await getScreenshotImage(shot.id);
              return URL.createObjectURL(blob);
            } catch {
              return '';
            }
          })
        );
        setImages(imgs);
      } catch (err) {
        message.error('Fehler beim Laden der Screenshots');
      } finally {
        setLoading(false);
      }
    };
    loadScreenshots();
  }, [settingId]);


  // When settings are loaded, auto-select the first setting and load screenshots
  useEffect(() => {
    if (settings.length > 0 && !settingId) {
      setSettingId(settings[0].id);
    }
  }, [settings]);

  return (
    <div style={{ padding: '32px', backgroundColor: '#fff', minHeight: '100vh' }}>
      {/* Header with title, breadcrumb, and export button */}
      <Row justify="space-between" align="middle" style={{ marginBottom: 24 }}>
        <Col>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <Title level={3} style={{ margin: 0 }}>Preview Screenshots</Title>
          </div>
        </Col>
        <Col>
          <Button
            onClick={() => {
              if (!projectId || !pipelineId) {
                message.error('Please select a project and pipeline first.');
                return;
              }
              navigate('/ppt/create/presentation', { state: { projectId, pipelineId } });
            }}
            type="primary"
            size="large"
            style={{ background: '#222', borderColor: '#222' }}
          >
            Generate Presentation
          </Button>
        </Col>
      </Row>

      {/* Project/Pipeline/Setting selection - Now with names in dropdowns */}
      <div style={{ display: 'flex', gap: 16, marginBottom: 24 }}>
        <Select
          placeholder="Select Project"
          value={projectId !== '' ? projectId : undefined}
          onChange={val => {
            setProjectId(val);
            setPipelineId(''); // Reset pipeline when project changes
            setSettingId(''); // Reset setting when project changes
          }}
          style={{ width: 180 }}
        >
          {projects.map(p => (
            <Option key={p.id} value={p.id}>{p.name || `Project ${p.id}`}</Option>
          ))}
        </Select>
        <Select
          placeholder="Select Pipeline"
          value={pipelineId !== '' ? pipelineId : undefined}
          onChange={val => {
            setPipelineId(val);
            setSettingId(''); // Reset setting when pipeline changes
          }}
          style={{ width: 180 }}
          disabled={!pipelines.length}
        >
          {pipelines.map(p => (
            <Option key={p.pipeline_id} value={p.pipeline_id}>{p.pipeline_name || `Pipeline ${p.pipeline_id}`}</Option>
          ))}
        </Select>
        <Select
          placeholder="Select Setting"
          value={settingId !== '' ? settingId : undefined}
          onChange={val => setSettingId(val)}
          style={{ width: 180 }}
          disabled={!settings.length}
        >
          {settings.map(s => (
            <Option key={s.id} value={s.id}>{s.name || `Setting ${s.id}`}</Option>
          ))}
        </Select>
      </div>

      {/* Main screenshot preview with navigation arrows */}
      <div style={{
        background: '#fff',
        borderRadius: 12,
        minHeight: 400,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: '0 2px 8px #f0f1f2',
        marginBottom: 32,
        position: 'relative',
      }}>
        {/* Left Arrow */}
        <Button
          shape="circle"
          size="large"
          style={{ position: 'absolute', left: 16, zIndex: 1 }}
          disabled={selectedIndex === 0 || loading || !images.length}
          onClick={() => setSelectedIndex((idx) => Math.max(0, idx - 1))}
        >
          {'<'}
        </Button>
        {loading ? (
          <Spin size="large" />
        ) : images[selectedIndex] ? (
          <img
            src={images[selectedIndex]}
            alt={`Screenshot ${selectedIndex + 1}`}
            style={{ maxHeight: 350, maxWidth: '100%', objectFit: 'contain' }}
          />
        ) : (
          <div style={{ color: '#888' }}>No screenshot</div>
        )}
        {/* Right Arrow */}
        <Button
          shape="circle"
          size="large"
          style={{ position: 'absolute', right: 16, zIndex: 1 }}
          disabled={selectedIndex === images.length - 1 || loading || !images.length}
          onClick={() => setSelectedIndex((idx) => Math.min(images.length - 1, idx + 1))}
        >
          {'>'}
        </Button>
      </div>

      {/* Thumbnails */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, overflowX: 'auto', padding: '8px 0' }}>
        <div style={{ fontWeight: 500, minWidth: 80 }}>All Images</div>
        {images.map((src, idx) => (
          <div
            key={screenshots[idx]?.id || idx}
            onClick={() => setSelectedIndex(idx)}
            style={{
              border: idx === selectedIndex ? '2px solid #1890ff' : '2px solid transparent',
              borderRadius: 8,
              cursor: 'pointer',
              padding: 2,
              background: '#fafbfc',
              transition: 'border 0.2s',
            }}
          >
            <img
              src={src}
              alt={`Thumbnail ${idx + 1}`}
              style={{ width: 70, height: 50, objectFit: 'contain', borderRadius: 6 }}
            />
          </div>
        ))}
      </div>
    </div>
  );
};

export default ScreenshotPreviewPage;