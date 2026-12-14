import usePcapClock from '../hooks/usePcapClock';
import React, { useRef } from 'react';
import { AimOutlined } from '@ant-design/icons';
import { BookOutlined, SettingOutlined } from '../theme/outlinedIcons';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/UserContext';
import { PCAP_MODULES, getPcapLOInfo } from '../utils/learningObjectives';
import { NAV } from '../utils/pcapTheoryStore';
import PCAPModuleDocPage from './PCAPModuleDocPage';
import LOTheoryPage from './LOTheoryPage';
import '../styles/pcapLearning.css';

export default function PCAPTheoryHubPage() {
  const { hasRole, userData } = useAuth();
  usePcapClock(hasRole('student') && !hasRole(['admin','teacher','coordinator']) ? userData?.auth?.uid : null, 'theory');
  const [params, setParams] = useSearchParams();
  const rememberedObjectives = useRef({});
  const code = params.get('lo');
  const objective = getPcapLOInfo(code || '');
  const module = objective?.module || PCAP_MODULES.find(item => item.module === Number(params.get('module')))?.module || 1;

  const selectModule = nextModule => {
    if (objective) rememberedObjectives.current[objective.module] = objective.code;
    setParams({ module: String(nextModule) });
  };
  const selectCode = nextCode => setParams({ lo: nextCode });
  const openObjectives = () => {
    if (objective) return;
    selectCode(rememberedObjectives.current[module] || NAV.find(group => group.module === module).los[0]);
  };

  const controls = (
    <>
      <div className="pcap-reader-modes" role="group" aria-label="Cách xem tài liệu">
        <button type="button" aria-pressed={!objective} onClick={() => { if (objective) selectModule(module); }}>
          <BookOutlined aria-hidden="true" /> Theo học phần
        </button>
        <button type="button" aria-pressed={Boolean(objective)} onClick={openObjectives}>
          <AimOutlined aria-hidden="true" /> Theo mục tiêu
        </button>
      </div>
      {hasRole('admin') && <Link className="pcap-action-link" to="/pcap-content-admin"><SettingOutlined aria-hidden="true" /> Quản trị nội dung</Link>}
    </>
  );

  return (
    <div className="pcap-learning pcap-library">
      {objective ? <LOTheoryPage initialCode={code} onSelectCode={selectCode} controls={controls} />
        : <PCAPModuleDocPage activeModule={module} onSelectModule={selectModule} controls={controls} />}
    </div>
  );
}
