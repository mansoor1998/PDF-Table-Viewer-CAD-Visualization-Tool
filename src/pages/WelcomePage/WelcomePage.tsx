import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Layout, Typography, Button,Row,Col,Card,Space,Input,Table,Select,Dropdown, message } from 'antd';
import type { MenuProps, TableProps } from 'antd';
import {PlusOutlined,SearchOutlined,FileExcelOutlined,FilePptOutlined,FolderOpenOutlined,ArrowUpOutlined,ArrowDownOutlined,MoreOutlined} from '@ant-design/icons';
import { useFileListStore } from '../../store/file-list.store';

const { Content } = Layout;
const { Title, Text, Paragraph } = Typography;
const { Option } = Select;

// --- Mock Data and Interfaces ---

interface FileData {
  key: string;
  projectName: string;
  fileName: string;
  lastModified: string;
  tags: string[];
  projectId: number;
  fileId?: number;
}

export const WelcomePage: React.FC = () => {
  const navigate = useNavigate();
  const [searchValue, setSearchValue] = useState('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [sortKey, setSortKey] = useState<'projectName' | 'lastModified'>('lastModified');

  // Fetch real project files only once on mount
  const { projects, loading, fetchFiles, deleteProject } = useFileListStore();
  useEffect(() => { fetchFiles(); }, []);

  // Show all projects, even those without files
  const allFiles: FileData[] = projects.flatMap(project => {
    // Use project.created_at for all cases
    const projectDate = project.created_at ? new Date(project.created_at).toLocaleString() : '';
    if (!project.files || project.files.length === 0) {
      return [{
        key: `project_${project.id}`,
        projectName: project.name || 'Untitled Project',
        fileName: 'No files uploaded',
        lastModified: projectDate,
        tags: [project.name],
        projectId: project.id,
      }];
    }
    return project.files.map(file => ({
      key: `${project.id}_${file.id}`,
      projectName: project.name || 'Untitled Project',
      fileName: file.name || file.file_name || 'Untitled',
      lastModified: projectDate, // Use project.created_at for consistency
      tags: [project.name, file.format],
      projectId: project.id,
      fileId: file.id,
    }));
  });

  const getFileActionMenu = (record: FileData): MenuProps['items'] => [
    {
      key: '1',
      label: 'Open',
      onClick: () => console.log('Open project:', record.projectName),
    },
    {
      key: '2',
      label: 'Delete',
      danger: true,
      onClick: async () => {
        try {
          await deleteProject(record.projectId);
          message.success('Project deleted successfully');
          fetchFiles();
        } catch (err) {
          message.error('Failed to delete project');
        }
      },
    },
  ];


  const columns: TableProps<FileData>['columns'] = [
    {
      title: 'Project Name',
      dataIndex: 'projectName',
      key: 'projectName',
      sorter: (a: FileData, b: FileData) => a.projectName.localeCompare(b.projectName),
      render: (name: string) => (
        <Space>
            <FolderOpenOutlined style={{ color: '#888', fontSize: '18px' }}/>
            <Text strong>{name}</Text>
        </Space>
      ),
    },
    {
      title: 'Created on',
      dataIndex: 'lastModified', // Actually created_at
      key: 'date',
      sorter: (a: FileData, b: FileData) => new Date(a.lastModified).getTime() - new Date(b.lastModified).getTime(),
      defaultSortOrder: 'descend' as 'descend',
      render: (date: string) => date || '-',
    },
    {
        title: 'Actions',
        key: 'actions',
        align: 'center' as 'center',
        render: (_: any, record: FileData) => (
            <Dropdown menu={{ items: getFileActionMenu(record) }} trigger={['click']}>
                <Button type="text" icon={<MoreOutlined />} />
            </Dropdown>
        ),
    },
  ];

  const filteredAndSortedFiles = allFiles
    .filter(file => file.projectName.toLowerCase().includes(searchValue.toLowerCase()))
    .sort((a, b) => {
      const aValue = a[sortKey];
      const bValue = b[sortKey];
      if (sortKey === 'lastModified') {
        return sortOrder === 'asc'
          ? new Date(aValue).getTime() - new Date(bValue).getTime()
          : new Date(bValue).getTime() - new Date(aValue).getTime();
      }
      const compare = aValue.localeCompare(bValue);
      return sortOrder === 'asc' ? compare : -compare;
    });

  return (
    <Layout style={{ minHeight: '100vh', backgroundColor: '#f0f2f5' }}>
      <Content style={{ padding: '24px 48px' }}>
        {/* Header */}
        <Row justify="space-between" align="middle" style={{ marginBottom: '32px' }}>
          <Col>
            <Title level={2} style={{ margin: 0 }}>Welcome Back!</Title>
            <Paragraph type="secondary">Here's your dashboard to automate your process planning tasks.</Paragraph>
          </Col>
          <Col>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              size="large"
              style={{ background: '#222', borderColor: '#222' }}
              onClick={() => navigate('/ppt/projects')}
            >
              Create New Project
            </Button>
          </Col>
        </Row>

        {/* Quick Access */}
        <div style={{ marginBottom: '32px' }}>
            <Title level={4} style={{marginBottom: '16px'}}>Quick Access</Title>
            <Row gutter={[16, 16]}>
                <Col xs={24} sm={12} md={8}>
                    <Card hoverable onClick={() => navigate('/ppt/projects')}>
                        <Space>
                            <FolderOpenOutlined style={{fontSize: '24px', color: '#1890ff'}}/>
                            <Text strong>Manage Projects</Text>
                        </Space>
                        <Paragraph type="secondary" style={{marginTop: 8, marginBottom: 0}}>Create and View all your ongoing projects.</Paragraph>
                    </Card>
                </Col>
                <Col xs={24} sm={12} md={8}>
                    <Card hoverable onClick={() => navigate('/create')}>
                        <Space>
                            <FileExcelOutlined style={{fontSize: '24px', color: '#217346'}}/>
                            <Text strong>Auto Excel Tool</Text>
                        </Space>
                         <Paragraph type="secondary" style={{marginTop: 8, marginBottom: 0}}>Generate process sheets from schematics.</Paragraph>
                    </Card>
                </Col>
                <Col xs={24} sm={12} md={8}>
                    <Card hoverable onClick={() => navigate('/ppt/create/upload')}>
                         <Space>
                            <FilePptOutlined style={{fontSize: '24px', color: '#D24726'}}/>
                            <Text strong>Auto Presentation Tool</Text>
                        </Space>
                         <Paragraph type="secondary" style={{marginTop: 8, marginBottom: 0}}>Create presentations from 3D models.</Paragraph>
                    </Card>
                </Col>
            </Row>
        </div>


        {/* All Projects Section */}
        <Card>
            <Row justify="space-between" align="middle" style={{ marginBottom: '24px' }}>
                <Col>
                     <Title level={4} style={{ margin: 0 }}>All Projects</Title>
                </Col>
                <Col>
                    <Space wrap>
                        <Input
                            placeholder="Search files..."
                            prefix={<SearchOutlined />}
                            value={searchValue}
                            onChange={e => setSearchValue(e.target.value)}
                            style={{ width: 240 }}
                        />
                        <Select value={sortKey} onChange={setSortKey}>
                            <Option value="lastModified">Sort by Date</Option>
                            <Option value="projectName">Sort by Name</Option>
                        </Select>
                        <Button 
                            icon={sortOrder === 'asc' ? <ArrowUpOutlined /> : <ArrowDownOutlined />} 
                            onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
                        />
                    </Space>
                </Col>
            </Row>
            <Table
                columns={columns}
                dataSource={filteredAndSortedFiles}
                loading={loading}
                pagination={{ pageSize: 5 }}
                />
        </Card>
      </Content>
    </Layout>
  );
};
