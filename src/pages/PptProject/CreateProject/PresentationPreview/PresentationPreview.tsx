import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Row, Col, Typography, Button, Spin, message, Modal } from 'antd';
import { DownloadOutlined, LeftOutlined, RightOutlined } from '@ant-design/icons';

const { Title, Text } = Typography;

// This component combines presentation generation, preview, and download.
const PresentationPreviewPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { projectId, pipelineId } = location.state || {};

  const [loading, setLoading] = useState(true);
  const [loadingMessage, setLoadingMessage] = useState('Generating Presentation...');
  const [error, setError] = useState<string | null>(null);
  const [previewImages, setPreviewImages] = useState<string[]>([]);
  const [pptxFileBlob, setPptxFileBlob] = useState<Blob | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    // Ensure we have the necessary data to proceed.
    if (!projectId || !pipelineId) {
      message.error('Project ID and Pipeline ID are required to generate a presentation.');
      navigate('/ppt/create/upload'); // Redirect back if state is missing
      return;
    }

    const generateAndPreview = async () => {
      setLoading(true);
      setError(null);
      
      try {
        // --- Step 1: Generate the PPTX file on the server ---
        setLoadingMessage('Step 1/2: Generating presentation file...');
        const pptResponse = await fetch('/api/export/ppt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ project_id: projectId, pipeline_id: pipelineId }),
        });

        if (!pptResponse.ok) {
          const errorText = await pptResponse.text();
          throw new Error(`Failed to generate PowerPoint file: ${errorText}`);
        }
        
        const generatedBlob = await pptResponse.blob();
        setPptxFileBlob(generatedBlob);

        // --- Step 2: Upload the generated PPTX blob to get preview images ---
        setLoadingMessage('Step 2/2: Creating slide previews...');
        const formData = new FormData();
        formData.append('file', generatedBlob, 'preview.pptx');

        const previewResponse = await fetch('/api/export/ppt/preview-images', {
          method: 'POST',
          body: formData,
        });

        if (!previewResponse.ok) {
          const errorText = await previewResponse.text();
          throw new Error(`Failed to generate preview images: ${errorText}`);
        }

        const previewData = await previewResponse.json();
        
        // Use the image_data_urls directly from the backend response
        if (previewData.image_data_urls && Array.isArray(previewData.image_data_urls)) {
          setPreviewImages(previewData.image_data_urls);
        } else {
          throw new Error("Preview data from server was in an unexpected format.");
        }

      } catch (err: any) {
        setError(err.message || 'An unknown error occurred.');
        message.error(err.message || 'An unknown error occurred.');
      } finally {
        setLoading(false);
      }
    };

    generateAndPreview();
  }, [projectId, pipelineId, navigate]);

  const handleDownload = () => {
    if (pptxFileBlob) {
      const url = URL.createObjectURL(pptxFileBlob);
      const link = document.createElement('a');
      link.href = url;
      const projectName = location.state?.projectName || `Project_${projectId}`;
      link.setAttribute('download', `${projectName}_Presentation.pptx`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } else {
      message.error('No presentation file available to download.');
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh', backgroundColor: '#fff' }}>
        <Spin size="large" />
        <Title level={4} style={{ marginTop: 24, color: '#555' }}>{loadingMessage}</Title>
        <Text type="secondary">This may take a moment.</Text>
      </div>
    );
  }

  if (error) {
    return (
      <Modal
        title="Generation Failed"
        open={true}
        onCancel={() => navigate('/ppt/create/upload')}
        footer={[ <Button key="back" onClick={() => navigate('/ppt/create/upload')}> Go Back </Button> ]}
      >
        <p>Could not generate the presentation preview.</p>
        <p><strong>Reason:</strong></p>
        <pre style={{ whiteSpace: 'pre-wrap', background: '#f5f5f5', padding: '10px', borderRadius: '4px' }}>{error}</pre>
      </Modal>
    );
  }

  return (
    <div style={{ padding: '32px', backgroundColor: '#fff', minHeight: '100vh' }}>
      <Row justify="space-between" align="middle" style={{ marginBottom: 24 }}>
        <Col>
          <Title level={3} style={{ margin: 0 }}>Presentation Preview</Title>
        </Col>
        <Col>
          <Button
            type="primary"
            size="large"
            icon={<DownloadOutlined />}
            style={{ background: '#222', borderColor: '#222' }}
            onClick={handleDownload}
            disabled={!pptxFileBlob}
          >
            Download Presentation
          </Button>
        </Col>
      </Row>

      {/* --- Main Slide Previewer with updated styles --- */}
      <div style={{
        background: '#f0f2f5',
        borderRadius: 12,
        // Set a responsive height and a firm width to prevent overflow
        height: '65vh',
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: '0 2px 8px #f0f1f2',
        marginBottom: 32,
        position: 'relative',
        padding: '20px',
        overflow: 'hidden', // Hide any minor overflow
      }}>
        <Button shape="circle" size="large" icon={<LeftOutlined />} style={{ position: 'absolute', left: 24, zIndex: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }} disabled={selectedIndex === 0} onClick={() => setSelectedIndex((idx) => Math.max(0, idx - 1))} />
        {previewImages.length > 0 ? (
          <img 
            src={previewImages[selectedIndex]} 
            alt={`Slide ${selectedIndex + 1}`} 
            style={{ 
              // These styles ensure the image scales down to fit inside the container
              maxWidth: '100%', 
              maxHeight: '100%', 
              objectFit: 'contain', 
              borderRadius: 8 
            }} 
          />
        ) : (
          <Text>No preview available.</Text>
        )}
        <Button shape="circle" size="large" icon={<RightOutlined />} style={{ position: 'absolute', right: 24, zIndex: 1, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }} disabled={selectedIndex >= previewImages.length - 1} onClick={() => setSelectedIndex((idx) => Math.min(previewImages.length - 1, idx + 1))} />
      </div>

      {/* Thumbnails */}
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 16, overflowX: 'auto', padding: '8px 0' }}>
        {previewImages.map((src, idx) => (
          <div key={idx} onClick={() => setSelectedIndex(idx)} style={{ border: idx === selectedIndex ? '3px solid #1890ff' : '3px solid transparent', borderRadius: 8, cursor: 'pointer', padding: 2, background: '#fff', transition: 'border 0.2s', boxShadow: '0 1px 4px rgba(0,0,0,0.1)' }}>
            <img src={src} alt={`Thumbnail ${idx + 1}`} style={{ width: 140, height: 100, objectFit: 'contain', borderRadius: 6 }} />
          </div>
        ))}
      </div>
    </div>
  );
};

export default PresentationPreviewPage;
